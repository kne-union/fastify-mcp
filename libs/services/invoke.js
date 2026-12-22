const fp = require('fastify-plugin');
const qs = require('qs');
const { normalizeMethod } = require('../utils/openapi');
const { describeFieldSizes, DEFAULT_LIMIT } = require('../utils/truncate');
const { pickFields } = require('../utils/project');

module.exports = fp(async (fastify, options) => {
  const formatResult = (rawText, { fields, offset, method }) => {
    const limit = options.maxResultChars || DEFAULT_LIMIT;
    let text = String(rawText || '');
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      data = undefined;
    }
    const hasFields = Array.isArray(fields) && fields.length > 0;
    if (hasFields && data !== undefined) {
      data = pickFields(data, fields);
      text = JSON.stringify(data);
    }
    const start = Math.max(Math.floor(Number(offset) || 0), 0);
    if (start === 0 && text.length <= limit) {
      return { text };
    }
    if (start >= text.length) {
      return { text: `offset=${start} 超出结果长度 ${text.length}`, isError: true };
    }
    const end = Math.min(start + limit, text.length);
    const hints = [`已返回第 ${start}-${end} 个字符，共 ${text.length}`];
    if (end < text.length) {
      if (method === 'GET') {
        hints.push(`继续读取请传 offset=${end}`);
      }
      const sizes = hasFields ? [] : describeFieldSizes(data);
      if (sizes.length) {
        hints.push(`可传 fields 只取需要的字段，字段字符数：${sizes.map(item => `${item.path}=${item.size}`).join(', ')}`);
      }
    }
    return { text: `${text.slice(start, end)}\n...[${hints.join('；')}]` };
  };

  const callApi = async ({ operationId, method, path: apiPath, query, body, userConfirmed, mode, fields, offset }, ctx = {}) => {
    const { services } = fastify[options.name];
    if (mode === 'schema') {
      return { text: await services.capability.getSchema({ operationId, method, path: apiPath }) };
    }
    const entry = await services.capability.resolveIndexEntry({ operationId, method, path: apiPath });
    if (!entry) {
      return { text: '接口未在 allowlist 中或 OpenAPI 不存在', isError: true };
    }
    if (entry.confirm && !userConfirmed) {
      return {
        text: '该接口标记为需确认（confirm=true）。请先向用户确认，再以 userConfirmed=true 调用。',
        isError: true
      };
    }
    const safeMethod = normalizeMethod(method || entry.method);
    const safePath = entry.path;
    if (offset && safeMethod !== 'GET') {
      return { text: 'offset 仅支持 GET 接口（非 GET 重复调用会重复执行写操作），请改用 fields 缩小返回内容', isError: true };
    }
    const queryString = query && typeof query === 'object' ? qs.stringify(query) : '';
    // 供 createInvokeHeaders 感知本次目标；鉴权令牌仍由宿主统一发放（勿按 path 签子应用令牌）
    if (ctx && typeof ctx === 'object') {
      ctx.invokeMethod = safeMethod;
      ctx.invokePath = safePath;
    }
    const headerResult = typeof options.createInvokeHeaders === 'function' ? options.createInvokeHeaders(ctx) : null;
    const resolvedHeaders = headerResult && typeof headerResult.then === 'function' ? await headerResult : headerResult;
    const headers = {
      ...(resolvedHeaders || {})
    };
    const injectOptions = {
      method: safeMethod,
      url: queryString ? `${safePath}?${queryString}` : safePath,
      headers
    };
    if (safeMethod !== 'GET' && safeMethod !== 'DELETE') {
      headers['content-type'] = headers['content-type'] || 'application/json';
      injectOptions.payload = JSON.stringify(body && typeof body === 'object' ? body : {});
    }
    const response = await fastify.inject(injectOptions);
    const result = formatResult(response.body, { fields, offset, method: safeMethod });
    return {
      text: result.text,
      isError: !!result.isError || response.statusCode >= 400,
      statusCode: response.statusCode
    };
  };

  fastify[options.name].services.invoke = { callApi };
});
