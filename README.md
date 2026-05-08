# Open Instruction Config Generator

This project converts open-ended product instructions into strict, validated JSON configuration for a generated app.

It implements the required pipeline:

1. Intent extraction
2. System design
3. Schema generation
4. Refinement
5. Validation and targeted repair
6. Execution simulation
7. Evaluation metrics

## Run

```bash
npm test
npm run eval
npm start -- "Build a CRM with login, contacts, dashboard, role-based access, and premium plan with payments. Admins can see analytics."
npm run build
npm run web
```

The generator is deterministic and dependency-free. It writes evaluation output to `reports/evaluation-report.json`.

The web app runs at:

```text
http://localhost:3000
```

## React Web App

The frontend is a Vite React app in `web/src`.

Useful commands:

```bash
npm run dev
npm run build
npm run web
npm run app
```

- `npm run dev` starts the React dev server on `http://127.0.0.1:5173` and proxies `/api` to the Node API server on port `3000`.
- `npm run build` compiles the React app into `web/dist`.
- `npm run web` serves the compiled React app and API from `http://localhost:3000`.
- `npm run app` builds React first, then starts the web server.

## Output Contract

Every generated config includes:

- `ui`: pages, navigation, layouts, components
- `api`: endpoints, methods, auth, roles, request/response schemas
- `db`: tables, columns, relations
- `auth`: roles and permissions
- `businessLogic`: premium gating, role access, ownership rules
- `validation`: status, errors, warnings, repairs, retry count
- `runtime`: simulated execution result

The validator checks JSON serializability, required fields, type safety, role consistency, endpoint-to-table mappings, UI-to-API mappings, and business-rule references.






# "start": "node src/cli.js",