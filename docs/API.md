# Sentinel X — REST API Documentation (`/api/v1`)

Sentinel X exposes a versioned REST API served by Express (`server.ts`) on `http://localhost:3000/api/v1/*` in local synthetic mode. A live OpenAPI 3.1 schema is served at:

```http
GET /api/v1/openapi.json
```

---

## Authentication & Authorization

| Mechanism | Description |
| --- | --- |
| **Session Token** | `POST /api/v1/auth/session` issues an ephemeral random Bearer token (`base64url`, 12-hour TTL, max 1,000 sessions in memory). The frontend stores tokens **strictly in JS/React memory**, never in `localStorage` or `sessionStorage`. |
| **Service API Key (Optional)** | If `SENTINEL_ADMIN_API_KEY` is configured on the server, callers may pass it as `Authorization: Bearer <key>` (verified via constant-time `timingSafeEqual`). |
| **Production Self-Elevation Guard** | When `NODE_ENV=production`, `POST /api/v1/auth/session` refuses unauthenticated `admin` elevation unless `x-admin-api-key` matches `SENTINEL_ADMIN_API_KEY` (otherwise downgrades to `analyst`). |
| **RBAC Roles** | `analyst` (read, ingest events, create decoys, approve/reject responses, run simulations) and `admin` (adds baseline recalculation, settings updates, and lab reset). |

### Obtaining a Local Session Token

```bash
curl -s -X POST http://localhost:3000/api/v1/auth/session \
  -H "Content-Type: application/json" \
  -d '{"role":"analyst"}'
```

Response (`201 Created`):

```json
{
  "token": "<ephemeral-bearer-token>",
  "user": {
    "name": "Priya Nair",
    "email": "tier2-analyst@sentinelx.local",
    "role": "analyst"
  },
  "authMode": "local_demo_cognito_emulator",
  "requestId": "req-..."
}
```

---

## Rate Limiting & Standard Headers

- **Rate Limit:** Sliding window of `240` requests/minute per IP across `/api/v1/*` (returns `429 rate_limit_exceeded` when exceeded).
- **JSON Body Limit:** `256kb` (malformed JSON returns `400 invalid_json`).
- **Response Headers:** `X-Request-Id`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`.
- **CORS:** Same-origin only (no wildcard `Access-Control-Allow-Origin: *`).

---

## Endpoint Reference

### Health, Auth & Schema

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Service status, `mode: "local_synthetic"`, storage counts |
| `POST` | `/api/v1/auth/session` | Public | Issue ephemeral local `analyst` or `admin` Bearer token |
| `GET` | `/api/v1/auth/me` | Bearer | Inspect active authenticated principal |
| `GET` | `/api/v1/openapi.json` | Public | OpenAPI 3.1 specification |

### Telemetry & Evidence

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/events` | Bearer | Ingest CloudTrail-style security event (Zod-validated, idempotent by `eventId`) |
| `GET` | `/api/v1/events` | Public | List paginated security events |
| `GET` | `/api/v1/evidence/:eventId` | Public | Retrieve simulated S3 evidence metadata & SHA-256 digest |

#### Example: Ingest Synthetic Event

```bash
curl -X POST http://localhost:3000/api/v1/events \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "eventId": "evt-demo-001",
    "identityId": "id-payment-service",
    "eventSource": "sts.amazonaws.com",
    "eventName": "AssumeRole",
    "awsRegion": "us-east-1",
    "sourceIp": "198.51.100.77",
    "userAgent": "aws-cli/2.15.40",
    "resources": ["arn:aws:iam::111122223333:role/prod-admin-override"],
    "outcome": "success",
    "sensitiveResource": true
  }'
```

### Identities & Baselines

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/identities` | Public | List all monitored machine identities & risk scores |
| `GET` | `/api/v1/identities/:id` | Public | Identity detail, findings, correlated incidents, recent events |
| `GET` | `/api/v1/identities/:id/baseline` | Public | Active Identity DNA baseline & version history |
| `POST` | `/api/v1/identities/:id/baseline/recalculate` | Admin | Recalculate baseline (optional `approveCurrentPermissions: boolean`, `note: string`) |

### Findings, Incidents & ShadowTrace Attack Graphs

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/findings` | Public | List findings with optional filters & pagination |
| `GET` | `/api/v1/incidents` | Public | List correlated incidents |
| `GET` | `/api/v1/incidents/:id` | Public | Full incident investigation dossier |
| `GET` | `/api/v1/incidents/:id/graph` | Public | ShadowTrace attack graph (`nodes`, `edges` marked observed/inferred) |

### Honey Identities (Deception)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/honey-identities` | Public | List non-privileged synthetic canary identities |
| `POST` | `/api/v1/honey-identities` | Bearer | Register a new synthetic canary (`409` on duplicate name) |
| `GET` | `/api/v1/honey-identities/events` | Public | List high-priority decoy interaction events |

### Responses, Metrics, Evaluation & Settings

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/responses` | Public | List pending and historical response actions |
| `POST` | `/api/v1/responses/:id/approve` | Bearer | Approve simulated containment action (`{ note?: string }`; `409` if already decided) |
| `POST` | `/api/v1/responses/:id/reject` | Bearer | Reject containment recommendation (`{ note?: string }`; `409` if already decided) |
| `GET` | `/api/v1/metrics` | Public | Dashboard KPI metrics & risk/signal distributions |
| `GET` | `/api/v1/evaluation` | Public | Live detection pipeline benchmark metrics |
| `GET` | `/api/v1/settings` | Public | Active detection thresholds & runtime posture |
| `PUT` | `/api/v1/settings` | Admin | Update severity/Z-score thresholds (rejects inverted thresholds) |

### Simulation Controls

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/simulation/scenarios` | Public | List available synthetic attack scenarios |
| `POST` | `/api/v1/simulation/start` | Bearer | Run scenario (`{ scenarioId, mode: "full" \| "step" }`) |
| `POST` | `/api/v1/simulation/reset` | Admin | Reset local store back to clean seeded baseline |

---

## Error Format

All errors return structured JSON with a correlation `requestId` and never expose stack traces:

```json
{
  "error": "unauthorized",
  "message": "Missing Authorization Bearer token. Acquire an analyst session via /api/v1/auth/session.",
  "requestId": "req-3fa1bc92e410"
}
```

Common HTTP codes: `400` (validation/malformed JSON), `401` (missing/expired token), `403` (admin role required), `404` (not found), `409` (duplicate decoy or already-decided response), `429` (rate limit), `500` (internal error).
