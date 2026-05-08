"use strict";

const { CAPABILITY_LIBRARY, BASE_ROLES } = require("./contracts");
const { validateConfig, repairConfig } = require("./validator");
const { simulateExecution } = require("./runtime");
const { inferAppName, slugify, titleCase, uniq, pluralize, makeField, stableJson } = require("./utils");

function generateConfig(prompt, options = {}) {
  const startedAt = Date.now();
  const intent = extractIntent(prompt);
  const systemDesign = designSystem(intent);
  let config = generateSchemas(intent, systemDesign);
  config = refineConfig(config);

  let validation = validateConfig(config);
  const repairs = [];
  let retryCount = 0;
  const maxRepairPasses = options.maxRepairPasses ?? 3;

  while (!validation.ok && retryCount < maxRepairPasses) {
    const repaired = repairConfig(config, validation.errors);
    config = refineConfig(repaired.config);
    repairs.push(...repaired.repairs);
    retryCount += 1;
    validation = validateConfig(config);
  }

  const runtime = simulateExecution(config);
  config.validation = {
    status: validation.ok && runtime.ok ? "passed" : "failed",
    errors: validation.errors,
    warnings: validation.warnings,
    repairs,
    retryCount
  };
  config.runtime = runtime;
  config.metrics = {
    latencyMs: options.includeTiming ? Date.now() - startedAt : 0,
    deterministic: true,
    stages: ["intent_extraction", "system_design", "schema_generation", "refinement", "validation_repair", "execution_simulation"]
  };

  return config;
}

function generateJson(prompt, options = {}) {
  return stableJson(generateConfig(prompt, options));
}

function extractIntent(prompt) {
  const original = String(prompt || "").trim();
  const lower = original.toLowerCase();
  const assumptions = [];
  const conflicts = [];
  const requestedCapabilities = [];

  for (const [capability, spec] of Object.entries(CAPABILITY_LIBRARY)) {
    if (spec.keywords.some((keyword) => lower.includes(keyword))) requestedCapabilities.push(capability);
  }

  if (/\b(login|sign in|signin|auth|authentication|role-based|rbac|admin)\b/.test(lower)) requestedCapabilities.push("auth");
  if (/\b(dashboard|home screen|overview)\b/.test(lower)) requestedCapabilities.push("dashboard");
  if (/\b(analytics|metrics|report|reports)\b/.test(lower)) requestedCapabilities.push("analytics");
  if (/\b(payment|payments|premium|subscription|billing|stripe|plan|plans)\b/.test(lower)) requestedCapabilities.push("billing");

  if (requestedCapabilities.length === 0) {
    requestedCapabilities.push("dashboard", "tasks");
    assumptions.push("Prompt was vague, so a dashboard plus task management workflow was selected as a useful default.");
  }

  const roles = ["user"];
  if (/\badmin|admins|analytics|metrics|reports?|role-based|rbac\b/.test(lower)) roles.push("admin");
  if (/\bmanager|managers|team\b/.test(lower)) roles.push("manager");
  if (/\bsales|rep|representative\b/.test(lower) || lower.includes("crm")) roles.push("sales");
  if (/\bcustomer|customers|client portal|portal\b/.test(lower)) roles.push("customer");

  if (lower.includes("without login") && /\b(role-based|rbac|admin|permissions?)\b/.test(lower)) {
    conflicts.push("Role-based access was requested together with no login.");
    assumptions.push("Enabled authentication because role-based access cannot execute safely without identity.");
    requestedCapabilities.push("auth");
  }
  if (lower.includes("no database") && requestedCapabilities.some((capability) => CAPABILITY_LIBRARY[capability])) {
    conflicts.push("Persistent product features were requested together with no database.");
    assumptions.push("Included a database because generated UI and API flows require executable persistence.");
  }
  if (/\bpremium\b/.test(lower) && !/\bpayment|payments|subscription|billing|stripe|plan|plans\b/.test(lower)) {
    assumptions.push("Premium access was modeled with subscriptions even though a payment provider was not specified.");
    requestedCapabilities.push("billing");
  }

  return {
    prompt: original,
    appName: inferAppName(original),
    capabilities: uniq(requestedCapabilities),
    roles: uniq(roles),
    entities: inferEntities(uniq(requestedCapabilities)),
    constraints: {
      needsClarification: original.split(/\s+/).filter(Boolean).length < 4,
      conflicts
    },
    assumptions
  };
}

function designSystem(intent) {
  const entityFlows = intent.entities.map((entity) => ({
    entity,
    table: pluralize(entity.name),
    flow: "crud",
    ownership: intent.roles.includes("admin") ? "owner_or_admin" : "owner"
  }));

  const roles = intent.roles.map((role) => ({ ...BASE_ROLES[role], id: role, label: BASE_ROLES[role]?.label || titleCase(role) }));

  return {
    architecture: "monolith-config",
    entities: entityFlows,
    roles,
    flows: uniq([
      intent.capabilities.includes("auth") ? "email_password_login" : null,
      intent.capabilities.includes("dashboard") ? "dashboard_overview" : null,
      intent.capabilities.includes("analytics") ? "admin_analytics" : null,
      intent.capabilities.includes("billing") ? "premium_subscription_checkout" : null,
      ...entityFlows.map((flow) => `${flow.entity.name}_crud`)
    ]),
    accessModel: intent.roles.includes("admin") ? "role_based_access_control" : "authenticated_user_access",
    qualityPolicy: {
      deterministic: true,
      repairStrategy: "targeted_layer_patch",
      fullRetryAllowed: false
    }
  };
}

function generateSchemas(intent, systemDesign) {
  const appId = slugify(intent.appName);
  const config = {
    version: "1.0",
    app: {
      id: appId,
      name: intent.appName,
      summary: summarizeIntent(intent),
      assumptions: intent.assumptions,
      conflicts: intent.constraints.conflicts
    },
    stages: {
      intent,
      systemDesign
    },
    ui: {
      pages: [],
      navigation: []
    },
    api: {
      basePath: "/api",
      endpoints: []
    },
    db: {
      tables: []
    },
    auth: {
      strategy: intent.capabilities.includes("auth") || intent.roles.length > 1 ? "email_password_session" : "optional_session",
      roles: systemDesign.roles,
      passwordPolicy: {
        minLength: 10,
        requireNumber: true,
        requireSymbol: true
      }
    },
    businessLogic: {
      rules: []
    }
  };

  addUsers(config);
  addAuthApi(config);
  addDashboard(config, intent);

  for (const entity of intent.entities) {
    addEntity(config, entity, intent);
  }

  if (intent.capabilities.includes("analytics")) addAnalytics(config, intent);
  if (intent.capabilities.includes("billing")) addBilling(config, intent);
  addRoleRules(config, intent);

  return config;
}

function refineConfig(config) {
  dedupeById(config.ui.pages);
  dedupeById(config.api.endpoints);
  dedupeByName(config.db.tables);

  for (const page of config.ui.pages) {
    if (!page.path.startsWith("/")) page.path = `/${page.path}`;
    page.layout = page.layout || "app";
    page.access = page.access || { public: false, roles: ["user"] };
    page.components = page.components || [];
  }

  for (const endpoint of config.api.endpoints) {
    if (!endpoint.path.startsWith("/")) endpoint.path = `/${endpoint.path}`;
    endpoint.auth = Boolean(endpoint.auth);
    endpoint.roles = endpoint.auth ? uniq(endpoint.roles?.length ? endpoint.roles : ["user"]) : [];
    endpoint.request = endpoint.request || { params: {}, query: {}, body: {} };
    endpoint.response = endpoint.response || { body: { ok: { type: "boolean", required: true } } };
  }

  return config;
}

function inferEntities(capabilities) {
  return capabilities
    .filter((capability) => CAPABILITY_LIBRARY[capability])
    .map((capability) => {
      const spec = CAPABILITY_LIBRARY[capability];
      return {
        capability,
        name: spec.entity,
        plural: pluralize(spec.entity),
        fields: spec.fields.map(([name, type, required, extra]) => ({ name, type, required, ...(extra || {}) })),
        permissions: spec.permissions
      };
    });
}

function addUsers(config) {
  config.db.tables.push({
    name: "users",
    columns: [
      makeField("id", "uuid", true, { primary: true }),
      makeField("email", "string", true, { unique: true }),
      makeField("passwordHash", "string", true),
      makeField("role", "enum", true, { values: config.auth.roles.map((role) => role.id) }),
      makeField("plan", "enum", true, { values: ["free", "premium"], default: "free" }),
      makeField("createdAt", "datetime", true),
      makeField("updatedAt", "datetime", true)
    ],
    indexes: [{ fields: ["email"], unique: true }]
  });
}

function addAuthApi(config) {
  config.ui.pages.push({
    id: "login",
    path: "/login",
    title: "Login",
    layout: "auth",
    access: { public: true, roles: [] },
    components: [
      {
        id: "login-form",
        type: "form",
        apiEndpoint: "auth.login",
        fields: ["email", "password"]
      }
    ]
  });
  config.api.endpoints.push({
    id: "auth.login",
    method: "POST",
    path: "/api/auth/login",
    auth: false,
    roles: [],
    request: {
      params: {},
      query: {},
      body: {
        email: { type: "string", required: true, format: "email" },
        password: { type: "string", required: true, minLength: 10 }
      }
    },
    response: {
      body: {
        userId: { type: "uuid", required: true },
        role: { type: "string", required: true },
        sessionToken: { type: "string", required: true }
      }
    },
    uses: { table: "users", operation: "login" }
  });
}

function addDashboard(config, intent) {
  config.ui.pages.push({
    id: "dashboard",
    path: "/dashboard",
    title: "Dashboard",
    layout: "app",
    access: { public: false, roles: readableRoles(intent) },
    components: [
      {
        id: "dashboard-summary",
        type: "metricGrid",
        apiEndpoint: "dashboard.read",
        fields: ["totalRecords", "recentActivity", "plan"]
      }
    ]
  });
  config.ui.navigation.push({ label: "Dashboard", pageId: "dashboard", roles: readableRoles(intent) });
  config.api.endpoints.push({
    id: "dashboard.read",
    method: "GET",
    path: "/api/dashboard",
    auth: true,
    roles: readableRoles(intent),
    request: { params: {}, query: {}, body: {} },
    response: {
      body: {
        totalRecords: { type: "integer", required: true },
        recentActivity: { type: "json", required: true },
        plan: { type: "string", required: true }
      }
    },
    uses: { operation: "aggregate" }
  });
}

function addEntity(config, entity, intent) {
  const tableName = entity.plural;
  const columns = [
    makeField("id", "uuid", true, { primary: true }),
    makeField("ownerId", "uuid", true, { references: { table: "users", column: "id" } }),
    ...entity.fields.map((field) => makeField(field.name, field.type, field.required, field.values ? { values: field.values } : field.default !== undefined ? { default: field.default } : {})),
    makeField("createdAt", "datetime", true),
    makeField("updatedAt", "datetime", true)
  ];

  config.db.tables.push({
    name: tableName,
    columns,
    indexes: [{ fields: ["ownerId"] }]
  });

  const pageId = entity.plural;
  const fields = entity.fields.map((field) => field.name);
  config.ui.pages.push({
    id: pageId,
    path: `/${entity.plural}`,
    title: titleCase(entity.plural),
    layout: "app",
    access: { public: false, roles: readableRoles(intent) },
    components: [
      {
        id: `${entity.name}-table`,
        type: "dataTable",
        apiEndpoint: `${entity.plural}.list`,
        fields: ["id", ...fields]
      },
      {
        id: `${entity.name}-form`,
        type: "form",
        apiEndpoint: `${entity.plural}.create`,
        fields
      }
    ]
  });
  config.ui.navigation.push({ label: titleCase(entity.plural), pageId, roles: readableRoles(intent) });

  config.api.endpoints.push(
    {
      id: `${entity.plural}.list`,
      method: "GET",
      path: `/api/${entity.plural}`,
      auth: true,
      roles: readableRoles(intent),
      request: { params: {}, query: { limit: { type: "integer", required: false }, offset: { type: "integer", required: false } }, body: {} },
      response: { body: { items: { type: "json", required: true }, total: { type: "integer", required: true } } },
      uses: { table: tableName, operation: "list" }
    },
    {
      id: `${entity.plural}.create`,
      method: "POST",
      path: `/api/${entity.plural}`,
      auth: true,
      roles: writableRoles(intent),
      request: { params: {}, query: {}, body: requestBodyFromFields(entity.fields) },
      response: { body: { id: { type: "uuid", required: true } } },
      uses: { table: tableName, operation: "create" }
    },
    {
      id: `${entity.plural}.update`,
      method: "PATCH",
      path: `/api/${entity.plural}/{id}`,
      auth: true,
      roles: writableRoles(intent),
      request: { params: { id: { type: "uuid", required: true } }, query: {}, body: requestBodyFromFields(entity.fields, false) },
      response: { body: { id: { type: "uuid", required: true } } },
      uses: { table: tableName, operation: "update" }
    }
  );

  config.businessLogic.rules.push({
    id: `${entity.plural}.ownership`,
    type: "row_access",
    description: `${titleCase(entity.plural)} are scoped to ownerId unless the actor is admin.`,
    roles: readableRoles(intent),
    tables: [tableName],
    endpoints: [`${entity.plural}.list`, `${entity.plural}.create`, `${entity.plural}.update`],
    expression: "record.ownerId == actor.id || actor.role == 'admin'"
  });
}

function addAnalytics(config, intent) {
  config.db.tables.push({
    name: "analyticsEvents",
    columns: [
      makeField("id", "uuid", true, { primary: true }),
      makeField("actorId", "uuid", false, { references: { table: "users", column: "id" } }),
      makeField("eventName", "string", true),
      makeField("payload", "json", false),
      makeField("createdAt", "datetime", true),
      makeField("updatedAt", "datetime", true)
    ],
    indexes: [{ fields: ["eventName"] }, { fields: ["createdAt"] }]
  });
  config.ui.pages.push({
    id: "admin-analytics",
    path: "/admin/analytics",
    title: "Analytics",
    layout: "app",
    access: { public: false, roles: ["admin"] },
    components: [
      {
        id: "analytics-charts",
        type: "chartGrid",
        apiEndpoint: "admin.analytics.read",
        fields: ["activeUsers", "conversionRate", "revenue"]
      }
    ]
  });
  config.ui.navigation.push({ label: "Analytics", pageId: "admin-analytics", roles: ["admin"] });
  config.api.endpoints.push({
    id: "admin.analytics.read",
    method: "GET",
    path: "/api/admin/analytics",
    auth: true,
    roles: ["admin"],
    request: { params: {}, query: { range: { type: "string", required: false } }, body: {} },
    response: {
      body: {
        activeUsers: { type: "integer", required: true },
        conversionRate: { type: "decimal", required: true },
        revenue: { type: "decimal", required: true }
      }
    },
    uses: { table: "analyticsEvents", operation: "aggregate" }
  });
  config.businessLogic.rules.push({
    id: "analytics.admin-only",
    type: "role_access",
    description: "Analytics are visible only to admins.",
    roles: ["admin"],
    tables: ["analyticsEvents"],
    endpoints: ["admin.analytics.read"],
    expression: "actor.role == 'admin'"
  });
}

function addBilling(config, intent) {
  config.db.tables.push(
    {
      name: "subscriptions",
      columns: [
        makeField("id", "uuid", true, { primary: true }),
        makeField("userId", "uuid", true, { references: { table: "users", column: "id" } }),
        makeField("plan", "enum", true, { values: ["free", "premium"] }),
        makeField("status", "enum", true, { values: ["active", "past_due", "cancelled"] }),
        makeField("currentPeriodEnd", "datetime", false),
        makeField("createdAt", "datetime", true),
        makeField("updatedAt", "datetime", true)
      ],
      indexes: [{ fields: ["userId"], unique: true }]
    },
    {
      name: "payments",
      columns: [
        makeField("id", "uuid", true, { primary: true }),
        makeField("userId", "uuid", true, { references: { table: "users", column: "id" } }),
        makeField("amount", "decimal", true),
        makeField("status", "enum", true, { values: ["created", "paid", "failed", "refunded"] }),
        makeField("providerReference", "string", false),
        makeField("createdAt", "datetime", true),
        makeField("updatedAt", "datetime", true)
      ],
      indexes: [{ fields: ["userId"] }]
    }
  );
  config.ui.pages.push({
    id: "billing",
    path: "/billing",
    title: "Billing",
    layout: "app",
    access: { public: false, roles: readableRoles(intent) },
    components: [
      {
        id: "plan-status",
        type: "summary",
        apiEndpoint: "billing.status",
        fields: ["plan", "status", "currentPeriodEnd"]
      },
      {
        id: "premium-checkout",
        type: "action",
        apiEndpoint: "billing.checkout",
        fields: ["plan"]
      }
    ]
  });
  config.ui.navigation.push({ label: "Billing", pageId: "billing", roles: readableRoles(intent) });
  config.api.endpoints.push(
    {
      id: "billing.status",
      method: "GET",
      path: "/api/billing/status",
      auth: true,
      roles: readableRoles(intent),
      request: { params: {}, query: {}, body: {} },
      response: { body: { plan: { type: "string", required: true }, status: { type: "string", required: true }, currentPeriodEnd: { type: "datetime", required: false } } },
      uses: { table: "subscriptions", operation: "status" }
    },
    {
      id: "billing.checkout",
      method: "POST",
      path: "/api/billing/checkout",
      auth: true,
      roles: readableRoles(intent),
      request: { params: {}, query: {}, body: { plan: { type: "string", required: true, enum: ["premium"] } } },
      response: { body: { checkoutUrl: { type: "string", required: true } } },
      uses: { table: "payments", operation: "checkout" }
    }
  );
  config.businessLogic.rules.push({
    id: "premium.gating",
    type: "premium_gate",
    description: "Premium-only functionality requires an active premium subscription.",
    roles: readableRoles(intent),
    tables: ["subscriptions", "payments"],
    endpoints: ["billing.checkout", "billing.status"],
    expression: "actor.plan == 'premium' || requestedPlan == 'premium'"
  });
}

function addRoleRules(config, intent) {
  if (!intent.roles.includes("admin")) return;
  config.businessLogic.rules.push({
    id: "admin.full-access",
    type: "role_access",
    description: "Admins can access all configured resources.",
    roles: ["admin"],
    tables: config.db.tables.map((table) => table.name),
    endpoints: config.api.endpoints.map((endpoint) => endpoint.id),
    expression: "actor.role == 'admin'"
  });
}

function readableRoles(intent) {
  return uniq(["user", ...intent.roles]);
}

function writableRoles(intent) {
  return uniq(["user", ...intent.roles.filter((role) => role !== "customer")]);
}

function requestBodyFromFields(fields, requiredOverride) {
  return fields.reduce((body, field) => {
    body[field.name] = { type: field.type, required: requiredOverride ?? field.required };
    if (field.values) body[field.name].enum = field.values;
    return body;
  }, {});
}

function summarizeIntent(intent) {
  return `Generated ${intent.capabilities.join(", ")} application from open instruction.`;
}

function dedupeById(items) {
  dedupe(items, (item) => item.id);
}

function dedupeByName(items) {
  dedupe(items, (item) => item.name);
}

function dedupe(items, keyFn) {
  const seen = new Set();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const key = keyFn(items[index]);
    if (seen.has(key)) items.splice(index, 1);
    seen.add(key);
  }
}

module.exports = {
  generateConfig,
  generateJson,
  extractIntent,
  designSystem,
  generateSchemas,
  refineConfig
};
