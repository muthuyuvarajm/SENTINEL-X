<div align="center">

# SENTINEL X

**Identity-Aware Autonomous Cloud Threat Detection & Investigation**

*Detect the Deviation. Reconstruct the Attack. Recommend the Response.*

[![Event](https://img.shields.io/badge/Hackathon-KAIROS%202027-0ea5e9?style=flat-square)](#contributors--acknowledgements)
[![Mode](https://img.shields.io/badge/Runtime-Local%20Synthetic%20Mode-22c55e?style=flat-square)](#project-limitations--current-implementation-status)
[![Cloud Blueprint](https://img.shields.io/badge/Architecture-AWS--First%20(SAM%20Blueprint)-f59e0b?style=flat-square)](#system-architecture)
[![Node](https://img.shields.io/badge/Node-%E2%89%A522.0.0-339933?style=flat-square)](#installation--local-development-setup)
[![TypeScript](https://img.shields.io/badge/TypeScript-5%2F7%20Strict-3178c6?style=flat-square)](#technology-stack)

[Architecture](./docs/architecture.md) • [Setup Guide](./docs/SETUP.md) • [API Reference](./docs/API.md) • [Security](./docs/SECURITY.md) • [Contributing](./CONTRIBUTING.md)

</div>

---

## 1. Project Introduction

**Sentinel X** is an identity-aware cloud security platform designed for **KAIROS 2027** (Phase 1 Hackathon, AWS Student Builder Group, Sathyabama Institute of Science and Technology). It unifies **machine identity behavioral defense** and **ShadowTrace attack investigation** into a single deterministic workflow—learning normal service-role behavior, detecting IAM permission drift and synthetic canary interactions, reconstructing correlated attack paths, calculating explainable risk scores, and enforcing human-approved containment.

> **Transparency Note:** The running application in this repository operates in **Local Synthetic Mode** (`local_synthetic`) with zero AWS credentials required. Live AWS ingestion, DynamoDB/S3 persistence, Cognito auth, and optional Bedrock explanations are documented and modeled as a **planned deployment blueprint** in [`infrastructure/template.yaml`](./infrastructure/template.yaml).

---

## 2. Problem Statement

Modern cloud workloads rely heavily on **machine identities**—IAM roles, Lambda execution roles, ECS task roles, CI runners, and service accounts. Traditional alert pipelines produce isolated log events without answering three critical incident-response questions:

1. **Behavioral context:** Is this API call normal for *this specific service role* right now, or an off-hours anomaly?
2. **Privilege & blast radius:** Did the role silently drift toward wildcard or admin-level permissions, or touch a decoy resource?
3. **Attack reconstruction:** How do scattered `AssumeRole`, `PutRolePolicy`, and `GetObject` events connect into one explainable incident story—without risking reckless automated lockout?

---

## 3. Proposed Solution

Sentinel X introduces a continuous **Identity-to-Incident Correlation Pipeline** that chains six modular TypeScript engines together:

- **Detects deviations** against versioned machine-identity baselines using upper-tail Z-score statistics with safe fallbacks.
- **Flags IAM permission drift** by normalizing and comparing observed policy mutations and role assumptions against approved baselines.
- **Monitors zero-privilege honey identities** so any decoy touch raises an immediate, high-confidence alert without risking real exposure.
- **Reconstructs attack paths** in ShadowTrace, clearly separating **observed** logged relationships from **inferred** sequence links.
- **Scores and explains risk** transparently using a weighted five-signal formula.
- **Recommends safe responses** that require explicit human approval (`Approve (Simulate)` / `Reject`) with conflict protection and full audit attribution.

---

## 4. Key Objectives

- Establish accurate, anti-poisoning behavioral baselines for non-human cloud identities.
- Detect privilege escalation and unexpected role assumptions with clear before/after diffs.
- Provide high-signal, zero-privilege deception detection via synthetic honey identities.
- Turn raw CloudTrail-style telemetry into readable, interactive attack graphs and evidence dossiers.
- Deliver deterministic, auditable risk scoring without requiring an LLM to function.
- Enforce human-in-the-loop safety for all containment actions.
- Keep detection logic cloud-portable so the same TypeScript engines can run locally today and inside AWS Lambda in production.

---

## 5. Six Core Modules

| # | Module | Source | Functionality |
| --- | --- | --- | --- |
| **1** | **Identity DNA** | `src/shared/engines/identityDna.ts` | Builds versioned baselines (API actions, normalized resource prefixes, regions, IPs, active UTC hours, burst rates) with upper-tail Z-score detection and safe fallbacks (`n < 3`, zero variance). Preserves approved permissions on recalculation unless explicitly approved. |
| **2** | **Permission Drift Detection** | `src/shared/engines/permissionDrift.ts` | Normalizes and diffs IAM policy changes (`PutRolePolicy`, `AttachRolePolicy`, `CreatePolicyVersion`, `UpdateAssumeRolePolicy`) and cross-role `AssumeRole` calls to detect wildcard (`*`, `iam:*`) and privileged escalations. |
| **3** | **Honey Identity Deception** | `src/shared/engines/detectionPipeline.ts` | Registers non-privileged synthetic canary identifiers (`realPermissionsGranted: false`). Matches interactions exactly (no substring collisions), isolates stale hits across incidents, and triggers immediate escalation alerts. |
| **4** | **ShadowTrace Investigation** | `src/shared/engines/correlationEngine.ts` | Correlates identities, API operations, IAM changes, resources, decoys, findings, and incidents into attack graphs (`observed` vs `inferred` edges), chronological timelines, and deterministic root-cause hypotheses. |
| **5** | **Explainable Risk Engine** | `src/shared/engines/riskEngine.ts` | Computes normalized `0–100` risk using `R = (0.30 × B) + (0.25 × P) + (0.20 × A) + (0.15 × D) + (0.10 × C)` covering Behavioral Anomaly (`B`), Permission Drift (`P`), Attack-Path Evidence (`A`), Decoy Trigger (`D`), and Contextual Criticality (`C`), plus configurable severity thresholds and decoy floor override. |
| **6** | **Safe Response Engine** | `server/store.ts` + `ResponsePage.tsx` | Recommends simulated containment (`restrict_identity`, `revoke_session`, `review_permissions`, `investigate_resource`) requiring explicit human approval/rejection with rationale notes, reviewer attribution, UTC timestamps, and `409` conflict protection. |

In addition, `src/shared/engines/evaluation.ts` runs the live detection pipeline against a labeled synthetic dataset to report real precision, recall, F1 score, false-positive rate, and latency metrics directly inside **Security Overview**.

---

## 6. System Architecture

Sentinel X shares the same pure TypeScript detection engines between its **implemented local lab server** and its **planned AWS serverless blueprint**. For full layer-by-layer detail, DynamoDB table schemas, and security boundaries, see [`docs/architecture.md`](./docs/architecture.md).

```mermaid
flowchart LR
    subgraph SRC["Telemetry"]
        SIM["Synthetic Generator<br/>(Implemented)"]
        CT["CloudTrail & IAM<br/>(Planned AWS)"]
    end
    subgraph PROC["Ingestion & Processing"]
        EXP["Express /api/v1/events<br/>(Implemented)"]
        AWSIN["EventBridge + Lambda<br/>(Planned AWS)"]
    end
    subgraph CORE["6 Core Engines (Implemented)"]
        E["Identity DNA → Drift → Honey<br/>→ ShadowTrace → Risk → Response"]
    end
    subgraph DATA["Storage & Auth"]
        LOC[("Local JSON Store +<br/>In-Memory Auth<br/>(Implemented)")]
        AWSD[("DynamoDB × 8, S3, KMS,<br/>Cognito, API GW, CW<br/>(Planned AWS)")]
    end
    subgraph FE["Workspace (Implemented)"]
        UI["React 19 + Vite<br/>7-Page SOC Console"]
    end

    SIM --> EXP --> E
    CT -.-> AWSIN -.-> E
    E --> LOC --> UI
    E -.-> AWSD -.-> UI
```

---

## 7. Technology Stack

| Layer | Implemented Today (Local Lab) | Planned AWS Production Blueprint |
| --- | --- | --- |
| **Frontend** | React 19, Vite 8, TypeScript, Tailwind CSS v4, `@xyflow/react` (React Flow), Recharts, Lucide Icons, `i18next`, `react-i18next` | Static hosting (S3 + CloudFront or AWS Amplify) |
| **Backend & API** | Node.js (`>= 22`), Express 4 (`server.ts`), Zod v4 validation, OpenAPI 3.1 JSON | Amazon API Gateway (HTTP API) + AWS Lambda |
| **Telemetry & Events** | Synthetic attack simulator (`server/simulation.ts`) + `POST /api/v1/events` | AWS CloudTrail, IAM events, Amazon EventBridge |
| **Authentication** | Ephemeral in-memory Bearer sessions (`admin` / `analyst`), optional `SENTINEL_ADMIN_API_KEY` | Amazon Cognito User Pool + JWT Authorizer |
| **Storage & Evidence** | Local JSON store (`data/sentinelx-state.json`) + SHA-256 evidence digests | 8 KMS-encrypted DynamoDB tables + private versioned S3 bucket |
| **Encryption & Ops** | HTTP security headers, same-origin CORS, sliding-window rate limiter, structured errors | AWS KMS (rotation enabled), Amazon CloudWatch Logs, AWS X-Ray |
| **AI Explanations** | Deterministic template hypotheses | Optional Amazon Bedrock (`BEDROCK_ENABLED=false` by default) |
| **Deployment / CI** | GitHub Actions workflow (`.github/workflows/ci.yml`) | AWS SAM (`infrastructure/template.yaml`) |

---

## 8. Screenshots & Demo

> **Data Notice:** All screenshots below were captured directly from the running **Sentinel X** application at `1440×900` in **Local Synthetic Mode** after running the built-in 5-step attack scenario (*Payment Role Escalation & Decoy Access*). They demonstrate **simulated telemetry**, not live AWS account data.

### Security Overview (Dashboard)
Unified KPI strip, scenario simulator (`Step Event` / `Run Scenario`), identity risk distribution, event volume chart, sortable correlated incidents, live benchmarks, and CSV export.

![Sentinel X Security Overview](./docs/screenshots/dashboard.png)

### Identity Intelligence
Sortable machine-identity inventory, baseline versioning, hourly UTC activity patterns, one-click **Copy ARN**, IAM permission drift diffs, and direct incident shortcuts.

![Sentinel X Identity Intelligence](./docs/screenshots/identity-intelligence.png)

### ShadowTrace Incident Investigation
Radial explainable risk gauge, interactive factor highlights (`B`, `P`, `A`, `D`, `C`), root-cause hypothesis, expandable chronological event timeline, and **Export JSON** dossier download.

![Sentinel X Incident Investigation](./docs/screenshots/shadowtrace-investigation.png)

### ShadowTrace Attack Graph Explorer
Interactive React Flow topology distinguishing **observed** vs **inferred** edges, node search with clickable match chips, and Node & Evidence Inspector with `SHA-256` and `JSON` copy.

![Sentinel X Attack Graph Explorer](./docs/screenshots/attack-graph.png)

### Deception Center
Zero-privilege synthetic honey identity inventory with one-click ARN copy, canary creation form, and high-priority decoy interaction log linked straight to actor Identity DNA profiles.

![Sentinel X Deception Center](./docs/screenshots/deception-center.png)

### Response Center
Human-in-the-loop approval queue with severity filtering (`All` / `Critical` / `High`), quick rationale chips, simulated `Approve (Simulate)` / `Reject` actions, and audit history CSV export.

![Sentinel X Response Center](./docs/screenshots/response-center.png)

---

## 9. Installation & Local Development Setup

Full setup instructions, walkthrough, and troubleshooting are available in [`docs/SETUP.md`](./docs/SETUP.md).

### Prerequisites
- **Node.js** `>= 22.0.0` (verified on `v22.24.0`)
- **npm** `>= 10` or **Bun** `>= 1.4`

### Quick Start (No AWS Credentials Required)

```bash
# 1. Clone the repository
git clone <your-repository-url> sentinel-x
cd sentinel-x

# 2. Install dependencies
npm install

# 3. Start the full-stack dev server (Express API + Vite frontend)
npm run dev
```

Open **`http://localhost:3000`** in your browser. Click **Run Scenario** to populate a complete synthetic attack chain immediately.

### How to Use the App
You can also click **Guide** in the top bar (or press `Ctrl+K` → **Open How to Use guide**) inside the live app anytime.

1. **Simulate an attack:** Click **Start Simulation** (or choose a scenario on **Security Overview** and click **Run Scenario** / **Step Event**) to replay a multi-step cloud attack chain.
2. **Filter by risk severity:** Use the multi-select **Severity** filter bar (`Critical`, `High`, `Moderate`, `Low`) on **Security Overview** or **Incident Investigation** to filter incidents, monitored identities, and events together.
3. **Inspect Identity DNA & drift:** Click any identity name to view its learned hourly UTC baseline, compare IAM permissions (`=` / `+`), copy the role ARN, or jump to linked incidents.
4. **Trace the attack graph:** Open **Attack Graph Explorer**, toggle **Observed** vs. **Inferred** edges, search with **Locate node**, and copy simulated S3 evidence `SHA-256` hashes or JSON.
5. **Investigate & export:** In **Incident Investigation**, click risk factors (`B`, `P`, `A`, `D`, `C`) to highlight score contributions, expand timeline rows for full event metadata, and click **Export JSON** (or **Export CSV** on Overview/Responses).
6. **Review decoys & approve responses:** Inspect canary hits in **Deception Center**, then visit **Response Center** to filter pending approvals by severity, add a quick rationale chip, and simulate **Approve (Simulate)** or **Reject**.

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server (`tsx server.ts`) on port `3000` |
| `npm run lint` | Type-check the entire project (`tsc --noEmit`) |
| `npm run build` | Build the production React frontend into `dist/` |
| `npm run start` | Run the server (`node server.ts`, Node 22+) |
| `npm test` | Run engine unit, API integration, and i18n locale parity tests (20 tests) |

### Workspace Shortcuts
- **`Ctrl+K`**: Open the Command Palette to jump between pages, identities, or incidents—or trigger simulation, open the **How to Use** guide, toggle theme (`Dark Obsidian` / `Light Slate`), and reset the lab.
- **URL Hash Routing**: Deep links (`#overview`, `#identities/<id>`, `#graph/<id>`, `#investigation/<id>`, `#deception`, `#responses`, `#settings`) support refresh and browser Back/Forward.

### Multilingual Support (i18n) & Adding a New Language
Sentinel X includes a searchable **Globe language selector** in the top navigation bar and mobile menu supporting **10 languages** powered by `i18next` and `react-i18next`:

| Language | Native Name | Code |
| --- | --- | --- |
| English | English | `en` |
| Tamil | தமிழ் | `ta` |
| Hindi | हिन्दी | `hi` |
| Malayalam | മലയാളം | `ml` |
| Telugu | తెలుగు | `te` |
| Kannada | ಕನ್ನಡ | `kn` |
| French | Français | `fr` |
| Spanish | Español | `es` |
| German | Deutsch | `de` |
| Japanese | 日本語 | `ja` |

- Selected language is stored only in `localStorage` under `sentinelx-lang` (no tokens or secrets), defaults to `en`, validates unsupported codes safely, and updates `<html lang="...">`.
- Raw AWS ARNs, API operation names, incident IDs, UTC timestamps, SHA-256 hashes, and JSON evidence remain untranslated for forensic accuracy.
- Unicode script rendering uses Google Fonts `Noto Sans` fallbacks for Tamil, Devanagari, Malayalam, Telugu, Kannada, and Japanese.

**To add a new language:**
1. Create `src/i18n/locales/<code>/translation.json` matching every key and `{{variable}}` placeholder in `src/i18n/locales/en/translation.json`.
2. Add the language metadata (`code`, `name`, `nativeName`, `intlLocale`, `shortCode`) to `SUPPORTED_LANGUAGES` in `src/i18n/languages.ts`.
3. Import and register the JSON resource in `src/i18n/index.ts` (and add a webfont fallback in `index.html` / `src/index.css` if needed).
4. Add `<code>` to `EXPECTED_CODES` in `src/i18n/i18n.test.ts` and run `npm test` to verify 100% key parity and interpolation safety.

---

## 10. Environment Variable Configuration

Copy `.env.example` to `.env` only if you want to override defaults. **All variables are server-side only**—never expose secrets with a `VITE_` prefix or commit `.env`.

```env
PORT=3000
APP_URL=
SENTINEL_ADMIN_API_KEY=
GEMINI_API_KEY=

# Planned AWS production deployment (optional; unused in local synthetic mode)
AWS_REGION=ap-south-1
AWS_BEDROCK_MODEL_ID=amazon.nova-lite-v1:0
COGNITO_USER_POOL_ID=
COGNITO_CLIENT_ID=
API_BASE_URL=
```

See [`docs/SETUP.md`](./docs/SETUP.md#3-local-environment-configuration) for required vs. optional status and descriptions of every variable.

---

## 11. API Documentation

Sentinel X serves a versioned REST API under `/api/v1/*` with a live OpenAPI 3.1 schema at `GET /api/v1/openapi.json`.

- **Health & Auth:** `GET /health`, `POST /auth/session`, `GET /auth/me`, `GET /openapi.json`
- **Telemetry & Evidence:** `POST /events`, `GET /events`, `GET /evidence/:eventId`
- **Identities:** `GET /identities`, `GET /identities/:id`, `GET /identities/:id/baseline`, `POST /identities/:id/baseline/recalculate` *(admin)*
- **Findings & Graphs:** `GET /findings`, `GET /incidents`, `GET /incidents/:id`, `GET /incidents/:id/graph`
- **Deception:** `GET /honey-identities`, `POST /honey-identities`, `GET /honey-identities/events`
- **Responses & Analytics:** `GET /responses`, `POST /responses/:id/approve`, `POST /responses/:id/reject`, `GET /metrics`, `GET /evaluation`
- **Settings & Simulation:** `GET /settings`, `PUT /settings` *(admin)*, `GET /simulation/scenarios`, `POST /simulation/start`, `POST /simulation/reset` *(admin)*

Full endpoint contracts, authentication headers, RBAC rules, rate limits, and `curl` examples are documented in [`docs/API.md`](./docs/API.md).

---

## 12. Security Considerations

- **Simulation-only containment:** No real AWS IAM policies or roles are modified.
- **Zero-privilege decoys:** Honey identities hold no real credentials or permissions.
- **Memory-only session tokens:** Bearer tokens stay in JS/React memory (never `localStorage`).
- **Input & file safety:** Zod schema validation, constant-time API key comparison (`timingSafeEqual`), same-origin CORS, baseline HTTP security headers, `240` req/min rate limiting, and `data/` path confinement.
- **Dependency audit:** `bun audit` checked **316 packages** with **0 vulnerabilities found**.

See [`docs/SECURITY.md`](./docs/SECURITY.md) for the complete review findings, hardening checklist, and responsible disclosure instructions.

---

## 13. Testing Instructions

Run pure engine unit tests, API/RBAC integration regression tests, and i18n locale parity tests:

```bash
npx --yes tsx --test src/shared/engines/engines.test.ts server/api.test.ts src/i18n/i18n.test.ts
```

Or run the full test suite via npm script:

```bash
npm test
```

The test suite runs engine unit tests, API/RBAC integration regression tests, and i18n locale parity tests (`src/i18n/i18n.test.ts`), covering Z-score fallbacks, normal vs. anomalous behavior, wildcard IAM drift, risk weighting and decoy floor override, S3 ARN normalization, honey-identity collision safety, baseline anti-poisoning, RBAC enforcement, malformed JSON handling, duplicate `409` conflicts, live benchmark metrics, and 100% key/placeholder parity across all 10 languages.

---

## 14. Deployment Roadmap

1. **Phase 1 — Local Synthetic Prototype (Current):** Full 6-engine detection pipeline, Express REST API, React 19 SOC console, automated tests, and AWS SAM blueprint.
2. **Phase 2 — AWS Serverless Backend:** Implement `dist/lambda/eventProcessor.handler` wrapping `src/shared/engines/`, connect DynamoDB & private KMS-encrypted S3 evidence storage, and deploy `infrastructure/template.yaml` via AWS SAM.
3. **Phase 3 — Live Telemetry & Auth:** Wire real AWS CloudTrail/IAM EventBridge rules, enable Amazon Cognito JWT authentication across all routes, and update CORS origins to the production domain.
4. **Phase 4 — Enterprise Operations:** Add CloudWatch alarms, optional Amazon Bedrock narrative summaries, multi-account AWS Organizations support, and optional ticket/SOAR integrations.

---

## 15. Project Limitations & Current Implementation Status

- **Synthetic telemetry only:** Current ingestion uses built-in scenarios and manual `/api/v1/events` calls; live AWS CloudTrail/EventBridge streaming is not yet connected.
- **Local JSON persistence:** State is persisted to `./data/sentinelx-state.json` rather than DynamoDB.
- **Emulated auth & read access:** Local session tokens emulate Cognito for easy hackathon evaluation, and `GET` routes remain readable without auth in local lab mode.
- **Unimplemented Lambda handler:** `infrastructure/template.yaml` references `dist/lambda/eventProcessor.handler`, which is planned but not yet built.
- **Optional AI keys unused:** `GEMINI_API_KEY` and `AWS_BEDROCK_MODEL_ID` are reserved for future optional explanation layers; current root-cause hypotheses are 100% deterministic.

---

## 16. Future Enhancements

- Live AWS EventBridge + Lambda processor adapter reusing `src/shared/engines/`
- Amazon Cognito login UI and JWT verification on all read and write endpoints
- Multi-account AWS Organizations aggregation & cross-account role graph tracking
- Optional Amazon Bedrock executive incident summaries grounded in verified evidence IDs
- Automated CI lockfile sync (`package-lock.json` or `bun install --frozen-lockfile`)
- Scheduled S3 evidence integrity verification and SIEM export connectors

---

## 17. Repository Structure

```text
sentinel-x/
├── README.md                       # Project overview, screenshots, and quick start
├── CONTRIBUTING.md                 # Contribution guidelines & PR workflow
├── .env.example                    # Safe server-side environment variable template
├── .gitignore                      # Excludes secrets, node_modules, dist, runtime state
├── package.json                    # Scripts & dependencies (package: sentinel-x)
├── server.ts                       # Express /api/v1/* backend + Vite dev middleware
├── server/                         # Seed data, scenarios, JSON store, API tests
├── src/
│   ├── App.tsx                     # App shell, URL hash routing, dialogs, toasts
│   ├── index.css                   # Tailwind v4 + Dark Obsidian / Light Slate tokens
│   ├── components/                 # Layout, LanguageSelector, CommandPalette, AttackGraphCanvas, 7 pages
│   ├── i18n/                       # i18next config, language registry, 10 locale packs, parity tests
│   ├── lib/                        # API client, CSV/JSON export, formatting helpers
│   └── shared/engines/             # Pure detection, drift, honey, graph, risk, eval engines
├── docs/
│   ├── architecture.md             # Mermaid system diagram & DynamoDB blueprint
│   ├── SETUP.md                    # Complete installation & troubleshooting guide
│   ├── API.md                      # REST API endpoint contracts & curl examples
│   ├── SECURITY.md                 # Security guarantees, audit findings & disclosure
│   └── screenshots/                # 6 verified local-lab screenshots (1440×900)
├── infrastructure/
│   └── template.yaml               # AWS SAM production deployment blueprint
└── .github/
    ├── workflows/ci.yml            # GitHub Actions CI verification workflow
    ├── ISSUE_TEMPLATE/             # Bug report & feature request templates
    └── PULL_REQUEST_TEMPLATE.md    # Standard PR & security checklist
```

---

## 18. Contributors & Acknowledgements

- Developed for **KAIROS 2027** — National 48-Hour AWS Cloud Hackathon, organized by the **AWS Student Builder Group, Sathyabama Institute of Science and Technology**.
- Project team: *Add team member names, roles, and GitHub handles here prior to final submission.*

---

## 19. License Information

**Current Status:** No `LICENSE` file is currently present in this repository. All rights remain reserved by the project owner(s) until a license is explicitly chosen and committed.

**Recommended Option:** If the project owner(s) hold full rights to the code and intend to release Sentinel X as open source, the **MIT License** is recommended for permissive hackathon review and reuse. Alternative options include **Apache-2.0** (adds explicit patent grant terms) or keeping the repository **All Rights Reserved / Proprietary** for closed evaluation.

*(No `LICENSE` file was added automatically so licensing remains explicitly under the project owner's control.)*
