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
