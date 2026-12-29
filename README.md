# Sentinel X

**Identity-Aware Autonomous Cloud Threat Detection & Investigation**

> **Detect the Deviation. Reconstruct the Attack. Recommend the Response.**  
> Developed for **KAIROS 2027** — AWS Student Builder Group, Sathyabama Institute of Science and Technology.

Sentinel X unifies **machine identity behavioral defense** and **ShadowTrace attack investigation** into a single end-to-end workflow. It learns normal service-role baselines, detects permission drift and synthetic canary interactions, correlates multi-step telemetry into interactive attack graphs, calculates explainable risk scores, and enforces human-approved containment—running locally in synthetic lab mode with zero AWS credentials required.

---

## Core Detection & Investigation Engines

| Engine | Module | Capability |
| --- | --- | --- |
| **Identity DNA** | `src/shared/engines/identityDna.ts` | Versioned behavioral baselines for machine identities with upper-tail Z-score anomaly detection and safe fallbacks for insufficient samples or zero variance. Baseline recalculation preserves approved permissions unless explicitly approved to prevent poisoning. |
| **Permission Drift** | `src/shared/engines/permissionDrift.ts` | Normalizes and compares IAM permissions to flag wildcard escalations, policy mutations, newly added privileges, and unusual role assumptions with before/after diff context. |
| **Honey Identity Deception** | `src/shared/engines/detectionPipeline.ts` | Manages strictly non-privileged synthetic canary identifiers (`realPermissionsGranted: false`). Matches decoy hits without substring collisions, isolates stale hits across incidents, and raises high-priority alerts. |
| **ShadowTrace Attack Graph** | `src/shared/engines/correlationEngine.ts` | Correlates identities, API calls, IAM changes, resources, findings, and incidents into chronological attack graphs, clearly separating **observed** logged relationships from **inferred** sequence links. |
| **Explainable Risk Scoring** | `src/shared/engines/riskEngine.ts` | Weighted deterministic formula: `R = (0.30 × B) + (0.25 × P) + (0.20 × A) + (0.15 × D) + (0.10 × C)` covering Behavioral Anomaly (`B`), Permission Drift (`P`), Attack-Path Evidence (`A`), Decoy Trigger (`D`), and Contextual Criticality (`C`), with configurable severity thresholds and decoy escalation floor. |
| **Evaluation Benchmarks** | `src/shared/engines/evaluation.ts` | Runs the live detection pipeline against a labeled synthetic dataset to report real precision, recall, F1 score, false-positive rate, and latency metrics. |

---

## SOC Platform Features & UX

Sentinel X ships with a responsive **7-page security operations workspace** styled with a paired **Dark Obsidian / Light Slate** dual-theme system:

1. **Security Overview** — Unified KPI strip, identity risk distribution & event volume charts, live detection benchmarks, sortable risk table for correlated incidents, clickable identity links, simulation controls (`Step Event` / `Run Scenario`), and **Export CSV** for recent security events.
2. **Identity Intelligence** — Sortable role inventory (`Highest risk` / `A–Z`), baseline versioning, one-click **Copy ARN**, IAM permission diff (`=` / `+`), and shortcut links directly into correlated incidents.
3. **Attack Graph Explorer** — Interactive React Flow canvas with edge filters (`All Edges` / `Observed` / `Inferred`), **Locate node** search with clickable match chips, and a Node & Evidence Inspector with one-click **SHA-256** and **JSON** copy.
4. **Incident Investigation** — Radial explainable risk gauge, interactive factor contribution filter/highlight (`B`, `P`, `A`, `D`, `C`), root-cause hypothesis, expandable chronological event timeline (full Event ID, resources, user agent, UTC timestamp), clickable primary identity, and **Export JSON** dossier download.
5. **Deception Center** — Synthetic decoy inventory with **Copy ARN**, decoy creation flow, and high-priority interaction log linking straight to actor Identity DNA profiles.
6. **Response Center** — Human-in-the-loop approval workflow (`Approve (Simulate)` / `Reject`) with severity filters (`All` / `Critical` / `High`), quick rationale chips, reviewer attribution, conflict protection (`409`), and **Export CSV** for audit history.
7. **System Settings** — Theme appearance switcher, configurable severity thresholds with inline validation, live OpenAPI spec preview/copy, and reset controls.

### Workspace Productivity
- **`Ctrl+K` Command Palette** — Quick jump across pages, identities, and incidents plus **Quick Actions** (run/step simulation, switch theme, reset lab database).
- **URL Hash Routing** — Deep links (`#overview`, `#identities/<id>`, `#graph/<id>`, `#investigation/<id>`, `#deception`, `#responses`, `#settings`) preserve exact state across refreshes and browser Back/Forward.
- **Safe Destructive Actions** — Lab database reset is gated behind an accessible confirmation dialog (`Esc` or backdrop click to cancel).

---

## Tech Stack

- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS v4, React Flow (`@xyflow/react`), Recharts, Lucide Icons
- **Backend:** Node.js, Express 4 (`server.ts`), Zod v4 validation, persistent local JSON store (`data/sentinelx-state.json`)
- **Testing:** Node built-in test runner (`tsx --test`) covering detection engines and API/RBAC regressions
- **Production Blueprint:** AWS SAM (`infrastructure/template.yaml`) + CI workflow (`.github/workflows/ci.yml`)

---

## Project Structure

```text
sentinel-x/
├── server.ts                       # Express API server (/api/v1/*) + Vite dev middleware
├── server/
│   ├── seed.ts                     # Initial synthetic identities, decoys, and baseline telemetry
│   ├── simulation.ts               # Multi-step synthetic attack scenarios
│   ├── store.ts                    # Persistent JSON state, idempotency, evidence hashing
│   └── api.test.ts                 # End-to-end API, auth, RBAC, and regression tests
├── src/
│   ├── App.tsx                     # Root app shell, URL hash routing, toast & dialog state
│   ├── index.css                   # Tailwind v4 + Dark Obsidian / Light Slate theme tokens
│   ├── components/
│   │   ├── Layout.tsx              # Grouped sidebar, top bar, mobile drawer, reset dialog
│   │   ├── CommandPalette.tsx      # Ctrl+K search & quick actions
│   │   ├── AttackGraphCanvas.tsx   # React Flow attack-path renderer
│   │   └── pages/                  # 7 SOC views (Overview, Identity, Graph, Investigation, Deception, Response, Settings)
│   ├── lib/
│   │   ├── download.ts             # Client-side CSV/JSON download & clipboard helpers
│   │   └── format.ts               # Formatting helpers
│   └── shared/engines/             # Pure detection, drift, correlation, risk, & benchmark engines + tests
├── docs/ARCHITECTURE.md            # AWS architecture & threat model documentation
├── infrastructure/template.yaml    # AWS SAM deployment blueprint
└── .env.example                    # Optional runtime & AWS configuration keys
```

---

## Getting Started (Local Lab Mode)

No AWS account or cloud credentials are required to run Sentinel X locally.

### 1. Install dependencies
```bash
npm install
```

### 2. Run the development server
```bash
npm run dev
```
The full-stack app (React UI + Express API) runs on **http://localhost:3000**.

### 3. Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Express + Vite development server via `tsx server.ts` |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm run start` | Runs the production server (`node server.ts`) |
| `npm run lint` | Type-checks the codebase (`tsc --noEmit`) |
| `npm test` | Runs engine unit tests (`src/shared/engines/engines.test.ts`) |

### 4. Run the full test suite (engines + API)
```bash
npx --yes tsx --test src/shared/engines/engines.test.ts server/api.test.ts
```

---

## Environment Variables

Copy `.env.example` to `.env` if you want to customize optional settings:

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | No | Optional server-side key for enhanced narrative explanations. Leave blank for deterministic explanations. |
| `APP_URL` | No | Hosted application URL (injected automatically in cloud runtime). |
| `SENTINEL_ADMIN_API_KEY` | No | Optional server-side Bearer key for external synthetic event ingestion. |
| `AWS_REGION` | No | Target AWS region for production deployment (default: `ap-south-1`). |
| `COGNITO_USER_POOL_ID` | No | Cognito User Pool ID for AWS production authentication. |
| `AWS_BEDROCK_MODEL_ID` | No | Optional Amazon Bedrock model ID for AWS production deployments. |

---

## REST API Reference (`/api/v1`)

A live OpenAPI specification is served at `GET /api/v1/openapi.json`.

### Public / Read Endpoints
- `GET /api/v1/health` — Service health & runtime mode
- `GET /api/v1/events` — Paginated security telemetry events
- `GET /api/v1/evidence/:eventId` — Simulated S3 evidence metadata & SHA-256 hash
- `GET /api/v1/identities` — Machine identity inventory & risk profiles
- `GET /api/v1/identities/:id` — Identity details, findings, and correlated incidents
- `GET /api/v1/identities/:id/baseline` — Current & historical Identity DNA baselines
- `GET /api/v1/findings` — Behavioral anomaly, drift, and decoy findings
- `GET /api/v1/incidents` — Correlated incident list
- `GET /api/v1/incidents/:id` — Full incident dossier
- `GET /api/v1/incidents/:id/graph` — ShadowTrace attack graph nodes & edges
- `GET /api/v1/honey-identities` — Synthetic decoy inventory
- `GET /api/v1/honey-identities/events` — Decoy interaction event history
- `GET /api/v1/responses` — Pending and historical response actions
- `GET /api/v1/metrics` — Aggregated dashboard KPI metrics
- `GET /api/v1/evaluation` — Live benchmark evaluation metrics
- `GET /api/v1/settings` — Active detection thresholds & settings
- `GET /api/v1/simulation/scenarios` — Available synthetic attack scenarios

### Authenticated Endpoints (Bearer Session / RBAC)
- `POST /api/v1/auth/session` — Issue local lab session token
- `GET /api/v1/auth/me` — Verify active session identity & role
- `POST /api/v1/events` — Ingest telemetry event (idempotent, Zod-validated)
- `POST /api/v1/honey-identities` — Register a new synthetic canary identity
- `POST /api/v1/responses/:id/approve` — Approve simulated containment action
- `POST /api/v1/responses/:id/reject` — Reject containment action with audit note
- `POST /api/v1/simulation/start` — Run or step a synthetic attack scenario
- `POST /api/v1/identities/:id/baseline/recalculate` *(admin)* — Recalculate identity baseline
- `PUT /api/v1/settings` *(admin)* — Update severity & detection thresholds
- `POST /api/v1/simulation/reset` *(admin)* — Reset lab database to seeded state

---

## Safety & Security Design

- **Zero live AWS mutations:** All containment actions execute strictly in simulation mode pending human review.
- **No privileged decoys:** Synthetic honey identities never hold real IAM credentials or permissions.
- **Server-side secret handling:** API keys remain strictly server-side (`process.env`), and local auth enforces Bearer sessions with role checks (`admin` vs analyst).
- **Tamper-evident simulation logs:** Every ingested event stores a SHA-256 evidence digest and supports idempotent deduplication.

---

## AWS Production Deployment Blueprint

Sentinel X includes a production architecture mapping in:
- **`infrastructure/template.yaml`** — AWS SAM template covering EventBridge, Lambda, API Gateway, Cognito, KMS, S3 evidence storage, and 8 DynamoDB tables.
- **`docs/ARCHITECTURE.md`** — Full architecture diagram, data flow, and threat model.
