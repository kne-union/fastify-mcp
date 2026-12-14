#### 功能概述

`@kne/fastify-mcp` 是专为 Fastify 业务服务设计的 MCP（Model Context Protocol）宿主插件。它以无状态 Streamable HTTP 暴露固定的三个工具（说明 / 搜索 / 执行），能力面由产品级全局 allowlist 控制，接口说明复用宿主 OpenAPI（swagger），并支持通过根目录引导 Markdown 在安装时提供给 AI 客户端。

> **MCP 与自身 HTTP**：本包注册的 REST（allowlist / catalog / keys / guide、`POST …/mcp` 等）均在 schema 声明 `'x-mcp-deny': true`，不进入 catalog / allowlist，也不会被 `call_api` 当作业务工具递归调用。Agent 仅通过 MCP 协议使用固定的 `describe_capabilities` / `search_apis` / `call_api` 三工具访问**宿主业务**已开启的接口。

#### 核心特性

- **固定三工具**：`describe_capabilities`、`search_apis`、`call_api`（`schema` / `invoke`），避免工具面膨胀
- **OpenAPI 能力索引**：默认读 `fastify.swagger()`；额外文档用 `injectOpenApi` 合并进来
- **全局 allowlist REST**：超管 CRUD / batch 开启接口；未开启即不可见、不可调用
- **MCP 密钥**：库内签发与 Bearer 验签；业务只提供 `resolveUser` / `authenticateUser`
- **安装引导**：`GET {prefix}/mcp/guide` 安全读取宿主配置的 `MCP.md`
- **可扩展**：`registerExtraTools`、`createInvokeHeaders`（宿主统一发用户令牌）

#### 使用场景

1. 业务系统向 Cursor / Claude 等 AI 客户端开放受控操作能力
2. 用 OpenAPI + 管理台开关维护可调用接口
3. 子应用联邦文档：启动成功后 `injectOpenApi(federatedDoc)` 合并进 MCP 可见文档

#### 基本用法

```javascript
const fastify = require('fastify')();

await fastify.register(require('@fastify/swagger'), {
  openapi: { info: { title: 'app', version: '1.0.0' } }
});
await fastify.register(require('@kne/fastify-intl'), { defaultLocale: 'zh-CN' });
await fastify.register(require('@kne/fastify-sequelize'), {
  db: { dialect: 'sqlite', storage: './data.sqlite' }
});

await fastify.register(require('@kne/fastify-mcp'), {
  prefix: '/api/v1',
  authenticateUser: async request => {
    /* 登录校验后 request.userInfo = { id, ... } */
  },
  resolveUser: async subjectId => {
    return await userModel.findByPk(subjectId);
  },
  // 宿主统一按 MCP 会话用户签发鉴权头（勿按 path 签子应用令牌）
  createInvokeHeaders: ctx => ({ Authorization: `Bearer ${hostTokenFor(ctx)}` })
});

await fastify.listen({ port: 3000 });

// 启动成功后：需要时再注入额外 OpenAPI（如 app-manager 联邦文档）
await fastify.mcp.injectOpenApi(federatedOpenApiDoc);
```

路由上可声明场景（管理台从 catalog 开启时会读到）；也可声明永不开放：

```javascript
fastify.get('/api/v1/client/project/list', {
  schema: {
    tags: ['项目'],
    'x-mcp-scenarios': ['建项目'],
    'x-mcp-confirm': false
  }
}, handler);

// 协议/敏感接口：catalog 与 allowlist 均跳过
fastify.get('/api/oidc/config', {
  schema: {
    tags: ['OIDC'],
    'x-mcp-deny': true
  }
}, handler);
```

Agent 使用 `Authorization: Bearer <keyId>.<secret>` 访问 `/mcp` 与 `/mcp/guide`；密钥由登录用户通过 `POST {prefix}/mcp-keys` 签发。

#### Agent 使用指引（业务接入必读）

1. **顺序**：`describe_capabilities` → `search_apis` → `call_api mode=schema` → `call_api mode=invoke`
2. **禁止只靠无参 `search_apis`**：不传筛选时目录按场景截断，必须带关键词
3. **allowlist 须有 `scenarios`**：开启接口时写场景；也可在 schema 写 `x-mcp-scenarios`
4. **写操作**：`confirm=true` 时须 `userConfirmed=true`
5. **文件流 / 二进制**：用 `registerExtraTools`，不要塞进通用 `call_api`

#### 注意事项

1. 须先注册 `@kne/fastify-intl`、`@kne/fastify-sequelize`，并建议注册 `@fastify/swagger`
2. `resolveUser`、`authenticateUser` 必填；MCP 进门鉴权由库固定实现
3. `authenticateAdmin` 默认关闭，生产建议配置
4. 默认读 cwd 下 `MCP.md`；可用 `guideMarkdownPath` / `guideRootDir` 覆盖
5. **没有种子机制**：不要找 `seedsDir` / `seedFromSwagger`；额外文档只调 `injectOpenApi`
6. 默认 `deny` 即 `recommendDeny`；schema 亦可 `'x-mcp-deny': true` 声明永不进 catalog / allowlist
7. README 由 `npm run build:md` 根据 `doc/` 生成，勿手改生成章节

#### 许可证

[ISC](https://opensource.org/licenses/ISC)
