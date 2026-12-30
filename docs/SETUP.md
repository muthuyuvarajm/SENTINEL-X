# Sentinel X — Setup & Development Guide

This guide walks through running **Sentinel X** locally (no AWS account required), running automated tests, configuring environment variables, and preparing the AWS production deployment blueprint.

---

## 1. Prerequisites

| Tool | Recommended Version | Notes |
| --- | --- | --- |
| **Node.js** | `>= 22.0.0` (verified on `v22.24.0`) | Required for running `server.ts` and tests |
| **npm** or **Bun** | npm `>= 10` or Bun `>= 1.4` (verified on Bun `1.4.5`) | Repository ships with `bun.lock`; see note below on `npm ci` |
| **Git** | Latest | For cloning and contributing |
| **AWS CLI & SAM CLI** | Optional | Only needed when deploying the planned AWS blueprint (`infrastructure/template.yaml`) |

> **Lockfile note:** The repository includes `bun.lock` and does not currently commit `package-lock.json`. Use `npm install` (or `bun install`) locally rather than `npm ci`.

---

## 2. Clone & Install Dependencies

```bash
git clone <your-repository-url> sentinel-x
cd sentinel-x
npm install
```

Or with Bun:

```bash
bun install
```

---

## 3. Local Environment Configuration

Sentinel X runs out of the box in **Local Synthetic Mode** without a `.env` file or AWS credentials. To override defaults, copy the example template:

```bash
cp .env.example .env
```

All variables in `.env.example` are **server-side only**. Never prefix private keys with `VITE_` or commit `.env` files to Git.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | HTTP port bound by Express (`server.ts`) |
| `APP_URL` | No | — | Hosted URL (injected automatically in cloud runtimes) |
| `SENTINEL_ADMIN_API_KEY` | No | — | Optional server-side Bearer key for external synthetic event ingestion and admin session elevation in production mode |
| `GEMINI_API_KEY` | No | — | Reserved optional server-side key for future AI narratives; not invoked in current deterministic mode |
| `AWS_REGION` | No (planned) | `ap-south-1` | Target AWS region for future SAM deployment |
| `AWS_BEDROCK_MODEL_ID` | No (planned) | `amazon.nova-lite-v1:0` | Optional Amazon Bedrock model ID for planned production explanations |
| `COGNITO_USER_POOL_ID` | No (planned) | — | Amazon Cognito User Pool ID for planned production JWT auth |
| `COGNITO_CLIENT_ID` | No (planned) | — | Amazon Cognito app client ID for planned production frontend login |
| `API_BASE_URL` | No (planned) | — | Deployed API Gateway base URL for planned production hosting |

---

## 4. Start the Development Server

```bash
npm run dev
```

This runs `tsx server.ts`, starting the Express `/api/v1/*` backend with Vite dev middleware on:

- **Application URL:** `http://localhost:3000`
- **API Health Check:** `http://localhost:3000/api/v1/health`
- **OpenAPI Spec:** `http://localhost:3000/api/v1/openapi.json`

On first run, Sentinel X creates `./data/sentinelx-state.json` (gitignored) containing seeded synthetic identities, baseline telemetry, and non-privileged honey decoys.

---

## 5. Build, Lint & Run Production Preview

| Command | Action |
| --- | --- |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run build` | Compiles the React frontend into `dist/` via Vite |
| `npm run start` | Runs `node server.ts` (requires Node 22+ TypeScript execution support or transpilation) |
| `npm run clean` | Removes `dist/` and `server.js` |

To verify a production build locally:

```bash
npm run lint
npm run build
```

---

## 6. Run Automated Tests

Run all detection engine unit tests, API integration/regression tests, and i18n locale parity tests:

```bash
npm test
```

All three suites run completely offline using ephemeral in-memory state—your local `./data/sentinelx-state.json` is never modified by tests.

---

## 7. Quick Walkthrough After Launch

1. Open `http://localhost:3000`.
2. Click **Run Scenario** (or **Step Event**) on **Security Overview** to execute a 5-step synthetic privilege escalation and decoy interaction attack.
3. Click any identity name (e.g., `payment-service-role`) to open **Identity Intelligence** and inspect Z-score baseline deviations and IAM permission diffs.
4. Click **Investigate linked incident** to view the **Incident Investigation** dossier, radial explainable risk gauge, factor highlights (`B`, `P`, `A`, `D`, `C`), and expandable event timeline.
5. Open **Attack Graph Explorer** to trace **observed** vs **inferred** edges, use **Locate node**, and copy simulated S3 evidence `SHA-256` hashes or JSON.
6. Visit **Response Center** to filter pending human approvals by severity, apply quick rationale chips, and simulate **Approve (Simulate)** or **Reject**.
7. Press **`Ctrl+K`** anywhere to open the command palette for quick navigation, theme switching (`Dark Obsidian` / `Light Slate`), simulation triggers, or lab reset.
8. Use the **Globe** selector in the top bar (or mobile menu) to switch the interface across 10 languages (`en`, `ta`, `hi`, `ml`, `te`, `kn`, `fr`, `es`, `de`, `ja`); the preference persists locally under `sentinelx-lang`.

---

## 8. AWS Production Blueprint (Planned — Not Yet Deployed)

An AWS SAM template is included at [`infrastructure/template.yaml`](../infrastructure/template.yaml) covering:

- KMS key with automatic rotation
- Versioned, private, KMS-encrypted S3 evidence bucket
- Cognito User Pool & web client with optional MFA
- HTTP API Gateway with Cognito JWT Authorizer
- 8 KMS-encrypted DynamoDB tables (`PAY_PER_REQUEST`, GSIs, event TTL)
- EventBridge rule targeting an event-processing Lambda function

> **Important status note:** `infrastructure/template.yaml` references `Handler: dist/lambda/eventProcessor.handler`, which has **not** yet been implemented or bundled in this repository. Before running `sam deploy`, you will need to:
> 1. Implement the Lambda adapter wrapping `src/shared/engines/detectionPipeline.ts` and DynamoDB/S3 repositories.
> 2. Update `AllowOrigins` in `infrastructure/template.yaml` from `https://localhost:3000` to your real production frontend domain.
> 3. Configure AWS credentials (`aws configure`) and run `sam build && sam deploy --guided`.

---

## 9. Common Issues & Troubleshooting

| Issue | Likely Cause | Fix |
| --- | --- | --- |
| `npm ci` fails with missing lockfile | Repo uses `bun.lock` instead of `package-lock.json` | Run `npm install` or `bun install` |
| Port `3000` already in use | Another process is bound to port `3000` | Stop the other process or start with `PORT=3001 npm run dev` |
| Resetting lab telemetry | Old synthetic scenarios stored locally | Use the **Reset** button in the top bar (opens confirmation dialog) or delete `data/sentinelx-state.json` and restart |
| `401 Unauthorized` on custom `curl` calls | Mutating routes require a Bearer token | First call `POST /api/v1/auth/session` to get an ephemeral token, or pass `SENTINEL_ADMIN_API_KEY` |
| `node server.ts` syntax error on older Node | Node < 22 cannot execute `.ts` directly | Upgrade to Node 22+ or run via `npx tsx server.ts` |
| Blank/stale UI after edits | Browser cached previous build or HMR disabled | Hard-refresh (`Ctrl+Shift+R`) and restart `npm run dev` |
