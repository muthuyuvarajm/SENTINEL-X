import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { SentinelStore } from './server/store.ts';
import { SIMULATION_SCENARIOS } from './server/simulation.ts';
import { EVIDENCE_BUCKET } from './server/seed.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Ephemeral in-memory session signing secret (never hardcoded or stored in .env)
const activeSessions = new Map<string, { name: string; email: string; role: 'admin' | 'analyst'; createdAt: number }>();

const EventIngestSchema = z.object({
  eventId: z.string().min(3).max(128).optional(),
  eventTime: z.string().datetime().optional(),
  identityId: z.string().min(2).max(128),
  eventSource: z.string().min(3).max(128),
  eventName: z.string().min(2).max(128),
  awsRegion: z.string().min(2).max(64),
  sourceIp: z.string().min(3).max(64),
  userAgent: z.string().min(1).max(256).default('synthetic-client/1.0'),
  resources: z.array(z.string().min(1).max(512)).min(1).max(20),
  permissionsDelta: z
    .object({
      added: z.array(z.string().max(128)).optional(),
      removed: z.array(z.string().max(128)).optional(),
      targetRole: z.string().max(256).optional(),
      policyName: z.string().max(128).optional(),
      previousState: z.array(z.string().max(128)).optional(),
      currentState: z.array(z.string().max(128)).optional(),
    })
    .optional(),
  outcome: z.enum(['success', 'denied']).default('success'),
  sensitiveResource: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

const HoneyIdentityCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Decoy name must be at least 3 characters')
    .max(64, 'Decoy name must be at most 64 characters')
    .regex(/^[a-zA-Z0-9-_]+$/, 'Only letters, numbers, hyphens, and underscores are allowed'),
  decoyType: z.enum(['iam_role_canary', 'service_account_canary', 'secret_alias_canary']),
  placement: z.string().trim().min(3, 'Placement description is required').max(140),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(400),
});

const DecisionSchema = z.object({
  note: z.string().max(400).optional(),
});

const SettingsPatchSchema = z.object({
  zScoreThreshold: z.number().min(0.5).max(10).optional(),
  correlationWindowMinutes: z.number().min(5).max(1440).optional(),
  offHoursRiskBonus: z.number().min(0).max(40).optional(),
  highSeverityThreshold: z.number().min(30).max(74).optional(),
  criticalSeverityThreshold: z.number().min(50).max(99).optional(),
  decoyAutoEscalateMinScore: z.number().min(50).max(95).optional(),
  autoRecommendContainment: z.boolean().optional(),
  dataSourceMode: z.enum(['local_synthetic', 'eventbridge_ready']).optional(),
  bedrockEnabled: z.boolean().optional(),
  retentionDays: z.number().min(7).max(365).optional(),
});

const SimulationRunSchema = z.object({
  scenarioId: z.string().min(2).max(128).default('scn-payment-escalation'),
  mode: z.enum(['full', 'step']).default('full'),
});

// Simple sliding-window rate limiter (per IP, 240 req/min on /api/v1)
const rateBuckets = new Map<string, number[]>();
const RATE_LIMIT = 240;
const RATE_WINDOW_MS = 60_000;

const SESSION_TTL_MS = 12 * 3600_000;
const MAX_SESSIONS = 1000;

function pruneSessions(now: number) {
  for (const [token, sess] of activeSessions) {
    if (now - sess.createdAt > SESSION_TTL_MS) {
      activeSessions.delete(token);
    }
  }
  while (activeSessions.size > MAX_SESSIONS) {
    const oldest = activeSessions.keys().next().value;
    if (!oldest) break;
    activeSessions.delete(oldest);
  }
}

function pruneRateBuckets(now: number) {
  for (const [ip, hits] of rateBuckets) {
    const recent = hits.filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length === 0) {
      rateBuckets.delete(ip);
    } else {
      rateBuckets.set(ip, recent);
    }
  }
}

function parseQueryInt(value: unknown, fallback: number): number {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

function checkRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || 'local';
  const now = Date.now();
  if (rateBuckets.size > 500) {
    pruneRateBuckets(now);
  }
  const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_LIMIT) {
    res.status(429).json({
      error: 'rate_limit_exceeded',
      message: 'Too many API requests. Please wait a moment and retry.',
      requestId: res.locals.requestId,
    });
    return;
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  next();
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

interface AuthRequest extends Request {
  analyst?: { name: string; email: string; role: 'admin' | 'analyst' };
}

function requireAnalystAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'unauthorized',
      message: 'Missing Authorization Bearer token. Acquire an analyst session via /api/v1/auth/session.',
      requestId: res.locals.requestId,
    });
    return;
  }
  const token = authHeader.slice(7).trim();

  // Check optional configured server-to-server ingestion/admin key
  const envKey = process.env.SENTINEL_ADMIN_API_KEY?.trim();
  if (envKey && constantTimeMatch(token, envKey)) {
    req.analyst = { name: 'API Service Principal', email: 'service@sentinelx.local', role: 'admin' };
    next();
    return;
  }

  const session = activeSessions.get(token);
  if (!session || Date.now() - session.createdAt > 12 * 3600_000) {
    activeSessions.delete(token);
    res.status(401).json({
      error: 'invalid_session',
      message: 'Session token is invalid or expired.',
      requestId: res.locals.requestId,
    });
    return;
  }

  req.analyst = { name: session.name, email: session.email, role: session.role };
  next();
}

function requireRole(requiredRole: 'admin' | 'analyst') {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.analyst) {
      res.status(401).json({
        error: 'unauthorized',
        message: 'Authentication required.',
        requestId: res.locals.requestId,
      });
      return;
    }
    if (requiredRole === 'admin' && req.analyst.role !== 'admin') {
      res.status(403).json({
        error: 'forbidden',
        message: 'Administrator role is required to perform this action.',
        requestId: res.locals.requestId,
      });
      return;
    }
    next();
  };
}

export function createApp(options?: { ephemeral?: boolean; skipInitialScenario?: boolean }) {
  const store = new SentinelStore(options);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (no wildcard CORS)
  app.use((req, res, next) => {
    const requestId = (req.headers['x-request-id'] as string) || `req-${randomUUID().slice(0, 12)}`;
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    // Allow same-origin only; echo exact Origin if it matches host
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (origin && host) {
      try {
        const parsed = new URL(origin);
        if (parsed.host === host) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Request-Id');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        }
      } catch {
        // Ignore malformed Origin
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use('/api/v1', checkRateLimit);

  // Structured API health check
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'sentinel-x-backend',
      mode: 'local_synthetic',
      awsCredentialsRequired: false,
      requestId: res.locals.requestId,
      database: store.getStateSummary(),
    });
  });

  // Scoped local analyst session issuance (held in JS memory on client, never localStorage)
  app.post('/api/v1/auth/session', (req, res) => {
    const now = Date.now();
    pruneSessions(now);

    const requestedRole: 'admin' | 'analyst' = req.body?.role === 'analyst' ? 'analyst' : 'admin';
    let grantedRole: 'admin' | 'analyst' = requestedRole;

    // In production mode, prevent unauthenticated self-elevation to admin unless admin API key header matches
    if (isProduction && requestedRole === 'admin') {
      const envKey = process.env.SENTINEL_ADMIN_API_KEY?.trim();
      const providedKey = typeof req.headers['x-admin-api-key'] === 'string'
        ? req.headers['x-admin-api-key'].trim()
        : '';
      if (!envKey || !providedKey || !constantTimeMatch(providedKey, envKey)) {
        grantedRole = 'analyst';
      }
    }

    const token = randomBytes(24).toString('base64url');
    const session = {
      name: grantedRole === 'admin' ? 'Arjun Menon' : 'Priya Nair',
      email: grantedRole === 'admin' ? 'soc-lead@sentinelx.local' : 'tier2-analyst@sentinelx.local',
      role: grantedRole,
      createdAt: now,
    };
    activeSessions.set(token, session);
    res.status(201).json({
      token,
      user: {
        name: session.name,
        email: session.email,
        role: session.role,
      },
      authMode: 'local_demo_cognito_emulator',
      requestId: res.locals.requestId,
    });
  });

  app.get('/api/v1/auth/me', requireAnalystAuth, (req: AuthRequest, res) => {
    res.json({ user: req.analyst, requestId: res.locals.requestId });
  });

  // Versioned OpenAPI specification
  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'Sentinel X API',
        version: '1.0.0',
        description:
          'Identity-Aware Autonomous Cloud Threat Detection & Investigation REST API (local dev mode aligned with API Gateway + Lambda + DynamoDB blueprint).',
      },
      paths: {
        '/api/v1/health': { get: { summary: 'Backend health check and storage counts' } },
        '/api/v1/auth/session': { post: { summary: 'Issue ephemeral local analyst/admin session token' } },
        '/api/v1/auth/me': { get: { summary: 'Inspect active authenticated principal' } },
        '/api/v1/events': { post: { summary: 'Ingest CloudTrail-style security event (idempotent)' }, get: { summary: 'List paginated events' } },
        '/api/v1/evidence/{eventId}': { get: { summary: 'Retrieve SHA-256 verified evidence object metadata' } },
        '/api/v1/identities': { get: { summary: 'List monitored machine identities' } },
        '/api/v1/identities/{id}': { get: { summary: 'Get identity detail, findings, and recent events' } },
        '/api/v1/identities/{id}/baseline': { get: { summary: 'Get Identity DNA baseline and version history' } },
        '/api/v1/identities/{id}/baseline/recalculate': { post: { summary: 'Recalculate baseline from unflagged events (admin only)' } },
        '/api/v1/findings': { get: { summary: 'List security findings with filtering & pagination' } },
        '/api/v1/incidents': { get: { summary: 'List correlated incidents' } },
        '/api/v1/incidents/{id}': { get: { summary: 'Get incident investigation dossier' } },
        '/api/v1/incidents/{id}/graph': { get: { summary: 'Get ShadowTrace attack graph nodes & edges' } },
        '/api/v1/honey-identities': { get: { summary: 'List synthetic honey identities' }, post: { summary: 'Create non-privileged synthetic honey identity' } },
        '/api/v1/honey-identities/events': { get: { summary: 'List decoy interaction events' } },
        '/api/v1/responses': { get: { summary: 'List human-approved response recommendations' } },
        '/api/v1/responses/{id}/approve': { post: { summary: 'Approve simulated containment action' } },
        '/api/v1/responses/{id}/reject': { post: { summary: 'Reject containment recommendation' } },
        '/api/v1/metrics': { get: { summary: 'Dashboard summary metrics & distributions' } },
        '/api/v1/evaluation': { get: { summary: 'Live benchmark evaluation metrics' } },
        '/api/v1/settings': { get: { summary: 'Get detection thresholds and environment posture' }, put: { summary: 'Update detection thresholds (admin only)' } },
        '/api/v1/simulation/scenarios': { get: { summary: 'List available synthetic attack scenarios' } },
        '/api/v1/simulation/start': { post: { summary: 'Execute attack scenario in full or step-by-step mode' } },
        '/api/v1/simulation/reset': { post: { summary: 'Reset local store to clean seeded baseline (admin only)' } },
      },
    });
  });

  // Event ingestion (idempotent by eventId)
  app.post('/api/v1/events', requireAnalystAuth, (req, res) => {
    const parsed = EventIngestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Invalid event payload.',
        details: parsed.error.flatten().fieldErrors,
        requestId: res.locals.requestId,
      });
      return;
    }

    const identity = store.getIdentities().find((i) => i.id === parsed.data.identityId);
    if (!identity) {
      res.status(404).json({
        error: 'identity_not_found',
        message: `Machine identity '${parsed.data.identityId}' does not exist.`,
        requestId: res.locals.requestId,
      });
      return;
    }

    const eventId = parsed.data.eventId ?? `evt-${randomUUID()}`;
    const eventTime = parsed.data.eventTime ?? new Date().toISOString();
    const result = store.ingestEvent({
      eventId,
      eventTime,
      identityId: identity.id,
      identityArn: identity.arn,
      identityName: identity.name,
      eventSource: parsed.data.eventSource,
      eventName: parsed.data.eventName,
      awsRegion: parsed.data.awsRegion,
      sourceIp: parsed.data.sourceIp,
      userAgent: parsed.data.userAgent,
      resources: parsed.data.resources,
      permissionsDelta: parsed.data.permissionsDelta,
      outcome: parsed.data.outcome,
      sensitiveResource: parsed.data.sensitiveResource,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/ingest/${eventId}.json`,
      origin: 'synthetic_ingest',
      notes: parsed.data.notes,
    });

    res.status(result.duplicate ? 200 : 201).json({
      ...result,
      requestId: res.locals.requestId,
    });
  });

  app.get('/api/v1/events', (req, res) => {
    const page = parseQueryInt(req.query.page, 1);
    const pageSize = parseQueryInt(req.query.pageSize, 40);
    const identityId = typeof req.query.identityId === 'string' ? req.query.identityId : undefined;
    const origin = typeof req.query.origin === 'string' ? req.query.origin : undefined;
    res.json({
      ...store.getEvents({ page, pageSize, identityId, origin }),
      requestId: res.locals.requestId,
    });
  });

  app.get('/api/v1/evidence/:eventId', (req, res) => {
    const evidence = store.getEvidenceByEventId(req.params.eventId);
    if (!evidence) {
      res.status(404).json({
        error: 'evidence_not_found',
        message: 'No stored evidence object found for that event ID.',
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({ evidence, requestId: res.locals.requestId });
  });

  // Identities & Identity DNA baselines
  app.get('/api/v1/identities', (_req, res) => {
    res.json({
      items: store.getIdentities(),
      requestId: res.locals.requestId,
    });
  });

  app.get('/api/v1/identities/:id', (req, res) => {
    const detail = store.getIdentityById(req.params.id);
    if (!detail) {
      res.status(404).json({
        error: 'identity_not_found',
        message: 'Identity not found.',
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({ ...detail, requestId: res.locals.requestId });
  });

  app.get('/api/v1/identities/:id/baseline', (req, res) => {
    const detail = store.getIdentityById(req.params.id);
    if (!detail) {
      res.status(404).json({
        error: 'identity_not_found',
        message: 'Identity not found.',
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({
      identityId: detail.identity.id,
      identityName: detail.identity.name,
      currentVersion: detail.identity.currentBaselineVersion,
      baseline: detail.identity.baseline,
      history: detail.identity.baselineHistory,
      requestId: res.locals.requestId,
    });
  });

  app.post(
    '/api/v1/identities/:id/baseline/recalculate',
    requireAnalystAuth,
    requireRole('admin'),
    (req, res) => {
      const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 200) : undefined;
      const approveCurrentPermissions = req.body?.approveCurrentPermissions === true;
      const result = store.recalculateIdentityBaseline(req.params.id, note, {
        approveCurrentPermissions,
      });
      if (result.status === 'not_found') {
        res.status(404).json({
          error: 'identity_not_found',
          message: 'Identity not found.',
          requestId: res.locals.requestId,
        });
        return;
      }
      if (result.status === 'no_clean_events') {
        res.status(400).json({
          error: 'no_clean_events',
          message: 'No unflagged baseline events are available to safely recalculate this identity baseline.',
          requestId: res.locals.requestId,
        });
        return;
      }
      res.json({ identity: result.identity, requestId: res.locals.requestId });
    }
  );

  // Findings
  app.get('/api/v1/findings', (req, res) => {
    const page = parseQueryInt(req.query.page, 1);
    const pageSize = parseQueryInt(req.query.pageSize, 50);
    const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const identityId = typeof req.query.identityId === 'string' ? req.query.identityId : undefined;
    res.json({
      ...store.getFindings({ page, pageSize, severity, category, identityId }),
      requestId: res.locals.requestId,
    });
  });

  // Incidents & ShadowTrace Attack Graphs
  app.get('/api/v1/incidents', (_req, res) => {
    res.json({ items: store.getIncidents(), requestId: res.locals.requestId });
  });

  app.get('/api/v1/incidents/:id', (req, res) => {
    const detail = store.getIncidentById(req.params.id);
    if (!detail) {
      res.status(404).json({
        error: 'incident_not_found',
        message: 'Incident not found.',
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({ ...detail, requestId: res.locals.requestId });
  });

  app.get('/api/v1/incidents/:id/graph', (req, res) => {
    const graph = store.getIncidentGraph(req.params.id);
    if (!graph) {
      res.status(404).json({
        error: 'incident_not_found',
        message: 'Incident graph not found.',
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({ ...graph, requestId: res.locals.requestId });
  });

  // Honey Identities (Deception Center)
  app.get('/api/v1/honey-identities', (_req, res) => {
    res.json({ items: store.getHoneyIdentities(), requestId: res.locals.requestId });
  });

  app.post('/api/v1/honey-identities', requireAnalystAuth, (req: AuthRequest, res) => {
    const parsed = HoneyIdentityCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Invalid honey identity specification.',
        details: parsed.error.flatten().fieldErrors,
        requestId: res.locals.requestId,
      });
      return;
    }
    const outcome = store.createHoneyIdentity({
      name: parsed.data.name,
      decoyType: parsed.data.decoyType,
      placement: parsed.data.placement,
      description: parsed.data.description,
      createdBy: req.analyst!.name,
    });
    if (outcome.status === 'duplicate') {
      res.status(409).json({
        error: 'duplicate_honey_identity',
        message: `A synthetic honey identity named '${outcome.name}' already exists.`,
        requestId: res.locals.requestId,
      });
      return;
    }
    res.status(201).json({ honeyIdentity: outcome.record, requestId: res.locals.requestId });
  });

  app.get('/api/v1/honey-identities/events', (_req, res) => {
    res.json({ items: store.getHoneyEvents(), requestId: res.locals.requestId });
  });

  // Safe Response Engine (Human-approved simulation only)
  app.get('/api/v1/responses', (_req, res) => {
    res.json({ items: store.getResponses(), requestId: res.locals.requestId });
  });

  app.post('/api/v1/responses/:id/approve', requireAnalystAuth, (req: AuthRequest, res) => {
    const parsed = DecisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Invalid approval note.',
        requestId: res.locals.requestId,
      });
      return;
    }
    const outcome = store.decideResponse(
      req.params.id,
      'approved',
      `${req.analyst!.name} (${req.analyst!.email})`,
      parsed.data.note
    );
    if (outcome.status === 'not_found') {
      res.status(404).json({ error: 'response_not_found', message: 'Response recommendation not found.', requestId: res.locals.requestId });
      return;
    }
    if (outcome.status === 'already_decided') {
      res.status(409).json({
        error: 'already_decided',
        message: `Response action was already ${outcome.record.status}.`,
        response: outcome.record,
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({ response: outcome.record, requestId: res.locals.requestId });
  });

  app.post('/api/v1/responses/:id/reject', requireAnalystAuth, (req: AuthRequest, res) => {
    const parsed = DecisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Invalid rejection note.',
        requestId: res.locals.requestId,
      });
      return;
    }
    const outcome = store.decideResponse(
      req.params.id,
      'rejected',
      `${req.analyst!.name} (${req.analyst!.email})`,
      parsed.data.note
    );
    if (outcome.status === 'not_found') {
      res.status(404).json({ error: 'response_not_found', message: 'Response recommendation not found.', requestId: res.locals.requestId });
      return;
    }
    if (outcome.status === 'already_decided') {
      res.status(409).json({
        error: 'already_decided',
        message: `Response action was already ${outcome.record.status}.`,
        response: outcome.record,
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({ response: outcome.record, requestId: res.locals.requestId });
  });

  // Metrics, real benchmark evaluation, and settings
  app.get('/api/v1/metrics', (_req, res) => {
    res.json({ ...store.getMetrics(), requestId: res.locals.requestId });
  });

  app.get('/api/v1/evaluation', (_req, res) => {
    res.json({ metrics: store.getEvaluationMetrics(), requestId: res.locals.requestId });
  });

  app.get('/api/v1/settings', (_req, res) => {
    res.json({
      settings: store.getSettings(),
      environment: {
        runtime: 'local_synthetic_mode',
        awsConfigured: Boolean(process.env.AWS_REGION && process.env.AWS_EXECUTION_ENV),
        bedrockConfigured: Boolean(process.env.AWS_BEDROCK_MODEL_ID),
        cognitoConfigured: Boolean(process.env.COGNITO_USER_POOL_ID),
        storage: store.getStateSummary(),
      },
      requestId: res.locals.requestId,
    });
  });

  app.put('/api/v1/settings', requireAnalystAuth, requireRole('admin'), (req, res) => {
    const parsed = SettingsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Invalid detection settings.',
        details: parsed.error.flatten().fieldErrors,
        requestId: res.locals.requestId,
      });
      return;
    }
    const merged = { ...store.getSettings(), ...parsed.data };
    if (merged.highSeverityThreshold >= merged.criticalSeverityThreshold) {
      res.status(400).json({
        error: 'validation_error',
        message: 'High severity threshold must be strictly lower than critical severity threshold.',
        requestId: res.locals.requestId,
      });
      return;
    }
    const updated = store.updateSettings(parsed.data);
    res.json({ settings: updated, requestId: res.locals.requestId });
  });

  // Simulation controls
  app.get('/api/v1/simulation/scenarios', (_req, res) => {
    res.json({
      scenarios: SIMULATION_SCENARIOS.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        targetIdentityName: s.targetIdentityName,
        expectedStages: s.expectedStages,
        stepCount: s.steps.length,
        steps: s.steps.map((st) => ({
          stepNumber: st.stepNumber,
          title: st.title,
          description: st.description,
          stageLabel: st.stageLabel,
        })),
      })),
      state: store.getSimulationState(),
      requestId: res.locals.requestId,
    });
  });

  app.post('/api/v1/simulation/start', requireAnalystAuth, (req, res) => {
    const parsed = SimulationRunSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Invalid simulation request.',
        requestId: res.locals.requestId,
      });
      return;
    }
    const output =
      parsed.data.mode === 'step'
        ? store.stepScenario(parsed.data.scenarioId)
        : store.runScenarioFull(parsed.data.scenarioId);

    if (!output) {
      res.status(404).json({
        error: 'scenario_not_found',
        message: `Simulation scenario '${parsed.data.scenarioId}' not found.`,
        requestId: res.locals.requestId,
      });
      return;
    }
    res.json({ ...output, requestId: res.locals.requestId });
  });

  app.post('/api/v1/simulation/reset', requireAnalystAuth, requireRole('admin'), (_req, res) => {
    const summary = store.resetToBaseline();
    res.json({
      status: 'reset_complete',
      database: summary,
      requestId: res.locals.requestId,
    });
  });

  // API 404 handler
  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      error: 'route_not_found',
      message: 'API endpoint does not exist.',
      requestId: res.locals.requestId,
    });
  });

  // Centralized error handler (handle malformed JSON cleanly; never leak stack traces)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      (err as unknown as { status?: unknown }).status === 400
    ) {
      res.status(400).json({
        error: 'invalid_json',
        message: 'Request body contains malformed JSON.',
        requestId: res.locals.requestId,
      });
      return;
    }
    console.error('[sentinel-x] request error', {
      requestId: res.locals.requestId,
      message: err instanceof Error ? err.message : 'Unexpected server error',
    });
    res.status(500).json({
      error: 'internal_error',
      message: 'An unexpected error occurred while processing the request.',
      requestId: res.locals.requestId,
    });
  });

  return app;
}

async function startServer() {
  const app = createApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[sentinel-x] Server listening on http://localhost:${PORT} (mode: local_synthetic)`);
  });
}

// Allow importing createApp directly in integration tests without binding port 3000
const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === path.resolve('server.ts');
if (isMainModule) {
  startServer().catch((err) => {
    console.error('[sentinel-x] Failed to start server:', err);
    process.exit(1);
  });
}
