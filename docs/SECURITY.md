# Sentinel X — Security Policy & Review Summary

## 1. Security-by-Design Guarantees

Sentinel X is a defensive cloud security prototype built with safety-first boundaries:

- **Zero live cloud mutations:** All containment actions (`restrict_identity`, `revoke_session`, `review_permissions`) execute strictly in **simulation mode** pending explicit human approval.
- **Non-privileged deception:** Synthetic honey identities never hold real IAM credentials, keys, or AWS permissions (`realPermissionsGranted: false`).
- **No browser-stored credentials:** Session Bearer tokens stay strictly in JS/React memory (`src/lib/api.ts`). `localStorage` is used solely for UI preferences (`sentinelx-theme` and `sentinelx-lang`).
- **Server-side secret isolation:** Private configuration (`SENTINEL_ADMIN_API_KEY`, `GEMINI_API_KEY`, `COGNITO_USER_POOL_ID`, `AWS_BEDROCK_MODEL_ID`) is read exclusively on the backend (`server.ts`) and never exposed through `VITE_*` variables.
- **Anti-poisoning baseline recalculation:** `POST /api/v1/identities/:id/baseline/recalculate` preserves previously approved permissions unless `approveCurrentPermissions: true` is explicitly passed by an `admin`.
- **Idempotency & conflict protection:** Event ingestion deduplicates by `eventId`, duplicate decoy names return `409`, and already-decided response actions return `409`.

---

## 2. Repository Security Audit Results

A static review and dependency audit were executed directly on this repository.

### Automated Checks Executed
- **Hardcoded secret scan** (API keys, private keys, AWS access keys, plaintext passwords): **0 matches found**.
- **DOM injection / unsafe sink scan** (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, `new Function`): **0 matches found**.
- **Client storage check**: `localStorage` stores only `sentinelx-theme` and `sentinelx-lang`; auth tokens are memory-only.
- **Dependency audit** (`bun audit` against `bun.lock`): **0 vulnerabilities found across 316 checked packages**.

### Verified Safeguards Already in Place
- Strict Zod schema validation on all mutating endpoints (`server.ts`).
- Constant-time API key comparison using `node:crypto`'s `timingSafeEqual`.
- Same-origin CORS check (no wildcard `Access-Control-Allow-Origin: *`).
- Baseline HTTP security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `X-Powered-By` disabled).
- Sliding-window rate limiting (`240` req/min per IP on `/api/v1/*`).
- Request body cap (`256kb`) with safe malformed-JSON handling and non-leaking centralized error handler.
- Filesystem path confinement in `server/store.ts` ensuring local persistence stays inside `data/`.

### Documented Findings & Production Hardening Items

| Severity | Area | Finding | Status / Remediation |
| --- | --- | --- | --- |
| **Medium** | Runtime State (`.gitignore`) | `data/sentinelx-state.json` was not excluded by `.gitignore`, risking accidental commit of local session/lab telemetry | **Fixed** — added `data/sentinelx-state.json`, `.playwright-cli/`, `.verify/`, `*.pem`, and `*.key` to `.gitignore` |
| **Medium** | Production Auth Blueprint | `POST /api/v1/auth/session` is a local demo emulator (`local_demo_cognito_emulator`); production deployments must enforce Amazon Cognito JWT validation | **Planned** — guarded in production mode against unauthenticated admin self-elevation; replace with Cognito authorizer in AWS |
| **Medium** | Read Endpoint Access | Read routes (`GET /api/v1/identities`, `/events`, `/incidents`, `/findings`, `/responses`) are unauthenticated in local lab mode for easy evaluation | **Documented** — apply Cognito JWT authorization to all routes before any internet-facing deployment |
| **Low** | SAM CORS Origin (`infrastructure/template.yaml`) | `AllowOrigins` defaults to `https://localhost:3000` | **Documented** — replace with the real production frontend origin prior to `sam deploy` |
| **Low** | Rate-Limit Comment Drift (`server.ts`) | Inline comment stated `180 req/min` while `RATE_LIMIT` constant was `240` | **Fixed** — updated comment to `240 req/min` |
| **Low** | CI Lockfile Mismatch (`.github/workflows/ci.yml`) | CI workflow ran `npm ci`, while repo contains `bun.lock` rather than `package-lock.json` | **Fixed** — updated CI to use `oven-sh/setup-bun@v2` with `bun install --frozen-lockfile` |

---

## 3. Reporting a Security Vulnerability

If you discover a security issue in Sentinel X:

1. **Do not** open a public GitHub issue containing exploit details, credentials, or sensitive telemetry.
2. Contact the repository maintainers privately via GitHub **Security Advisories** (or the repository owner's listed contact email).
3. Include:
   - Affected file(s), route(s), or configuration
   - Clear reproduction steps or proof-of-concept using synthetic data only
   - Expected vs. actual behavior and estimated impact
4. Never test against third-party AWS accounts or production environments you do not own or have explicit authorization to test.
