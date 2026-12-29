# Sentinel X — Architecture & Threat Model

## 1. Integrated Identity-to-Incident Pipeline

Sentinel X unites two capabilities into one deterministic detection and investigation loop:

1. **Identity DNA Engine (`src/shared/engines/identityDna.ts`)**
   - Learns versioned behavioral baselines per machine identity (API actions, approved resources, regions, source IPs, active UTC hours, mean/std daily and day-hour burst rates).
   - Applies upper-tail **Z-score** spike detection with explicit safe fallbacks for insufficient samples (`n < 3`) and zero variance (`std <= 1e-6`).
2. **Permission Drift Engine (`src/shared/engines/permissionDrift.ts`)**
   - Compares policy mutations (`PutRolePolicy`, `AttachRolePolicy`, `CreatePolicyVersion`, `UpdateAssumeRolePolicy`) and cross-role `AssumeRole` calls against the identity's baseline permissions and approved role graph.
   - Flags wildcard (`*`, `iam:*`), sensitive privilege additions, and unexpected admin-keyword role assumptions.
3. **Honey Identity Deception Engine (`src/shared/engines/detectionPipeline.ts`)**
   - Tracks strictly non-privileged synthetic canary identifiers (`realPermissionsGranted: false`).
   - Any confirmed match independently triggers a high-priority finding and enforces the risk floor override (`>= decoyAutoEscalateMinScore`).
4. **ShadowTrace Attack Graph Engine (`src/shared/engines/correlationEngine.ts`)**
   - Correlates events by identity, resource, and configurable time window.
   - Distinguishes **observed** edges (logged event relationships) from **inferred** edges (temporal attack-sequence and incident-correlation links).
   - Generates deterministic root-cause hypotheses without requiring an LLM.
5. **Explainable Risk Engine (`src/shared/engines/riskEngine.ts`)**
   - Computes `R = (0.30 × B) + (0.25 × P) + (0.20 × A) + (0.15 × D) + (0.10 × C)` normalized to `0–100`.
   - Severity bands: Low (`0–29`), Moderate (`30–49`), High (`50–74`), Critical (`75–100`).
6. **Safe Response Engine (`server/store.ts` + `src/components/pages/ResponsePage.tsx`)**
   - Recommends containment actions (`restrict_identity`, `review_permissions`, `revoke_session`, `investigate_resource`).
   - Requires explicit human Approve/Reject decision with reviewer identity and ISO 8601 UTC timestamp. Execution is simulated only in this prototype.

## 2. Deployment Modes

- **Local Development / Evaluation Mode (Active here):** Runs cleanly on port `3000` with Express + Vite + persistent JSON store (`./data/sentinelx-state.json`) emulating the 8 logical DynamoDB tables and SHA-256 S3 evidence objects. Zero AWS credentials required.
- **AWS Production Blueprint (`infrastructure/template.yaml`):** AWS SAM template defining EventBridge ingestion rules, Lambda processor, HTTP API Gateway, Cognito JWT Authorizer, KMS encryption, versioned S3 evidence bucket (public access blocked), and 8 DynamoDB tables with GSIs and TTL.

## 3. Security Boundaries & Threat Model

- **Authentication:** Local demo session tokens are stored strictly in React memory (`Authorization: Bearer`), never in `localStorage`. Mutating endpoints reject unauthenticated callers (`401`). Production replaces this with Amazon Cognito JWT validation.
- **Input Validation:** Every mutating API route validates inputs via Zod schemas before reaching the store or detection engines.
- **Idempotency:** `POST /api/v1/events` deduplicates by `eventId` to prevent duplicate findings or double-counted metrics under EventBridge retries.
- **Path Confinement:** Local persistence resolves paths strictly inside `data/` using trailing `path.sep` verification.
- **Deception Safety:** Honey identities are strictly non-privileged synthetic ARNs; no real AWS credentials are ever generated or exposed.
- **Containment Safety:** No automated modification of real IAM roles or production infrastructure occurs.
- **Known Limitations:** Synthetic telemetry is used for evaluation in local mode; live AWS EventBridge/CloudTrail ingestion requires deploying `infrastructure/template.yaml` into an AWS account with appropriate IAM permissions.
