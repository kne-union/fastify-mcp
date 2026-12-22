const { expect } = require('chai');
const { createApp } = require('./helpers/create-app');
const { describeFieldSizes } = require('../libs/utils/truncate');
const { pickFields } = require('../libs/utils/project');

const parseSseJson = body => {
  const line = String(body)
    .split('\n')
    .find(item => item.startsWith('data: '));
  if (!line) {
    throw new Error(`no sse data: ${body}`);
  }
  return JSON.parse(line.slice(6));
};

const detailData = {
  code: 0,
  data: {
    id: 'pos1',
    name: 'Trainer',
    skill: Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, name: `skill-${i}`, description: 'x'.repeat(30) })),
    outlook: { headline: 'y'.repeat(200) }
  }
};

describe('long output', () => {
  let app;
  let authorization;
  let rpcId = 0;

  const callApi = async args => {
    rpcId += 1;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/mcp',
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        authorization
      },
      payload: { jsonrpc: '2.0', id: rpcId, method: 'tools/call', params: { name: 'call_api', arguments: args } }
    });
    const body = res.headers['content-type']?.includes('event-stream') ? parseSseJson(res.body) : res.json();
    return { text: body.result?.content?.[0]?.text || '', isError: body.result?.isError };
  };

  before(async () => {
    app = await createApp({
      maxResultChars: 300,
      extraRoutes: f => {
        f.get('/api/v1/client/position/detail', { schema: { operationId: 'client_position_detail', summary: '岗位详情', tags: ['岗位'] } }, async () => detailData);
        f.post(
          '/api/v1/client/position/big-create',
          {
            schema: {
              operationId: 'client_position_big_create',
              summary: '大结果写接口',
              tags: ['岗位'],
              body: {
                type: 'object',
                properties: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`field${i}`, { type: 'string', description: '说明' }]))
              }
            }
          },
          async () => detailData
        );
      }
    });
    authorization = (await app.issueKey()).authorization;
    await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/mcp/mcp-allowlist/batch',
      payload: {
        items: [
          { method: 'GET', path: '/api/v1/client/position/detail', scenarios: ['岗位'] },
          { method: 'POST', path: '/api/v1/client/position/big-create', scenarios: ['岗位'] }
        ]
      }
    });
  });

  after(async () => {
    await app.close();
  });

  it('schema is compact JSON and respects maxResultChars', async () => {
    const { text } = await callApi({ mode: 'schema', operationId: 'client_position_big_create' });
    expect(text).to.include('已截断');
    expect(text.split('\n')[0]).to.have.length(300);
    expect(text).to.not.include('\n  ');
  });

  it('truncated GET hints offset and field sizes under data', async () => {
    const { text, isError } = await callApi({ mode: 'invoke', operationId: 'client_position_detail' });
    expect(isError).to.not.equal(true);
    expect(text).to.include('继续读取请传 offset=300');
    expect(text).to.include('data.skill=');
    expect(text).to.include('data.outlook=');
  });

  it('offset reads following segments until the end', async () => {
    const full = JSON.stringify(detailData);
    let offset = 0;
    let joined = '';
    for (let i = 0; i < 20 && offset < full.length; i += 1) {
      const { text } = await callApi({ mode: 'invoke', operationId: 'client_position_detail', offset });
      const marker = text.lastIndexOf('\n...[');
      joined += text.slice(0, marker);
      offset += 300;
    }
    expect(joined).to.equal(full);

    const over = await callApi({ mode: 'invoke', operationId: 'client_position_detail', offset: full.length + 10 });
    expect(over.isError).to.equal(true);
  });

  it('fields projects nested paths', async () => {
    const { text } = await callApi({ mode: 'invoke', operationId: 'client_position_detail', fields: ['data.name', 'data.outlook'] });
    expect(JSON.parse(text)).to.deep.equal({ data: { name: 'Trainer', outlook: detailData.data.outlook } });
  });

  it('offset is rejected for non-GET', async () => {
    const { text, isError } = await callApi({ mode: 'invoke', operationId: 'client_position_big_create', body: {}, userConfirmed: true, offset: 300 });
    expect(isError).to.equal(true);
    expect(text).to.include('offset 仅支持 GET');
  });

  it('truncated non-GET hints fields but not offset', async () => {
    const { text } = await callApi({ mode: 'invoke', operationId: 'client_position_big_create', body: {}, userConfirmed: true });
    expect(text).to.include('data.skill=');
    expect(text).to.not.include('offset=');
  });
});

describe('long output utils', () => {
  it('pickFields ignores missing paths', () => {
    expect(pickFields({ a: { b: 1 } }, ['a.b', 'a.c', 'x', ''])).to.deep.equal({ a: { b: 1 } });
  });

  it('describeFieldSizes sorts and ignores non-objects', () => {
    expect(describeFieldSizes('text')).to.deep.equal([]);
    expect(describeFieldSizes([1, 2])).to.deep.equal([]);
    const sizes = describeFieldSizes({ a: 'xx', b: 'xxxxxx' });
    expect(sizes.map(item => item.path)).to.deep.equal(['b', 'a']);
  });
});
