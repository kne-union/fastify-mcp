const fp = require('fastify-plugin');
const path = require('node:path');
const { mergeOpenApi } = require('./libs/utils/merge-openapi');

/** 默认 deny：密钥路径 + 导出类文件流接口（勿放入 allowlist） */
const recommendDeny = ['**/client/secret/**', '**/secret/**', '**/export-**'];

module.exports = fp(
  async (fastify, options) => {
    options = Object.assign(
      {},
      {
        name: 'mcp',
        prefix: '/api/v1',
        adminPrefix: null,
        dbTableNamePrefix: 't_mcp_',
        deny: recommendDeny,
        catalogPathPrefix: undefined,
        serverInfo: { name: 'fastify-mcp', version: '0.1.0' },
        instructions: undefined,
        guideMarkdownPath: path.resolve(process.cwd(), 'MCP.md'),
        guideRootDir: process.cwd(),
        maxGuideBytes: 256 * 1024,
        maxDescribeGuideChars: 8000,
        maxResultChars: 40000,
        bodyLimit: 15 * 1024 * 1024,
        resolveUser: undefined,
        authenticateUser: undefined,
        authenticateAdmin: undefined,
        createInvokeHeaders: undefined,
        registerExtraTools: undefined,
        getSwagger: undefined
      },
      options
    );

    if (!fastify.intl || typeof fastify.intl.createError !== 'function') {
      throw new Error('@kne/fastify-mcp requires @kne/fastify-intl to be registered first');
    }
    if (typeof options.resolveUser !== 'function') {
      throw new Error('@kne/fastify-mcp: resolveUser 必填');
    }
    if (typeof options.authenticateUser !== 'function') {
      throw new Error('@kne/fastify-mcp: authenticateUser 必填');
    }

    if (!options.adminPrefix) {
      options.adminPrefix = `${options.prefix}/admin/mcp`;
    }
    if (!options.guideMarkdownPath) {
      options.guideMarkdownPath = path.resolve(process.cwd(), 'MCP.md');
    }
    if (!options.guideRootDir) {
      options.guideRootDir = process.cwd();
    }

    const baseGetSwagger = typeof options.getSwagger === 'function' ? options.getSwagger : () => fastify.swagger();
    let injectedDoc = { paths: {} };
    options.getSwagger = () => mergeOpenApi(baseGetSwagger() || {}, injectedDoc);

    fastify.register(require('@kne/fastify-namespace'), {
      options,
      name: options.name,
      modules: [
        ['controllers', path.resolve(__dirname, './libs/controllers')],
        [
          'models',
          await fastify.sequelize.addModels(path.resolve(__dirname, './libs/models'), {
            prefix: options.dbTableNamePrefix
          })
        ],
        ['services', path.resolve(__dirname, './libs/services')],
        ['locale', require('./libs/locale')]
      ]
    });

    /**
     * 应用启动成功后调用：把一份 OpenAPI 文档合并进 MCP 可见文档（catalog / schema / 校验 path）。
     * 不写 allowlist；要对 Agent 开放仍须管理台开启。
     */
    const injectOpenApi = spec => {
      if (!spec || typeof spec !== 'object') {
        throw new Error('injectOpenApi: 需要 OpenAPI 对象');
      }
      injectedDoc = mergeOpenApi(injectedDoc, spec);
      const paths = Object.keys(injectedDoc.paths || {});
      return { pathCount: paths.length };
    };

    fastify.after(() => {
      if (fastify[options.name]) {
        fastify[options.name].injectOpenApi = injectOpenApi;
        fastify[options.name].getOpenApi = options.getSwagger;
      }
    });
  },
  {
    name: 'fastify-mcp',
    dependencies: ['fastify-sequelize']
  }
);

module.exports.recommendDeny = recommendDeny;
module.exports.readGuideMarkdown = require('./libs/utils/guide').readGuideMarkdown;
module.exports.buildDenyMatcher = require('./libs/utils/deny').isDenied;
module.exports.mergeOpenApi = mergeOpenApi;
module.exports.scenariosFromOperation = require('./libs/utils/scenarios').scenariosFromOperation;
module.exports.confirmFromOperation = require('./libs/utils/scenarios').confirmFromOperation;
module.exports.isOperationMcpDenied = require('./libs/utils/scenarios').isOperationMcpDenied;
