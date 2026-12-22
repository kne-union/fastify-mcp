const DEFAULT_LIMIT = 40000;

const truncateText = (text, limit = DEFAULT_LIMIT) => {
  const value = String(text || '');
  if (value.length <= limit) {
    return value;
  }
  return `${value.slice(0, limit)}\n...[已截断 ${value.length - limit} 个字符，请缩小查询范围后重试]`;
};

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * 字段字符数（降序，最多 20 个）；某个对象字段占一半以上时下钻一层（如响应包装 data）
 */
const describeFieldSizes = (data, prefix = '', depth = 0) => {
  if (!isPlainObject(data)) {
    return [];
  }
  const entries = Object.entries(data).map(([key, value]) => ({
    path: prefix ? `${prefix}.${key}` : key,
    value,
    size: JSON.stringify(value === undefined ? null : value).length
  }));
  const total = entries.reduce((sum, item) => sum + item.size, 0);
  const dominant = entries.find(item => item.size > total / 2 && isPlainObject(item.value));
  if (dominant && depth < 3) {
    return describeFieldSizes(dominant.value, dominant.path, depth + 1);
  }
  return entries
    .sort((a, b) => b.size - a.size)
    .slice(0, 20)
    .map(({ path, size }) => ({ path, size }));
};

module.exports = { truncateText, describeFieldSizes, DEFAULT_LIMIT };
