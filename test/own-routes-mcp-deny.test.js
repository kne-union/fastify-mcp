const { expect } = require('chai');
const { createApp } = require('./helpers/create-app');
const { listSwaggerOperations } = require('../libs/utils/openapi');
const { isOperationMcpDenied } = require('../libs/utils/scenarios');

const OWN_TAGS = new Set(['MCP', 'MCP Admin', 'MCP Keys']);

const isOwnMcpPluginRoute = url => {
  if (url.startsWith('/api/v1/mcp-keys')) return true;
  if (url === '/api/v1/mcp' || url.startsWith('/api/v1/mcp/')) return true;
  if (url.startsWith('/api/v1/admin/mcp/')) return true;
  return false;
};

describe('fastify-mcp own HTTP routes x-mcp-deny', () => {
  let app;
  const routes = [];

  before(async () => {
    app = await createApp({
      onRoute: route => routes.push(route)
    });
  });

  after(async () => {
    await app.close();
  });

  it('onRoute：本包 HTTP 路由均声明 x-mcp-deny（含 hide 未进 swagger 的 MCP 端点）', () => {
    const own = routes.filter(route => isOwnMcpPluginRoute(route.url));
    expect(own.length).to.equal(14);
    const missing = own
      .filter(route => !(route.schema && route.schema['x-mcp-deny'] === true))
      .map(route => `${[].concat(route.method).join(',')} ${route.url}`);
    expect(missing).to.deep.equal([]);
  });

  it('swagger：带 MCP 标签且进入文档的 operation 均 x-mcp-deny', () => {
    const own = listSwaggerOperations(app.swagger(), { includeMcpDenied: true }).filter(item =>
      item.tags.some(tag => OWN_TAGS.has(tag))
    );
    expect(own.length).to.equal(10);
    const missing = own
      .filter(item => !isOperationMcpDenied(item.operation))
      .map(item => `${item.method} ${item.path}`);
    expect(missing).to.deep.equal([]);
  });
});