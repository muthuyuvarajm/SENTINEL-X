# Sentinel X — Identity-Aware Autonomous Cloud Threat Detection & Investigation

> **Detect the Deviation. Reconstruct the Attack. Recommend the Response.**  
> Built for **KAIROS 2027** (AWS Student Builder Group, Sathyabama Institute of Science and Technology).

## Implemented Capabilities (Local Synthetic Mode)

- **Identity DNA Engine** (`src/shared/engines/identityDna.ts`): Learns versioned behavioral baselines and executes upper-tail Z-score anomaly detection with safe fallbacks for insufficient samples and zero variance.
- **Permission Drift Engine** (`src/shared/engines/permissionDrift.ts`): Flags new IAM permissions, wildcard escalations, policy mutations, and unusual role assumptions against baselines.
- **Honey Identity Deception Engine** (`src/shared/engines/detectionPipeline.ts`): Manages strictly non-privileged synthetic canary identifiers (`realPermissionsGranted: false`) and triggers high-priority alerts on any interaction.
- **ShadowTrace Attack Graph Engine** (`src/shared/engines/correlationEngine.ts` + React Flow): Reconstructs chronological attack paths, distinguishing **observed** logged relationships from **inferred** sequence/correlation links.
- **Explainable Risk Engine** (`src/shared/engines/riskEngine.ts`): Deterministic formula `R = (0.30 × B) + (0.25 × P) + (0.20 × A) + (0.15 × D) + (0.10 × C)` with severity bands and decoy escalation floor.
- **Safe Response Engine**: Human-approved simulation workflow (`Approve` / `Reject`) with reviewer attribution, timestamps, double-decision conflict protection (`409`), and audit history.
- **Versioned REST API** (`server.ts`): `/api/v1/*` with Zod validation, bearer session auth, rate limiting, idempotent event ingestion, SHA-256 simulated S3 evidence storage, and live OpenAPI spec at `/api/v1/openapi.json`.
- **7-Page SOC Frontend**: Security Overview, Identity Intelligence, Attack Graph Explorer, Incident Investigation, Deception Center, Response Center, and System Settings.

## Running Locally (No AWS Credentials Required)

```bash
npm install
npm run dev
```

Run automated tests:

```bash
npx --yes tsx --test src/shared/engines/engines.test.ts server/api.test.ts
```

## AWS Production Deployment Blueprint

See `infrastructure/template.yaml` (AWS SAM) and `docs/ARCHITECTURE.md` for the production deployment mapping to EventBridge, Lambda, API Gateway, Cognito, KMS, S3, and 8 DynamoDB tables.
