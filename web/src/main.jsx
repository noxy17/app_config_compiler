import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Briefcase, CalendarCheck, CheckCircle2, Download, ListChecks, Play, ShoppingCart } from "lucide-react";
import "./styles.css";

const examples = [
  {
    label: "CRM",
    icon: Briefcase,
    prompt:
      "Build a CRM with login, contacts, dashboard, role-based access, and premium plan with payments. Admins can see analytics."
  },
  {
    label: "Booking",
    icon: CalendarCheck,
    prompt: "Build a booking app with appointments, login, payments, customer dashboard, and admin analytics."
  },
  {
    label: "Commerce",
    icon: ShoppingCart,
    prompt: "Create an ecommerce admin with products, orders, customer portal, billing, and role-based access."
  },
  {
    label: "Tasks",
    icon: ListChecks,
    prompt: "Build a task manager with login, dashboard, managers, team reports, and permissions."
  }
];

function App() {
  const [prompt, setPrompt] = useState(examples[0].prompt);
  const [config, setConfig] = useState(null);
  const [evaluation, setEvaluation] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [focusLayer, setFocusLayer] = useState("ui");
  const [loading, setLoading] = useState("generate");
  const [message, setMessage] = useState("Ready");

  useEffect(() => {
    generate();
  }, []);

  async function generate(nextPrompt = prompt) {
    setLoading("generate");
    setMessage("Generating");
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: nextPrompt })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Generation failed");
      setConfig(payload);
      setActiveTab("overview");
      setMessage("Generated");
    } catch (err) {
      setMessage(err.message);
    } finally {
      setLoading("");
    }
  }

  async function runEvaluation() {
    setLoading("evaluate");
    setMessage("Evaluating");
    setActiveTab("evaluation");
    try {
      const response = await fetch("/api/evaluate");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Evaluation failed");
      setEvaluation(payload);
      setMessage("Evaluated");
    } catch (err) {
      setMessage(err.message);
    } finally {
      setLoading("");
    }
  }

  function chooseExample(example) {
    setPrompt(example.prompt);
    generate(example.prompt);
  }

  function downloadJson() {
    if (!config) return;
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${config.app?.id || "generated"}-config.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const passed = config?.validation?.status === "passed" && config?.runtime?.ok;
  const stats = useMemo(() => buildStats(config), [config]);

  return (
    <main className={`app-shell ${loading ? "is-loading" : ""}`}>
      <section className="top-bar">
        <div>
          <p className="eyebrow">React config studio</p>
          <h1>Open Instruction Config Generator</h1>
        </div>
        <div className={`run-state ${passed ? "ok" : message === "Ready" ? "" : "bad"}`}>
          <span>{loading ? "Working" : message}</span>
        </div>
      </section>

      <section className="workspace">
        <aside className="prompt-panel">
          <div className="panel-head">
            <h2>Prompt</h2>
            <span>{prompt.length} chars</span>
          </div>
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} spellCheck="true" />

          <div className="action-row">
            <button className="primary-btn" type="button" onClick={() => generate()} disabled={Boolean(loading)}>
              <span className="button-logo" aria-hidden="true"><Play size={18} strokeWidth={2.6} /></span>
              <span>Generate</span>
            </button>
            <button className="secondary-btn" type="button" onClick={runEvaluation} disabled={Boolean(loading)}>
              <span className="button-logo" aria-hidden="true"><CheckCircle2 size={18} strokeWidth={2.4} /></span>
              <span>Evaluate</span>
            </button>
            <button className="icon-btn" type="button" onClick={downloadJson} disabled={!config} title="Download JSON" aria-label="Download JSON">
              <Download size={18} strokeWidth={2.4} />
            </button>
          </div>

          <div className="example-grid">
            {examples.map((example) => {
              const ExampleIcon = example.icon;
              return (
                <button type="button" key={example.label} onClick={() => chooseExample(example)}>
                  <span className="example-logo" aria-hidden="true"><ExampleIcon size={16} strokeWidth={2.4} /></span>
                  <span>{example.label}</span>
                </button>
              );
            })}
          </div>

          <PipelineRail loading={loading} passed={passed} />

          <div className="quality-card">
            <h3>Quality Loop</h3>
            <ol>
              <li>Extract intent</li>
              <li>Design system</li>
              <li>Generate schemas</li>
              <li>Validate and repair</li>
              <li>Simulate execution</li>
            </ol>
          </div>
        </aside>

        <section className="result-panel">
          <div className="stat-strip">
            {stats.map((stat) => (
              <Metric key={stat.label} label={stat.label} value={stat.value} tone={stat.tone} active={Boolean(loading)} />
            ))}
          </div>

          <div className="tabs" role="tablist" aria-label="Output views">
            {["overview", "layers", "json", "evaluation"].map((tab) => (
              <button key={tab} type="button" className={activeTab === tab ? "active" : ""} onClick={() => setActiveTab(tab)}>
                {title(tab)}
              </button>
            ))}
          </div>

          <div className="tab-body" key={activeTab}>
            {activeTab === "overview" && <Overview config={config} />}
            {activeTab === "layers" && <Layers config={config} focusLayer={focusLayer} setFocusLayer={setFocusLayer} />}
            {activeTab === "json" && <JsonView config={config} />}
            {activeTab === "evaluation" && <Evaluation report={evaluation} runEvaluation={runEvaluation} loading={loading === "evaluate"} />}
          </div>
        </section>
      </section>
    </main>
  );
}

function Metric({ label, value, tone, active }) {
  return (
    <article className={`metric ${tone || ""} ${active ? "active" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function PipelineRail({ loading, passed }) {
  const steps = ["Intent", "Design", "Schemas", "Repair", "Runtime"];
  return (
    <section className={`pipeline-rail ${loading ? "running" : passed ? "complete" : ""}`} aria-label="Generation pipeline">
      {steps.map((step, index) => (
        <div className="pipeline-step" style={{ "--delay": `${index * 90}ms` }} key={step}>
          <span>{index + 1}</span>
          <strong>{step}</strong>
        </div>
      ))}
    </section>
  );
}

function Overview({ config }) {
  if (!config) return <EmptyState title="No config yet" text="Generate a prompt to see the app contract." />;

  const groups = [
    ["Pages", config.ui.pages.map((page) => `${page.path} - ${page.title}`)],
    ["Roles", config.auth.roles.map((role) => role.id)],
    ["Database", config.db.tables.map((table) => `${table.name} (${table.columns.length})`)],
    ["Business Logic", config.businessLogic.rules.map((rule) => `${rule.type}: ${rule.id}`)]
  ];

  return (
    <div className="overview-grid">
      <section className="project-card">
        <div>
          <p className="eyebrow">Generated app</p>
          <h2>{config.app.name}</h2>
          <p>{config.app.summary}</p>
        </div>
        <div className="health-row">
          <span className={config.validation.status === "passed" ? "health ok" : "health bad"}>{config.validation.status}</span>
          <span className={config.runtime.ok ? "health ok" : "health bad"}>{config.runtime.ok ? "runtime ok" : "runtime failed"}</span>
        </div>
      </section>

      {groups.map(([heading, items]) => (
        <InfoGroup key={heading} heading={heading} items={items} />
      ))}
    </div>
  );
}

function Layers({ config, focusLayer, setFocusLayer }) {
  if (!config) return <EmptyState title="No layers yet" text="Generate a prompt to inspect UI, API, DB, auth, and logic." />;

  const layers = {
    ui: {
      title: "UI Schema",
      items: config.ui.pages.map((page) => ({
        title: page.title,
        meta: page.path,
        detail: `${page.components.length} components - ${page.access.public ? "public" : page.access.roles.join(", ")}`
      }))
    },
    api: {
      title: "API Schema",
      items: config.api.endpoints.map((endpoint) => ({
        title: endpoint.id,
        meta: `${endpoint.method} ${endpoint.path}`,
        detail: endpoint.roles.length ? endpoint.roles.join(", ") : "public"
      }))
    },
    db: {
      title: "Database Schema",
      items: config.db.tables.map((table) => ({
        title: table.name,
        meta: `${table.columns.length} columns`,
        detail: table.columns.map((column) => column.name).join(", ")
      }))
    },
    auth: {
      title: "Auth Rules",
      items: config.auth.roles.map((role) => ({
        title: role.label,
        meta: role.id,
        detail: role.permissions.join(", ")
      }))
    },
    logic: {
      title: "Business Logic",
      items: config.businessLogic.rules.map((rule) => ({
        title: rule.id,
        meta: rule.type,
        detail: rule.description
      }))
    }
  };

  return (
    <div className="layer-layout">
      <div className="layer-switcher">
        {Object.entries(layers).map(([key, layer]) => (
          <button key={key} className={focusLayer === key ? "active" : ""} type="button" onClick={() => setFocusLayer(key)}>
            {layer.title}
          </button>
        ))}
      </div>
      <div className="records">
        <h2>{layers[focusLayer].title}</h2>
        {layers[focusLayer].items.map((item) => (
          <article className="record" key={`${item.title}-${item.meta}`}>
            <div>
              <strong>{item.title}</strong>
              <span>{item.meta}</span>
            </div>
            <p>{item.detail}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

function JsonView({ config }) {
  return <pre className="json-view">{JSON.stringify(config || {}, null, 2)}</pre>;
}

function Evaluation({ report, runEvaluation, loading }) {
  if (!report) {
    return (
      <EmptyState
        title="Evaluation not run"
        text="Run the 20-prompt suite to measure success rate, retries, repairs, and latency."
        action={<button className="primary-btn" type="button" onClick={runEvaluation} disabled={loading}>Run Evaluation</button>}
      />
    );
  }

  return (
    <div className="evaluation-view">
      <div className="summary-row">
        <Metric label="Success" value={`${report.summary.successCount}/${report.summary.totalCases}`} tone="ok" />
        <Metric label="Rate" value={`${Math.round(report.summary.successRate * 100)}%`} tone="ok" />
        <Metric label="Retries" value={report.summary.averageRetries} />
        <Metric label="Latency" value={`${report.summary.averageLatencyMs} ms`} />
      </div>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>Kind</th>
            <th>Result</th>
            <th>Prompt</th>
            <th>Shape</th>
          </tr>
        </thead>
        <tbody>
          {report.results.map((item) => (
            <tr key={item.id}>
              <td>{item.id}</td>
              <td>{item.kind}</td>
              <td className={item.success ? "success" : "failure"}>{item.success ? "Passed" : "Failed"}</td>
              <td>{item.prompt}</td>
              <td>{item.pages} pages - {item.endpoints} APIs - {item.tables} tables</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InfoGroup({ heading, items }) {
  return (
    <section className="info-group">
      <h3>{heading}</h3>
      <div className="chip-list">
        {items.map((item) => (
          <span className="chip" key={item}>{item}</span>
        ))}
      </div>
    </section>
  );
}

function EmptyState({ title, text, action }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}

function buildStats(config) {
  if (!config) {
    return [
      { label: "Status", value: "Waiting" },
      { label: "Pages", value: 0 },
      { label: "APIs", value: 0 },
      { label: "Tables", value: 0 }
    ];
  }
  return [
    { label: "Status", value: config.validation.status, tone: config.validation.status === "passed" ? "ok" : "bad" },
    { label: "Pages", value: config.ui.pages.length },
    { label: "APIs", value: config.api.endpoints.length },
    { label: "Tables", value: config.db.tables.length }
  ];
}

function title(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

createRoot(document.getElementById("root")).render(<App />);
