"use strict";

const { COLUMN_TYPES, METHODS, OPERATIONS, BASE_ROLES } = require("./contracts");
const { makeField } = require("./utils");

function validateConfig(config) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(config)) {
    return { ok: false, errors: [issue("INVALID_CONFIG", "Config must be an object.", "$")], warnings };
  }

  for (const key of ["version", "app", "stages", "ui", "api", "db", "auth", "businessLogic"]) {
    if (!(key in config)) errors.push(issue("MISSING_TOP_LEVEL", `Missing top-level key ${key}.`, `$.${key}`, { key }));
  }

  try {
    JSON.parse(JSON.stringify(config));
  } catch (err) {
    errors.push(issue("NOT_JSON_SERIALIZABLE", err.message, "$"));
  }

  const roles = new Set((config.auth?.roles || []).map((role) => role.id));
  const tables = new Map((config.db?.tables || []).map((table) => [table.name, table]));
  const endpoints = new Map((config.api?.endpoints || []).map((endpoint) => [endpoint.id, endpoint]));

  validateAuth(config, roles, errors);
  validateDb(config, tables, errors);
  validateApi(config, roles, tables, errors);
  validateUi(config, roles, tables, endpoints, errors);
  validateBusinessLogic(config, roles, tables, endpoints, errors);

  return { ok: errors.length === 0, errors, warnings };
}

function repairConfig(config, errors) {
  const repairs = [];
  const next = structuredCloneCompat(config || {});

  for (const err of errors) {
    switch (err.code) {
      case "MISSING_TOP_LEVEL":
        fillTopLevel(next, err.meta.key);
        repairs.push(repair(err, `Filled missing top-level key ${err.meta.key}.`));
        break;
      case "PATH_FORMAT":
        setByPath(next, err.path, `/${getByPath(next, err.path).replace(/^\/+/, "")}`);
        repairs.push(repair(err, "Normalized page path to start with /."));
        break;
      case "UNKNOWN_ROLE":
        addRole(next, err.meta.role);
        repairs.push(repair(err, `Added missing role ${err.meta.role}.`));
        break;
      case "UNKNOWN_TABLE":
        addTable(next, err.meta.table);
        repairs.push(repair(err, `Added missing table ${err.meta.table}.`));
        break;
      case "UNKNOWN_COLUMN":
      case "FORM_FIELD_NOT_IN_TABLE":
      case "ENDPOINT_FIELD_NOT_IN_TABLE":
        addColumn(next, err.meta.table, err.meta.column);
        repairs.push(repair(err, `Added missing column ${err.meta.column} to ${err.meta.table}.`));
        break;
      case "FORM_FIELD_NOT_IN_ENDPOINT":
        addEndpointBodyField(next, err.meta.endpointId, err.meta.field);
        repairs.push(repair(err, `Added ${err.meta.field} to endpoint ${err.meta.endpointId} request body.`));
        break;
      case "UI_FIELD_NOT_IN_RESPONSE":
        addEndpointResponseField(next, err.meta.endpointId, err.meta.field);
        repairs.push(repair(err, `Added ${err.meta.field} to endpoint ${err.meta.endpointId} response body.`));
        break;
      case "UI_FIELD_NOT_IN_ENDPOINT":
        addEndpointBodyField(next, err.meta.endpointId, err.meta.field);
        repairs.push(repair(err, `Added ${err.meta.field} to endpoint ${err.meta.endpointId} request body.`));
        break;
      case "UNKNOWN_ENDPOINT":
        removeBrokenEndpointReferences(next, err.meta.endpointId);
        repairs.push(repair(err, `Removed broken UI reference to endpoint ${err.meta.endpointId}.`));
        break;
      case "INVALID_METHOD":
        setByPath(next, err.path, "GET");
        repairs.push(repair(err, "Replaced invalid method with GET."));
        break;
      case "INVALID_OPERATION":
        setByPath(next, err.path, "read");
        repairs.push(repair(err, "Replaced invalid operation with read."));
        break;
      default:
        warningsFor(next).push(`Unrepaired validation issue: ${err.code}`);
    }
  }

  return { config: next, repairs };
}

function parseGeneratedJson(raw) {
  if (typeof raw !== "string") {
    return { ok: false, value: null, repairs: [], error: "Input must be a string." };
  }
  const repairs = [];
  const candidates = [raw.trim()];
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    candidates.push(fenced[1].trim());
    repairs.push("Extracted JSON from fenced block.");
  }
  const objectMatch = raw.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    candidates.push(objectMatch[0]);
    repairs.push("Extracted outer JSON object.");
  }

  for (const candidate of candidates) {
    try {
      return { ok: true, value: JSON.parse(candidate), repairs, error: null };
    } catch (_) {
      const balanced = balanceBraces(candidate);
      if (balanced !== candidate) {
        try {
          repairs.push("Balanced missing closing braces.");
          return { ok: true, value: JSON.parse(balanced), repairs, error: null };
        } catch (err) {
          return { ok: false, value: null, repairs, error: err.message };
        }
      }
    }
  }
  return { ok: false, value: null, repairs, error: "Could not parse JSON." };
}

function validateAuth(config, roles, errors) {
  if (!Array.isArray(config.auth?.roles)) errors.push(issue("TYPE_ERROR", "auth.roles must be an array.", "$.auth.roles"));
  for (const [index, role] of (config.auth?.roles || []).entries()) {
    if (!role.id) errors.push(issue("MISSING_ROLE_ID", "Role is missing id.", `$.auth.roles[${index}].id`));
    if (!Array.isArray(role.permissions)) errors.push(issue("TYPE_ERROR", "Role permissions must be an array.", `$.auth.roles[${index}].permissions`));
  }
  if (!roles.has("user")) errors.push(issue("UNKNOWN_ROLE", "The base user role is required.", "$.auth.roles", { role: "user" }));
}

function validateDb(config, tables, errors) {
  if (!Array.isArray(config.db?.tables)) errors.push(issue("TYPE_ERROR", "db.tables must be an array.", "$.db.tables"));
  for (const [tableIndex, table] of (config.db?.tables || []).entries()) {
    if (!table.name) errors.push(issue("MISSING_TABLE_NAME", "Table is missing name.", `$.db.tables[${tableIndex}].name`));
    if (!Array.isArray(table.columns)) errors.push(issue("TYPE_ERROR", "Table columns must be an array.", `$.db.tables[${tableIndex}].columns`));
    const names = new Set();
    for (const [colIndex, column] of (table.columns || []).entries()) {
      if (!column.name) errors.push(issue("MISSING_COLUMN_NAME", "Column is missing name.", `$.db.tables[${tableIndex}].columns[${colIndex}].name`));
      if (!COLUMN_TYPES.includes(column.type)) {
        errors.push(issue("INVALID_COLUMN_TYPE", `Invalid column type ${column.type}.`, `$.db.tables[${tableIndex}].columns[${colIndex}].type`));
      }
      if (names.has(column.name)) errors.push(issue("DUPLICATE_COLUMN", `Duplicate column ${column.name}.`, `$.db.tables[${tableIndex}].columns[${colIndex}]`));
      names.add(column.name);
      if (column.references && !tables.has(column.references.table)) {
        errors.push(issue("UNKNOWN_TABLE", `Referenced table ${column.references.table} does not exist.`, `$.db.tables[${tableIndex}].columns[${colIndex}].references.table`, { table: column.references.table }));
      }
    }
    if (!names.has("id")) errors.push(issue("UNKNOWN_COLUMN", `Table ${table.name} needs id column.`, `$.db.tables[${tableIndex}].columns`, { table: table.name, column: "id" }));
  }
}

function validateApi(config, roles, tables, errors) {
  if (!Array.isArray(config.api?.endpoints)) errors.push(issue("TYPE_ERROR", "api.endpoints must be an array.", "$.api.endpoints"));
  const seen = new Set();
  for (const [index, endpoint] of (config.api?.endpoints || []).entries()) {
    const prefix = `$.api.endpoints[${index}]`;
    if (!endpoint.id) errors.push(issue("MISSING_ENDPOINT_ID", "Endpoint is missing id.", `${prefix}.id`));
    if (!METHODS.includes(endpoint.method)) errors.push(issue("INVALID_METHOD", `Invalid method ${endpoint.method}.`, `${prefix}.method`));
    if (!endpoint.path?.startsWith("/")) errors.push(issue("PATH_FORMAT", "Endpoint path must start with /.", `${prefix}.path`));
    if (seen.has(`${endpoint.method} ${endpoint.path}`)) errors.push(issue("DUPLICATE_ENDPOINT", "Duplicate endpoint method/path.", prefix));
    seen.add(`${endpoint.method} ${endpoint.path}`);
    for (const role of endpoint.roles || []) {
      if (!roles.has(role)) errors.push(issue("UNKNOWN_ROLE", `Endpoint references missing role ${role}.`, `${prefix}.roles`, { role }));
    }
    if (endpoint.uses?.operation && !OPERATIONS.includes(endpoint.uses.operation)) {
      errors.push(issue("INVALID_OPERATION", `Invalid operation ${endpoint.uses.operation}.`, `${prefix}.uses.operation`));
    }
    if (endpoint.uses?.table && ["create", "update"].includes(endpoint.uses.operation)) {
      const table = tables.get(endpoint.uses.table);
      if (!table) {
        errors.push(issue("UNKNOWN_TABLE", `Endpoint references missing table ${endpoint.uses.table}.`, `${prefix}.uses.table`, { table: endpoint.uses.table }));
      } else {
        const columns = new Set(table.columns.map((column) => column.name));
        for (const field of Object.keys(endpoint.request?.body || {})) {
          if (!columns.has(field)) {
            errors.push(issue("ENDPOINT_FIELD_NOT_IN_TABLE", `Endpoint field ${field} is not in table ${table.name}.`, `${prefix}.request.body.${field}`, { table: table.name, column: field }));
          }
        }
      }
    }
  }
}

function validateUi(config, roles, tables, endpoints, errors) {
  if (!Array.isArray(config.ui?.pages)) errors.push(issue("TYPE_ERROR", "ui.pages must be an array.", "$.ui.pages"));
  for (const [pageIndex, page] of (config.ui?.pages || []).entries()) {
    const prefix = `$.ui.pages[${pageIndex}]`;
    if (!page.id) errors.push(issue("MISSING_PAGE_ID", "Page is missing id.", `${prefix}.id`));
    if (!page.path?.startsWith("/")) errors.push(issue("PATH_FORMAT", "Page path must start with /.", `${prefix}.path`));
    for (const role of page.access?.roles || []) {
      if (!roles.has(role)) errors.push(issue("UNKNOWN_ROLE", `Page references missing role ${role}.`, `${prefix}.access.roles`, { role }));
    }
    for (const [componentIndex, component] of (page.components || []).entries()) {
      const componentPath = `${prefix}.components[${componentIndex}]`;
      if (component.apiEndpoint) {
        const endpoint = endpoints.get(component.apiEndpoint);
        if (!endpoint) {
          errors.push(issue("UNKNOWN_ENDPOINT", `Component references missing endpoint ${component.apiEndpoint}.`, `${componentPath}.apiEndpoint`, { endpointId: component.apiEndpoint }));
          continue;
        }
        const table = endpoint.uses?.table ? tables.get(endpoint.uses.table) : null;
        const tableColumns = new Set((table?.columns || []).map((column) => column.name));
        const responseFields = new Set(Object.keys(endpoint.response?.body || {}));
        const requestFields = new Set(Object.keys(endpoint.request?.body || {}));
        for (const field of component.fields || []) {
          if (endpoint.request?.body && !(field in endpoint.request.body) && component.type === "form" && ["create", "update"].includes(endpoint.uses?.operation)) {
            errors.push(issue("FORM_FIELD_NOT_IN_ENDPOINT", `Form field ${field} is missing from endpoint body.`, `${componentPath}.fields`, { endpointId: endpoint.id, field }));
          }
          if (table && ["form", "dataTable"].includes(component.type) && endpoint.uses?.operation !== "login" && !tableColumns.has(field)) {
            errors.push(issue("FORM_FIELD_NOT_IN_TABLE", `UI field ${field} is missing from table ${table.name}.`, `${componentPath}.fields`, { table: table.name, column: field }));
          }
          if (["metricGrid", "chartGrid", "summary"].includes(component.type) && !responseFields.has(field)) {
            errors.push(issue("UI_FIELD_NOT_IN_RESPONSE", `UI field ${field} is missing from endpoint response.`, `${componentPath}.fields`, { endpointId: endpoint.id, field }));
          }
          if (component.type === "action" && !requestFields.has(field) && !responseFields.has(field)) {
            errors.push(issue("UI_FIELD_NOT_IN_ENDPOINT", `Action field ${field} is missing from endpoint request/response.`, `${componentPath}.fields`, { endpointId: endpoint.id, field }));
          }
        }
      }
    }
  }
}

function validateBusinessLogic(config, roles, tables, endpoints, errors) {
  for (const [index, rule] of (config.businessLogic?.rules || []).entries()) {
    const prefix = `$.businessLogic.rules[${index}]`;
    for (const role of rule.roles || []) {
      if (!roles.has(role)) errors.push(issue("UNKNOWN_ROLE", `Rule references missing role ${role}.`, `${prefix}.roles`, { role }));
    }
    for (const table of rule.tables || []) {
      if (!tables.has(table)) errors.push(issue("UNKNOWN_TABLE", `Rule references missing table ${table}.`, `${prefix}.tables`, { table }));
    }
    for (const endpointId of rule.endpoints || []) {
      if (!endpoints.has(endpointId)) errors.push(issue("UNKNOWN_ENDPOINT", `Rule references missing endpoint ${endpointId}.`, `${prefix}.endpoints`, { endpointId }));
    }
  }
}

function fillTopLevel(config, key) {
  const defaults = {
    version: "1.0",
    app: { name: "Generated App", summary: "Generated from open instruction.", assumptions: [] },
    stages: { intent: {}, systemDesign: {} },
    ui: { pages: [], navigation: [] },
    api: { endpoints: [] },
    db: { tables: [] },
    auth: { roles: [BASE_ROLES.user] },
    businessLogic: { rules: [] }
  };
  config[key] = defaults[key];
}

function addRole(config, roleId) {
  config.auth = config.auth || {};
  config.auth.roles = config.auth.roles || [];
  if (!config.auth.roles.some((role) => role.id === roleId)) {
    config.auth.roles.push(BASE_ROLES[roleId] || { id: roleId, label: titleFromId(roleId), permissions: [] });
  }
}

function addTable(config, tableName) {
  config.db = config.db || {};
  config.db.tables = config.db.tables || [];
  if (!config.db.tables.some((table) => table.name === tableName)) {
    config.db.tables.push({
      name: tableName,
      columns: baseColumns(),
      indexes: []
    });
  }
}

function addColumn(config, tableName, columnName) {
  addTable(config, tableName);
  const table = config.db.tables.find((item) => item.name === tableName);
  if (!table.columns.some((column) => column.name === columnName)) {
    table.columns.push(columnName === "id" ? makeField("id", "uuid", true, { primary: true }) : makeField(columnName, "string", false));
  }
}

function addEndpointBodyField(config, endpointId, field) {
  const endpoint = (config.api?.endpoints || []).find((item) => item.id === endpointId);
  if (!endpoint) return;
  endpoint.request = endpoint.request || {};
  endpoint.request.body = endpoint.request.body || {};
  endpoint.request.body[field] = { type: "string", required: false };
  if (endpoint.uses?.table) addColumn(config, endpoint.uses.table, field);
}

function addEndpointResponseField(config, endpointId, field) {
  const endpoint = (config.api?.endpoints || []).find((item) => item.id === endpointId);
  if (!endpoint) return;
  endpoint.response = endpoint.response || {};
  endpoint.response.body = endpoint.response.body || {};
  endpoint.response.body[field] = { type: "string", required: false };
}

function removeBrokenEndpointReferences(config, endpointId) {
  for (const page of config.ui?.pages || []) {
    for (const component of page.components || []) {
      if (component.apiEndpoint === endpointId) delete component.apiEndpoint;
    }
  }
}

function warningsFor(config) {
  config.validation = config.validation || {};
  config.validation.warnings = config.validation.warnings || [];
  return config.validation.warnings;
}

function baseColumns() {
  return [
    makeField("id", "uuid", true, { primary: true }),
    makeField("createdAt", "datetime", true),
    makeField("updatedAt", "datetime", true)
  ];
}

function issue(code, message, path, meta = {}) {
  return { code, message, path, meta };
}

function repair(error, action) {
  return { code: error.code, path: error.path, action };
}

function getByPath(object, path) {
  return path
    .replace(/^\$\./, "")
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .reduce((acc, key) => (acc == null ? acc : acc[key]), object);
}

function setByPath(object, path, value) {
  const parts = path.replace(/^\$\./, "").replace(/\[(\d+)\]/g, ".$1").split(".");
  const last = parts.pop();
  const target = parts.reduce((acc, key) => acc[key], object);
  target[last] = value;
}

function balanceBraces(text) {
  const opens = (text.match(/\{/g) || []).length;
  const closes = (text.match(/\}/g) || []).length;
  return closes < opens ? `${text}${"}".repeat(opens - closes)}` : text;
}

function titleFromId(id) {
  return String(id).replace(/(^|[-_])(\w)/g, (_, __, letter) => ` ${letter.toUpperCase()}`).trim();
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function structuredCloneCompat(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = {
  validateConfig,
  repairConfig,
  parseGeneratedJson
};
