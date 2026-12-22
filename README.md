# fastify-mcp

### 描述

Fastify MCP 宿主插件：Streamable HTTP、OpenAPI 能力索引、injectOpenApi、全局 allowlist REST、安装引导 Markdown

### 关键词

fastify, mcp, model-context-protocol, openapi, allowlist, fastify-plugin

### 安装

```shell
npm i --save @kne/fastify-mcp
```

### 概述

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


### 示例

### API

#### 配置选项

| 选项 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `name` | string | `'mcp'` | 命名空间，通过 `fastify.<name>` 访问 |
| `prefix` | string | `'/api/v1'` | MCP / guide / mcp-keys 路由前缀 |
| `adminPrefix` | string | `` `${prefix}/admin/mcp` `` | allowlist / catalog 管理前缀 |
| `dbTableNamePrefix` | string | `'t_mcp_'` | 表名前缀（allowlist、key） |
| `deny` | string[] | `recommendDeny` | 永远不对 MCP 开放的 path 规则 |
| `catalogPathPrefix` | string | `undefined` | Catalog 仅保留此前缀下的 OpenAPI path |
| `guideMarkdownPath` | string | cwd/`MCP.md` | 引导 Markdown |
| `guideRootDir` | string | `process.cwd()` | 读文件允许根 |
| `maxGuideBytes` | number | `262144` | 引导文件大小上限 |
| `maxDescribeGuideChars` | number | `8000` | describe 内嵌引导截断 |
| `maxResultChars` | number | `40000` | `call_api` 单次返回（schema / invoke）字符上限 |
| `bodyLimit` | number | `15MB` | MCP POST body 上限 |
| `serverInfo` | object | `{ name, version }` | MCP initialize serverInfo |
| `instructions` | string | 内置短说明 | MCP initialize instructions |
| `resolveUser` | function | — | **必填**，`(subjectId) => userInfo` |
| `authenticateUser` | function | — | **必填**，密钥管理页登录鉴权 |
| `authenticateAdmin` | function | 关闭 | allowlist / catalog 管理认证 |
| `createInvokeHeaders` | function | — | `(ctx) => headers \| Promise<headers>`；宿主统一发用户令牌；`ctx.invokePath` / `ctx.invokeMethod` 仅表示本次目标 |
| `registerExtraTools` | function | — | `(mcpServer, ctx) => void` |
| `getSwagger` | function | `() => fastify.swagger()` | 自定义 OpenAPI 基底；`injectOpenApi` 会叠在其上 |

MCP 进门鉴权由库固定实现（`Authorization: Bearer <keyId>.<secret>`）。

须先注册 `@kne/fastify-intl`。

#### 命名空间

- `fastify.mcp.injectOpenApi(spec)` — **启动成功后**注入/合并一份 OpenAPI（联邦子应用文档用这个）
- `fastify.mcp.getOpenApi()` — 当前 MCP 可见的合并文档
- `fastify.mcp.services.allowlist` — allowlist CRUD
- `fastify.mcp.services.key` — MCP 密钥
- `fastify.mcp.services.capability` — 索引 / 搜索 / describe
- `fastify.mcp.services.invoke` — `callApi`

导出：`recommendDeny`、`readGuideMarkdown`、`mergeOpenApi`、`scenariosFromOperation`、`confirmFromOperation`、`isOperationMcpDenied`

#### injectOpenApi

```javascript
// 应用 listen / ready 成功后
await fastify.mcp.injectOpenApi(federatedDoc);
// => { pathCount: number }
```

- 把 `spec.paths`（及 components）合并进 MCP 可见文档
- **不写 allowlist**；要对 Agent 开放仍走管理台开启
- 宿主自身路由一般已在 `fastify.swagger()` 里，通常只需注入联邦文档
- 可多次调用，后写入的同 path 覆盖先前

#### HTTP 路由

| 方法 | 路径 | 说明 |
|------|------|------|
| `POST` | `{prefix}/mcp` | MCP Streamable HTTP；须 Bearer |
| `GET` / `DELETE` | `{prefix}/mcp` | 固定 405 |
| `GET` | `{prefix}/mcp/guide` | 引导 Markdown；须 Bearer |
| `POST` | `{prefix}/mcp-keys` | 创建密钥 |
| `GET` | `{prefix}/mcp-keys` | 密钥列表 |
| `DELETE` | `{prefix}/mcp-keys/:id` | 删除密钥 |
| `GET` | `{adminPrefix}/mcp-catalog/operations` | OpenAPI 候选目录 |
| `GET` | `{adminPrefix}/mcp-allowlist` | allowlist 列表 |
| `GET` | `{adminPrefix}/mcp-allowlist/:id` | 详情 |
| `POST` | `{adminPrefix}/mcp-allowlist` | 开启一条 |
| `PATCH` | `{adminPrefix}/mcp-allowlist/:id` | 更新 |
| `DELETE` | `{adminPrefix}/mcp-allowlist/:id` | 删除 |
| `PUT` | `{adminPrefix}/mcp-allowlist/batch` | 批量 upsert |

#### MCP 工具

| 工具 | 说明 |
|------|------|
| `describe_capabilities` | 引导 MD + 已开启能力目录 |
| `search_apis` | 按 query / tag / scenario 搜索已开启接口 |
| `call_api` | `mode=schema` 看参数；`mode=invoke` 执行 |

#### 长结果

`call_api` 单次返回超过 `maxResultChars` 时截断，并在尾部提示后续读取方式：

- `fields`：`mode=invoke` 时只返回指定字段（点号路径，如 `['data.skill', 'data.name']`），保留嵌套结构；截断提示会列出各字段字符数（外层包装如 `data` 占大头时自动下钻）
- `offset`：仅 GET 接口，从第 `offset` 个字符起分段读取（无状态，重新调用同一请求后切片）；非 GET 传 `offset` 直接报错，避免重复写入
- `mode=schema` 输出单行 JSON

#### 自定义配置示例

```javascript
const mcp = require('@kne/fastify-mcp');

await fastify.register(require('@kne/fastify-intl'), { defaultLocale: 'zh-CN' });

fastify.register(mcp, {
  name: 'mcp',
  prefix: '/api/v1',
  authenticateUser: async request => {
    /* request.userInfo = { id, ... } */
  },
  resolveUser: async subjectId => userModel.findByPk(subjectId),
  createInvokeHeaders: ctx => ({ Authorization: `Bearer ${token}` })
});

await fastify.ready();
fastify.mcp.injectOpenApi(await loadFederatedOpenApi());
```

#### 密钥约定

| 项 | 说明 |
|----|------|
| Bearer | `Authorization: Bearer <keyId>.<secret>` |
| 存储 | 仅存 `sha256(secret)`；创建响应含一次性明文 secret |
| 主体 | `subjectId = String(request.userInfo.id)` |

#### 规则说明

1. 未进入 allowlist（或 `enabled=false`）的接口对 MCP 不可见、不可 invoke
2. deny 列表内路径不可加入 allowlist，也不进入 catalog
3. OpenAPI / Fastify schema 声明 `'x-mcp-deny': true`（或 `mcp.deny: true`）的 operation 同样永不进入 catalog / allowlist；可用 `isOperationMcpDenied`
4. `confirm=true` 时 invoke 须 `userConfirmed=true`
5. 二进制 / 文件流不要走通用 `call_api`
6. **无种子机制**：已移除 `seedsDir` / `seedFromSwagger` / `seedFromSpec` / `seedGroup` 等
