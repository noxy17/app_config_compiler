"use strict";

function simulateExecution(config) {
  const failures = [];
  const db = new Map();
  const routes = new Map();

  for (const table of config.db?.tables || []) {
    db.set(table.name, []);
  }

  for (const endpoint of config.api?.endpoints || []) {
    routes.set(`${endpoint.method} ${endpoint.path}`, endpoint);
  }

  for (const page of config.ui?.pages || []) {
    for (const component of page.components || []) {
      if (component.apiEndpoint && !config.api.endpoints.some((endpoint) => endpoint.id === component.apiEndpoint)) {
        failures.push(`Page ${page.id} references unavailable endpoint ${component.apiEndpoint}.`);
      }
    }
  }

  let executedEndpoints = 0;
  for (const endpoint of config.api?.endpoints || []) {
    const result = executeEndpoint(endpoint, db);
    executedEndpoints += 1;
    if (!result.ok) failures.push(result.error);
  }

  return {
    ok: failures.length === 0,
    pagesMounted: config.ui?.pages?.length || 0,
    executedEndpoints,
    tablesInitialized: db.size,
    failures
  };
}

function executeEndpoint(endpoint, db) {
  if (endpoint.uses?.table && !db.has(endpoint.uses.table)) {
    return { ok: false, error: `Endpoint ${endpoint.id} cannot find table ${endpoint.uses.table}.` };
  }
  if (endpoint.uses?.operation === "create") {
    const row = {};
    for (const [field, schema] of Object.entries(endpoint.request?.body || {})) {
      if (schema.required && sampleValue(schema.type) == null) {
        return { ok: false, error: `Endpoint ${endpoint.id} cannot produce sample value for ${field}.` };
      }
      row[field] = sampleValue(schema.type);
    }
    db.get(endpoint.uses.table).push({ id: "sim-id", ...row });
  }
  if (endpoint.uses?.operation === "checkout" && !endpoint.roles?.length) {
    return { ok: false, error: `Checkout endpoint ${endpoint.id} must be role protected.` };
  }
  return { ok: true };
}

function sampleValue(type) {
  const values = {
    uuid: "sim-id",
    string: "sample",
    text: "sample text",
    integer: 1,
    decimal: 10.5,
    boolean: true,
    date: "2026-05-06",
    datetime: "2026-05-06T00:00:00.000Z",
    enum: "sample",
    json: {}
  };
  return values[type];
}

module.exports = {
  simulateExecution
};
