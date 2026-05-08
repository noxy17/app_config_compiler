"use strict";

const COLUMN_TYPES = ["uuid", "string", "text", "integer", "decimal", "boolean", "date", "datetime", "enum", "json"];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const OPERATIONS = ["login", "list", "read", "create", "update", "delete", "aggregate", "checkout", "status"];

const BASE_ROLES = {
  user: {
    id: "user",
    label: "User",
    permissions: ["dashboard.read", "profile.read", "profile.update"]
  },
  admin: {
    id: "admin",
    label: "Admin",
    permissions: ["*"]
  },
  manager: {
    id: "manager",
    label: "Manager",
    permissions: ["dashboard.read", "reports.read", "team.read"]
  },
  sales: {
    id: "sales",
    label: "Sales",
    permissions: ["dashboard.read", "contacts.read", "contacts.write", "deals.read", "deals.write"]
  },
  customer: {
    id: "customer",
    label: "Customer",
    permissions: ["dashboard.read", "profile.read", "profile.update", "billing.read"]
  }
};

const CAPABILITY_LIBRARY = {
  contacts: {
    entity: "contact",
    keywords: ["contact", "contacts", "crm", "lead", "leads"],
    fields: [
      ["firstName", "string", true],
      ["lastName", "string", true],
      ["email", "string", true],
      ["phone", "string", false],
      ["status", "enum", true, { values: ["new", "active", "inactive"] }]
    ],
    permissions: ["contacts.read", "contacts.write"]
  },
  companies: {
    entity: "company",
    keywords: ["company", "companies", "account", "accounts"],
    fields: [
      ["name", "string", true],
      ["website", "string", false],
      ["industry", "string", false]
    ],
    permissions: ["companies.read", "companies.write"]
  },
  deals: {
    entity: "deal",
    keywords: ["deal", "deals", "pipeline", "opportunity", "opportunities"],
    fields: [
      ["name", "string", true],
      ["amount", "decimal", true],
      ["stage", "enum", true, { values: ["lead", "qualified", "proposal", "won", "lost"] }],
      ["closeDate", "date", false]
    ],
    permissions: ["deals.read", "deals.write"]
  },
  tasks: {
    entity: "task",
    keywords: ["task", "tasks", "todo", "todos"],
    fields: [
      ["title", "string", true],
      ["description", "text", false],
      ["dueDate", "date", false],
      ["done", "boolean", true, { default: false }]
    ],
    permissions: ["tasks.read", "tasks.write"]
  },
  products: {
    entity: "product",
    keywords: ["product", "products", "catalog"],
    fields: [
      ["name", "string", true],
      ["price", "decimal", true],
      ["active", "boolean", true, { default: true }]
    ],
    permissions: ["products.read", "products.write"]
  },
  orders: {
    entity: "order",
    keywords: ["order", "orders", "checkout", "commerce"],
    fields: [
      ["orderNumber", "string", true],
      ["status", "enum", true, { values: ["draft", "paid", "fulfilled", "cancelled"] }],
      ["total", "decimal", true]
    ],
    permissions: ["orders.read", "orders.write"]
  },
  appointments: {
    entity: "appointment",
    keywords: ["appointment", "appointments", "booking", "bookings", "schedule", "scheduling"],
    fields: [
      ["title", "string", true],
      ["startsAt", "datetime", true],
      ["endsAt", "datetime", true],
      ["status", "enum", true, { values: ["requested", "confirmed", "cancelled"] }]
    ],
    permissions: ["appointments.read", "appointments.write"]
  }
};

module.exports = {
  COLUMN_TYPES,
  METHODS,
  OPERATIONS,
  BASE_ROLES,
  CAPABILITY_LIBRARY
};
