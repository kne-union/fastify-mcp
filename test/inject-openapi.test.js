const { expect } = require('chai');
const { createApp } = require('./helpers/create-app');

describe('injectOpenApi', () => {
  let app;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = null;
    }
  });

  it('merges federated paths into MCP OpenAPI view for catalog / allowlist resolve', async () => {
    app = await createApp();
    expect(app.mcp.injectOpenApi).to.be.a('function');

    const federated = {
      openapi: '3.0.0',
      info: { title: 'micro-mail', version: '1.0.0' },
      paths: {
        '/app/micro-mail/api/v1/messages/list': {
          get: {
            operationId: 'mail_list',
            summary: '邮件列表',
            tags: ['邮件'],
            'x-mcp-scenarios': ['邮件']
          }
        }
      }
    };

    const result = app.mcp.injectOpenApi(federated);
    expect(result.pathCount).to.be.at.least(1);

    const doc = app.mcp.getOpenApi();
    expect(doc.paths['/app/micro-mail/api/v1/messages/list']).to.exist;
    expect(doc.paths['/api/v1/client/ping']).to.exist;

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/mcp/mcp-allowlist',
      payload: {
        method: 'GET',
        path: '/app/micro-mail/api/v1/messages/list',
        scenarios: ['邮件'],
        enabled: true
      }
    });
    expect(created.statusCode).to.equal(200);
    expect(created.json().path).to.equal('/app/micro-mail/api/v1/messages/list');
  });

  it('catalog falls back to OpenAPI scenarios when allowlist row is missing', async () => {
    app = await createApp();
    app.mcp.injectOpenApi({
      openapi: '3.0.0',
      info: { title: 'on-boarding', version: '1.0.0' },
      paths: {
        '/app/on-boarding/api/v1/course/list': {
          get: {
            operationId: 'course_list',
            summary: '课程列表',
            tags: ['管理后台', '应用:on-boarding'],
            'x-mcp-scenarios': ['应用:on-boarding']
          }
        }
      }
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/mcp/mcp-catalog/operations?keyword=course/list'
    });
    expect(res.statusCode).to.equal(200);
    const hit = (res.json().pageData || []).find(item => item.path === '/app/on-boarding/api/v1/course/list');
    expect(hit).to.exist;
    expect(hit.enabled).to.equal(false);
    expect(hit.scenarios).to.deep.equal(['应用:on-boarding']);
  });

  it('rejects non-object spec', async () => {
    app = await createApp();
    expect(() => app.mcp.injectOpenApi(null)).to.throw(/OpenAPI/);
  });
});
