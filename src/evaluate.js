"use strict";

const fs = require("fs");
const path = require("path");
const { generateConfig } = require("./pipeline");

const dataset = [
  { kind: "product", prompt: "Build a CRM with login, contacts, dashboard, role-based access, and premium plan with payments. Admins can see analytics." },
  { kind: "product", prompt: "Create a sales pipeline tool with companies, deals, tasks, managers, dashboard, and reports." },
  { kind: "product", prompt: "Build an ecommerce admin with products, orders, customer portal, billing, and admin analytics." },
  { kind: "product", prompt: "Make a booking app with appointments, login, customer dashboard, premium subscriptions, and admin metrics." },
  { kind: "product", prompt: "Create a lightweight task manager with users, dashboard, and manager team reports." },
  { kind: "product", prompt: "Build a customer support CRM with contacts, companies, tasks, role-based access, and analytics." },
  { kind: "product", prompt: "Create a product catalog and order management system with login and admin dashboards." },
  { kind: "product", prompt: "Build a client portal with appointments, payments, customer dashboard, and admin analytics." },
  { kind: "product", prompt: "Make a sales rep workspace with leads, contacts, deals, dashboard, and premium plan." },
  { kind: "product", prompt: "Create an operations dashboard with tasks, reports, managers, login, and role permissions." },
  { kind: "edge", prompt: "App" },
  { kind: "edge", prompt: "Build something useful" },
  { kind: "edge", prompt: "Build a CRM with contacts but no database." },
  { kind: "edge", prompt: "Create a dashboard without login but with role-based admin permissions." },
  { kind: "edge", prompt: "Build premium-only analytics but do not mention payments." },
  { kind: "edge", prompt: "Make a tool for teams and reports, maybe contacts, not sure." },
  { kind: "edge", prompt: "Build orders and products with customers but admins should not exist except admins can see metrics." },
  { kind: "edge", prompt: "Create a scheduling app with appointments, no auth, and manager permissions." },
  { kind: "edge", prompt: "Need contacts, deals, tasks, billing, dashboard, analytics, and everything should just work." },
  { kind: "edge", prompt: "Build login." }
];

function evaluate() {
  const startedAt = Date.now();
  const results = dataset.map((item, index) => {
    const caseStart = Date.now();
    const config = generateConfig(item.prompt);
    const success = config.validation.status === "passed" && config.runtime.ok;
    const failureTypes = [
      ...new Set([
        ...config.validation.errors.map((error) => error.code),
        ...config.runtime.failures.map(() => "RUNTIME_FAILURE")
      ])
    ];
    return {
      id: index + 1,
      kind: item.kind,
      prompt: item.prompt,
      success,
      retries: config.validation.retryCount,
      repairs: config.validation.repairs.length,
      failureTypes,
      latencyMs: Date.now() - caseStart,
      pages: config.ui.pages.length,
      endpoints: config.api.endpoints.length,
      tables: config.db.tables.length
    };
  });

  const summary = {
    generatedAt: new Date().toISOString(),
    totalCases: results.length,
    successCount: results.filter((result) => result.success).length,
    successRate: Number((results.filter((result) => result.success).length / results.length).toFixed(2)),
    averageRetries: average(results.map((result) => result.retries)),
    averageRepairs: average(results.map((result) => result.repairs)),
    averageLatencyMs: average(results.map((result) => result.latencyMs)),
    p95LatencyMs: percentile(results.map((result) => result.latencyMs), 0.95),
    failureTypes: summarizeFailures(results),
    costQualityTradeoff: {
      currentMode: "deterministic_rules",
      modelCallsPerRequest: 0,
      qualityGuardrails: ["strict contract validation", "targeted repair", "execution simulation"],
      tradeoff: "This mode minimizes latency and cost. A production LLM mode can be added at intent extraction and schema generation, while retaining the same validator and targeted repair loop to spend extra tokens only on failed layers."
    }
  };

  const report = { summary: { ...summary, totalLatencyMs: Date.now() - startedAt }, results };
  const reportDir = path.join(process.cwd(), "reports");
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(path.join(reportDir, "evaluation-report.json"), JSON.stringify(report, null, 2));

  printReport(report);
}

function average(values) {
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2));
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1);
  return sorted[index];
}

function summarizeFailures(results) {
  return results.reduce((acc, result) => {
    for (const type of result.failureTypes) acc[type] = (acc[type] || 0) + 1;
    return acc;
  }, {});
}

function printReport(report) {
  console.log("Evaluation summary");
  console.log(JSON.stringify(report.summary, null, 2));
  console.log("");
  console.log("Cases");
  for (const result of report.results) {
    console.log(`${String(result.id).padStart(2, "0")} ${result.kind.padEnd(7)} success=${String(result.success).padEnd(5)} retries=${result.retries} repairs=${result.repairs} latencyMs=${result.latencyMs} pages=${result.pages} endpoints=${result.endpoints} tables=${result.tables}`);
  }
}

if (require.main === module) evaluate();

module.exports = {
  dataset,
  evaluate
};
