/**
 * 按点号路径取子集并保留嵌套结构，如 ['data.skill', 'data.name']；不存在的路径忽略
 */
const pickFields = (data, fields) => {
  const result = {};
  fields.forEach(field => {
    const keys = String(field || '')
      .split('.')
      .filter(Boolean);
    if (!keys.length) {
      return;
    }
    let source = data;
    for (const key of keys) {
      if (!source || typeof source !== 'object' || !Object.prototype.hasOwnProperty.call(source, key)) {
        return;
      }
      source = source[key];
    }
    let target = result;
    keys.slice(0, -1).forEach(key => {
      if (!target[key] || typeof target[key] !== 'object') {
        target[key] = {};
      }
      target = target[key];
    });
    target[keys[keys.length - 1]] = source;
  });
  return result;
};

module.exports = { pickFields };
