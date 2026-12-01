/**
 * 浅合并 OpenAPI：paths 按 path 覆盖；components 下各字典按 key 覆盖。
 */
const mergeOpenApi = (...docs) => {
  const base = {
    openapi: '3.0.0',
    info: { title: 'mcp', version: '1.0.0' },
    paths: {}
  };
  return docs.filter(Boolean).reduce((acc, doc) => {
    if (!doc || typeof doc !== 'object') {
      return acc;
    }
    const next = Object.assign({}, acc, {
      openapi: doc.openapi || acc.openapi,
      info: doc.info || acc.info,
      paths: Object.assign({}, acc.paths || {}, doc.paths || {})
    });
    if (doc.servers) {
      next.servers = doc.servers;
    }
    if (acc.components || doc.components) {
      const left = acc.components || {};
      const right = doc.components || {};
      next.components = Object.assign({}, left, right);
      ['schemas', 'parameters', 'responses', 'requestBodies', 'headers', 'securitySchemes'].forEach(key => {
        if (left[key] || right[key]) {
          next.components[key] = Object.assign({}, left[key] || {}, right[key] || {});
        }
      });
    }
    return next;
  }, base);
};

module.exports = { mergeOpenApi };
