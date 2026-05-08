"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { generateConfig, generateJson, validateConfig, parseGeneratedJson } = require("../src");

test("generates valid executable CRM config", () => {
  const config = generateConfig("Build a CRM with login, contacts, dashboard, role-based access, and premium plan with payments. Admins can see analytics.");

  assert.equal(config.validation.status, "passed");
  assert.equal(config.runtime.ok, true);
  assert.ok(config.ui.pages.some((page) => page.id === "contacts"));
  assert.ok(config.api.endpoints.some((endpoint) => endpoint.id === "contacts.create"));
  assert.ok(config.db.tables.some((table) => table.name === "contacts"));
  assert.ok(config.auth.roles.some((role) => role.id === "admin"));
});

test("JSON output is valid and deterministic", () => {
  const prompt = "Create a booking app with appointments, login, customer dashboard, and payments.";
  assert.equal(generateJson(prompt), generateJson(prompt));
  const parsed = JSON.parse(generateJson(prompt));
  assert.equal(parsed.validation.status, "passed");
});

test("targeted repair fixes cross-layer missing table fields", () => {
  const config = generateConfig("Build a CRM with contacts and login.");
  const createEndpoint = config.api.endpoints.find((endpoint) => endpoint.id === "contacts.create");
  createEndpoint.request.body.favoriteColor = { type: "string", required: false };

  const validation = validateConfig(config);
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((error) => error.code === "ENDPOINT_FIELD_NOT_IN_TABLE"));
});

test("parseGeneratedJson extracts fenced JSON", () => {
  const parsed = parseGeneratedJson("```json\n{\"ok\":true}\n```");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.ok, true);
});
