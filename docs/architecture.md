# Sentinel X — System Architecture & Threat Model

> **Status Transparency:** Sentinel X currently runs in **Local Synthetic Mode** (`local_synthetic`) with zero AWS credentials required. The AWS production stack defined in [`infrastructure/template.yaml`](../infrastructure/template.yaml) is a **planned deployment blueprint**—it has not yet been deployed to a live AWS account.

---

## 1. End-to-End Architecture Diagram

Solid borders represent components **implemented today** inside this repository. Dashed borders represent **planned AWS production integrations** defined in the AWS SAM blueprint (`infrastructure/template.yaml`).

```mermaid
flowchart TB
    %% Telemetry Sources
    subgraph TELEMETRY["1. Telemetry Sources"]
        SIM["Synthetic CloudTrail Generator<br/>(Implemented · server/simulation.ts)"]
        CT["AWS CloudTrail & IAM Events<br/>(Planned · Live AWS Account)"]
    end

    %% Ingestion Layer
    subgraph INGEST["2. Event Ingestion"]
        API_INGEST["Express REST API /api/v1/events<br/>(Implemented · Zod + Idempotency)"]
        EB["Amazon EventBridge Rule<br/>(Planned · aws.iam/sts/s3/kms/secrets)"]
        LAMBDA["AWS Lambda Event Processor<br/>(Planned · dist/lambda/eventProcessor.handler)"]
    end

    %% Core Detection & Investigation Pipeline (Pure TypeScript Engines)
    subgraph ENGINES["3. Core Detection & Investigation Pipeline (Implemented)"]
        direction LR
        DNA["Identity DNA Engine<br/>identityDna.ts<br/>Z-Score Baselines"]
        DRIFT["Permission Drift Engine<br/>permissionDrift.ts<br/>IAM Policy Diff"]
        HONEY["Honey Identity Engine<br/>detectionPipeline.ts<br/>Zero-Privilege Canaries"]
        SHADOW["ShadowTrace Engine<br/>correlationEngine.ts<br/>Attack Graph & Timeline"]
        RISK["Explainable Risk Engine<br/>riskEngine.ts<br/>Weighted Formula"]
        RESP["Safe Response Engine<br/>server/store.ts<br/>Human-Approved Only"]
    end

    %% Data & Evidence Storage
    subgraph STORAGE["4. Storage, Encryption & Observability"]
        LOCALDB[("Local JSON Store<br/>data/sentinelx-state.json<br/>(Implemented · 8 Logical Tables)")]
        DDB[("Amazon DynamoDB × 8 Tables<br/>(Planned · KMS Encrypted + TTL)")]
        S3[("Amazon S3 Evidence Bucket<br/>(Planned · Versioned + Private)")]
        KMS["AWS KMS Key<br/>(Planned · Key Rotation Enabled)"]
        CW["Amazon CloudWatch Logs & X-Ray<br/>(Planned · Tracing: Active)"]
        BEDROCK["Amazon Bedrock<br/>(Planned · Optional AI Narratives)"]
    end

    %% Auth & API Edge
    subgraph EDGE["5. API & Authentication Edge"]
        LOCALAUTH["In-Memory Bearer Session Auth<br/>(Implemented · RBAC admin/analyst)"]
        APIGW["Amazon API Gateway HTTP API<br/>(Planned · JWT Authorizer)"]
        COGNITO["Amazon Cognito User Pool<br/>(Planned · SRP + MFA Optional)"]
    end

    %% Frontend Workspace
    subgraph UI["6. Analyst Frontend (Implemented · React 19 + Vite + Tailwind v4)"]
        SOC["Sentinel X 7-Page SOC Workspace<br/>Overview · Identity · Graph · Investigation<br/>Deception · Response · Settings"]
    end

    %% Data flows
    SIM -->|"POST synthetic events"| API_INGEST
    CT -.->|"CloudTrail events"| EB
    EB -.->|"Matches rule pattern"| LAMBDA
    API_INGEST --> DNA
    LAMBDA -.->|"Invokes shared engines"| DNA

    DNA --> DRIFT
    DRIFT --> HONEY
    HONEY --> SHADOW
    SHADOW --> RISK
    RISK --> RESP

    RESP -->|"Persist records & SHA-256 digests"| LOCALDB
    RESP -.->|"Persist tables"| DDB
    SHADOW -.->|"Store evidence objects"| S3
    KMS -.->|"Encrypt at rest"| DDB
    KMS -.->|"SSE-KMS"| S3
    LAMBDA -.->|"Structured logs & traces"| CW
    SHADOW -.->|"Optional explanation request"| BEDROCK

    LOCALDB --> LOCALAUTH
    DDB -.-> APIGW
    COGNITO -.->|"Validate JWT"| APIGW
    LOCALAUTH -->|"REST JSON /api/v1/*"| SOC
    APIGW -.->|"HTTPS REST"| SOC
    SOC -->|"Approve / Reject (Simulated)"| LOCALAUTH
    LOCALAUTH -->|"Record decision + audit"| LOCALDB

    classDef impl fill:#0f172a,stroke:#22d3ee,stroke-width:2px,color:#f8fafc
    classDef planned fill:#1e293b,stroke:#f59e0b,stroke-width:1.5px,stroke-dasharray:5 5,color:#e2e8f0

    class SIM,API_INGEST,DNA,DRIFT,HONEY,SHADOW,RISK,RESP,LOCALDB,LOCALAUTH,SOC impl
    class CT,EB,LAMBDA,DDB,S3,KMS,CW,BEDROCK,APIGW,COGNITO planned
```

---

## 2. Core Modules & Data Flow

All six detection and investigation engines live in pure, unit-tested TypeScript under `src/shared/engines/` so the **exact same logic** runs inside the local Express server today and can be packaged into AWS Lambda handlers in production.

1. **Identity DNA Engine (`src/shared/engines/identityDna.ts`)**
   - Learns versioned behavioral baselines per machine identity (API actions, normalized S3/IAM resource prefixes, regions, source IPs, active UTC hours, mean/std daily and hourly burst rates).
   - Executes upper-tail **Z-score** anomaly detection with safe fallbacks for insufficient samples (`n < 3`) and zero variance (`std <= 1e-6`).
   - Recalculation preserves previously approved permissions unless explicitly approved (`approveCurrentPermissions: true`), preventing baseline poisoning.

2. **Permission Drift Engine (`src/shared/engines/permissionDrift.ts`)**
   - Compares policy mutations (`PutRolePolicy`, `AttachRolePolicy`, `CreatePolicyVersion`, `UpdateAssumeRolePolicy`) and cross-role `AssumeRole` calls against the identity's approved baseline.
   - Normalizes whitespace, deduplicates added permissions, and flags wildcard (`*`, `iam:*`) or privileged role escalations.

3. **Honey Identity Deception Engine (`src/shared/engines/detectionPipeline.ts`)**
   - Manages strictly non-privileged synthetic canary identifiers (`realPermissionsGranted: false`).
   - Uses exact identifier matching to prevent substring collisions and isolates stale hits across distinct incidents.
   - Any confirmed interaction triggers a high-priority finding and enforces the risk escalation floor (`>= decoyAutoEscalateMinScore`).

4. **ShadowTrace Attack Graph Engine (`src/shared/engines/correlationEngine.ts`)**
   - Correlates events by identity, resource, and configurable time window (`correlationWindowMinutes`).
   - Constructs nodes (identities, API operations, IAM changes, resources, honey decoys, findings, incidents) and clearly distinguishes **observed** relationships (solid cyan edges) from **inferred** sequence/correlation links (dashed amber edges).
   - Produces deterministic root-cause hypotheses without requiring an LLM.

5. **Explainable Risk Engine (`src/shared/engines/riskEngine.ts`)**
   - Formula normalized to `0–100`:
     ```text
     R = (0.30 × B) + (0.25 × P) + (0.20 × A) + (0.15 × D) + (0.10 × C)
     ```
     - **B** — Behavioral Anomaly (`30%`)
     - **P** — Permission Drift (`25%`)
     - **A** — Attack-Path Evidence (`20%`)
     - **D** — Decoy / Honey Interaction (`15%`)
     - **C** — Contextual Criticality (`10%`)
   - Default severity bands: Low (`0–29`), Moderate (`30–49`), High (`50–74`), Critical (`75–100`), configurable via `/api/v1/settings`.

6. **Safe Response Engine (`server/store.ts` + `src/components/pages/ResponsePage.tsx`)**
   - Generates containment recommendations (`restrict_identity`, `review_permissions`, `revoke_session`, `investigate_resource`).
   - Enforces explicit human review (`Approve (Simulate)` / `Reject`) with reviewer attribution, optional rationale note, ISO 8601 UTC timestamp, and conflict protection (`409` on duplicate decisions).
   - Strictly simulation-only—no live AWS IAM policies or production roles are modified.

---

## 3. Component Status Matrix

| Layer | Local Prototype (Active) | AWS Blueprint (Planned) | Status |
| --- | --- | --- | --- |
| Detection & Risk Engines | `src/shared/engines/*.ts` | Shared Lambda layer / bundle | Implemented & Unit-Tested |
| Event Telemetry | `server/simulation.ts` + `POST /api/v1/events` | AWS CloudTrail + EventBridge | Simulated locally; AWS planned |
| Event Processing | Express route handler (`server.ts`) | Lambda (`eventProcessor.handler`) | Implemented locally; Lambda handler planned |
| Persistence | `data/sentinelx-state.json` (8 logical collections) | 8 KMS-encrypted DynamoDB tables | Implemented locally; AWS planned |
| Evidence Storage | In-store SHA-256 metadata objects | Versioned private S3 bucket (SSE-KMS) | Simulated locally; AWS planned |
| Authentication | Ephemeral in-memory Bearer tokens (`admin`/`analyst`) | Amazon Cognito User Pool + JWT Authorizer | Emulated locally; AWS planned |
| API Layer | Express 4 `/api/v1/*` + OpenAPI 3.1 JSON | Amazon API Gateway HTTP API | Implemented locally; AWS planned |
| Observability | Request IDs + structured stderr error logs | Amazon CloudWatch Logs + AWS X-Ray | Basic local; AWS planned |
| AI Explanations | Deterministic template hypotheses | Optional Amazon Bedrock (`BEDROCK_ENABLED=false`) | Planned (not yet invoked) |
| Frontend Dashboard | React 19 + Vite 8 + Tailwind v4 + React Flow + Recharts | Static hosting (S3 + CloudFront / Amplify) | Implemented |

---

## 4. Planned AWS DynamoDB Schema Mapping

Defined in `infrastructure/template.yaml` (all tables use `PAY_PER_REQUEST` billing and KMS encryption):

| Table Name | Partition Key | Sort Key | GSI / TTL |
| --- | --- | --- | --- |
| `sentinel-x-users-<env>` | `userId` | — | `EmailIndex` (`email`) |
| `sentinel-x-identities-<env>` | `identityId` | — | `RiskScoreIndex` (`riskBand`, `riskScore`) |
| `sentinel-x-events-<env>` | `eventId` | — | `IdentityTimeIndex` (`identityId`, `eventTime`), TTL (`ttl`) |
| `sentinel-x-findings-<env>` | `findingId` | — | `IncidentFindingsIndex` (`incidentId`, `createdAt`) |
| `sentinel-x-incidents-<env>` | `incidentId` | — | `StatusUpdatedIndex` (`status`, `updatedAt`) |
| `sentinel-x-graph-edges-<env>` | `incidentId` | `edgeId` | — |
| `sentinel-x-honey-identities-<env>` | `honeyId` | — | — |
| `sentinel-x-responses-<env>` | `responseId` | — | `StatusQueueIndex` (`status`, `createdAt`) |

---

## 5. Security Boundaries

- **Session storage:** Local bearer tokens stay strictly in JS/React memory (`src/lib/api.ts`) and are never written to `localStorage` or `sessionStorage`. Only UI theme preference (`sentinelx-theme`) uses `localStorage`.
- **Input validation:** All mutating endpoints validate payloads with Zod schemas before reaching the store or detection engines.
- **Idempotency:** `POST /api/v1/events` deduplicates by `eventId` so retries cannot double-count findings or metrics.
- **Path confinement:** Local persistence resolves paths strictly inside `data/` with a trailing `path.sep` check.
- **Deception safety:** Honey identities hold zero real permissions or AWS credentials.
- **Production notes:** See [`docs/SECURITY.md`](./SECURITY.md) for the full review findings and hardening checklist.
