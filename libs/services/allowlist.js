const fp = require('fastify-plugin');
const { findSwaggerOperation, normalizeMethod, operationKey } = require('../utils/openapi');
const { isDenied } = require('../utils/deny');
const { createAppError } = require('../utils/error');
const { scenariosFromOperation, confirmFromOperation, isOperationMcpDenied } = require('../utils/scenarios');

const toRow = record => ({
  id: String(record.id),
  operationId: record.operationId || null,
  method: record.method,
  path: record.path,
  scenarios: Array.isArray(record.scenarios) ? record.scenarios : [],
  confirm: !!record.confirm,
  enabled: !!record.enabled,
  status: record.status || 'active',
  createdAt: record.createdAt,
  updatedAt: record.updatedAt
});

module.exports = fp(async (fastify, options) => {
  const { models } = fastify[options.name];
  const { Op } = fastify.sequelize.Sequelize;
  const err = (messageId, statusCode, values) => createAppError(fastify, options.name, messageId, statusCode, values);

  const getSwagger = () => (typeof options.getSwagger === 'function' ? options.getSwagger() : fastify.swagger());

  const assertNotDenied = apiPath => {
    if (isDenied(apiPath, options.deny || [])) {
      throw err('pathDenied', 400);
    }
  };

  const resolveAgainstSwagger = ({ operationId, method, path: apiPath }) => {
    // includeMcpDenied：先定位到 operation，再按 x-mcp-deny 拒绝（错误更明确）
    const hit = findSwaggerOperation(getSwagger(), { operationId, method, path: apiPath, includeMcpDenied: true });
    if (!hit) {
      throw err('openapiNotFound', 400);
    }
    assertNotDenied(hit.path);
    if (isOperationMcpDenied(hit)) {
      throw err('pathDenied', 400);
    }
    return hit;
  };

  const list = async ({ perPage = 20, currentPage = 1, keyword, enabled, status } = {}) => {
    const where = {};
    if (typeof enabled === 'boolean') {
      where.enabled = enabled;
    }
    if (status) {
      where.status = status;
    }
    if (keyword) {
      const word = String(keyword).trim();
      where[Op.or] = [{ path: { [Op.like]: `%${word}%` } }, { operationId: { [Op.like]: `%${word}%` } }, { method: { [Op.like]: `%${word}%` } }];
    }
    const { count, rows } = await models.allowlist.findAndCountAll({
      where,
      order: [
        ['updatedAt', 'DESC'],
        ['id', 'DESC']
      ],
      limit: perPage,
      offset: (currentPage - 1) * perPage
    });
    return { pageData: rows.map(toRow), totalCount: count };
  };

  const get = async ({ id }) => {
    const row = await models.allowlist.findByPk(id);
    if (!row) {
      throw err('allowlistNotFound', 404);
    }
    return toRow(row);
  };

  const create = async body => {
    const hit = resolveAgainstSwagger(body);
    // 显式传空数组视为未指定，回退 schema（避免管理台开启时 scenarios:[] 把联邦接口钉死成未分类）
    const bodyScenarios = Array.isArray(body.scenarios) ? body.scenarios.map(String).filter(Boolean) : null;
    const scenarios = bodyScenarios && bodyScenarios.length ? bodyScenarios : scenariosFromOperation(hit);
    const confirm = body.confirm !== undefined ? !!body.confirm : confirmFromOperation(hit);
    const [row, created] = await models.allowlist.findOrCreate({
      where: { method: hit.method, path: hit.path },
      defaults: {
        operationId: hit.operationId || body.operationId || null,
        method: hit.method,
        path: hit.path,
        scenarios,
        confirm,
        enabled: body.enabled !== false,
        status: 'active',
        source: 'manual',
        seedKey: null,
        seedGroup: null,
        manualFields: []
      }
    });
    if (!created) {
      await row.update({
        operationId: hit.operationId || row.operationId,
        scenarios: body.scenarios !== undefined ? scenarios : row.scenarios,
        confirm: body.confirm !== undefined ? confirm : row.confirm,
        enabled: body.enabled !== undefined ? !!body.enabled : row.enabled,
        status: 'active'
      });
    }
    return toRow(row);
  };

  const patch = async ({ id, ...body }) => {
    const row = await models.allowlist.findByPk(id);
    if (!row) {
      throw err('allowlistNotFound', 404);
    }
    const next = {};
    if (body.scenarios !== undefined) {
      next.scenarios = Array.isArray(body.scenarios) ? body.scenarios : [];
    }
    if (body.confirm !== undefined) {
      next.confirm = !!body.confirm;
    }
    if (body.enabled !== undefined) {
      next.enabled = !!body.enabled;
    }
    if (body.status !== undefined) {
      next.status = body.status;
    }
    await row.update(next);
    return toRow(row);
  };

  const remove = async ({ id }) => {
    const row = await models.allowlist.findByPk(id);
    if (!row) {
      throw err('allowlistNotFound', 404);
    }
    await row.destroy();
    return {};
  };

  const batchUpsert = async ({ items = [] }) => {
    const results = [];
    for (const item of items) {
      results.push(await create(item));
    }
    return { pageData: results, totalCount: results.length };
  };

  const listActive = async () => {
    const rows = await models.allowlist.findAll({
      where: { enabled: true, status: 'active' },
      order: [['path', 'ASC']]
    });
    return rows.map(toRow);
  };

  fastify[options.name].services.allowlist = {
    list,
    get,
    create,
    patch,
    remove,
    batchUpsert,
    listActive,
    normalizeMethod,
    operationKey,
    resolveAgainstSwagger,
    scenariosFromOperation,
    confirmFromOperation
  };
});
