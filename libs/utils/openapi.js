const { isOperationMcpDenied } = require('./scenarios');

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const normalizeMethod = method => {
  const value = String(method || '').toLowerCase();
  if (!HTTP_METHODS.includes(value)) {
    const error = new Error('invalidHttpMethod');
    error.statusCode = 400;
    error.messageId = 'invalidHttpMethod';
    error.messageValues = { methods: HTTP_METHODS.join(' / ').toUpperCase() };
    throw error;
  }
  return value.toUpperCase();
};

const operationKey = (method, path) => `${normalizeMethod(method)} ${path}`;

/**
 * 从 swagger 文档列出 operation。
 * 默认跳过 `x-mcp-deny: true`（includeMcpDenied=true 时保留，供排查）。
 * 路径级 deny 仍由调用方用 isDenied 过滤。
 */
const listSwaggerOperations = (spec, { pathPrefix, includeMcpDenied = false } = {}) => {
  const result = [];
  Object.keys(spec?.paths || {}).forEach(apiPath => {
    // 按路径段匹配，避免 /api/v1/tenant 误匹配 /api/v1/tenant-extra
    if (pathPrefix && apiPath !== pathPrefix && !apiPath.startsWith(`${pathPrefix}/`)) {
      return;
    }
    HTTP_METHODS.forEach(method => {
      const operation = spec.paths[apiPath][method];
      if (!operation) {
        return;
      }
      if (!includeMcpDenied && isOperationMcpDenied(operation)) {
        return;
      }
      result.push({
        operationId: operation.operationId || null,
        method: method.toUpperCase(),
        path: apiPath,
        summary: operation.summary || '',
        description: operation.description || '',
        tags: Array.isArray(operation.tags) ? operation.tags : [],
        operation
      });
    });
  });
  return result;
};

const findSwaggerOperation = (spec, { operationId, method, path: apiPath, includeMcpDenied = false } = {}) => {
  const list = listSwaggerOperations(spec, { includeMcpDenied });
  if (operationId) {
    const byId = list.find(item => item.operationId === operationId);
    if (byId) {
      return byId;
    }
  }
  if (method && apiPath) {
    const key = operationKey(method, apiPath);
    return list.find(item => operationKey(item.method, item.path) === key) || null;
  }
  return null;
};

module.exports = {
  HTTP_METHODS,
  normalizeMethod,
  operationKey,
  listSwaggerOperations,
  findSwaggerOperation
};
