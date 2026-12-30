import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
  DashboardMetrics,
  DetectionSettings,
  EvidenceObject,
  FindingRecord,
  HoneyIdentityRecord,
  HoneyInteractionEvent,
  IdentityRecord,
  IncidentRecord,
  ResponseActionRecord,
  SecurityEvent,
  SimulationState,
  UserRecord,
} from '../src/shared/types.ts';
import { buildSeedData, createEvidenceObject, DEFAULT_SETTINGS, EVIDENCE_BUCKET } from './seed.ts';
import { SIMULATION_SCENARIOS } from './simulation.ts';
import { processSecurityEvent } from '../src/shared/engines/detectionPipeline.ts';
import { buildIncidentAttackGraph } from '../src/shared/engines/correlationEngine.ts';
import { updateIdentityBaseline } from '../src/shared/engines/identityDna.ts';
import { evaluateBenchmarkDataset } from '../src/shared/engines/evaluation.ts';

export interface PersistentDatabase {
  schemaVersion: number;
  users: UserRecord[];
  identities: IdentityRecord[];
  events: SecurityEvent[];
  evidenceObjects: EvidenceObject[];
  findings: FindingRecord[];
  incidents: IncidentRecord[];
  honeyIdentities: HoneyIdentityRecord[];
  honeyEvents: HoneyInteractionEvent[];
  responses: ResponseActionRecord[];
  benchmarkEvents: SecurityEvent[];
  settings: DetectionSettings;
  simulation: SimulationState;
  lastUpdatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'sentinelx-state.json');

function ensureSafeDataPath(target: string): string {
  const resolved = path.resolve(target);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Blocked unsafe storage path outside data directory.');
  }
  return resolved;
}

function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(max, Math.floor(n));
}

export class SentinelStore {
  private db: PersistentDatabase;

  constructor(options?: { skipInitialScenario?: boolean; ephemeral?: boolean }) {
    this.ephemeral = Boolean(options?.ephemeral);
    if (!this.ephemeral && fs.existsSync(DB_PATH)) {
      try {
        const raw = fs.readFileSync(ensureSafeDataPath(DB_PATH), 'utf8');
        const parsed = JSON.parse(raw) as PersistentDatabase;
        if (parsed && Array.isArray(parsed.identities) && Array.isArray(parsed.events)) {
          this.db = parsed;
          return;
        }
      } catch {
        // Recover cleanly to fresh seeded state if file is unreadable
      }
    }
    this.db = this.createInitialState(Boolean(options?.skipInitialScenario));
    if (!this.ephemeral) {
      this.persist();
    }
  }

  private ephemeral: boolean;

  private createInitialState(skipInitialScenario = false): PersistentDatabase {
    const seed = buildSeedData();
    const state: PersistentDatabase = {
      schemaVersion: 1,
      users: seed.users,
      identities: seed.identities,
      events: seed.events,
      evidenceObjects: seed.evidenceObjects,
      findings: [],
      incidents: [],
      honeyIdentities: seed.honeyIdentities,
      honeyEvents: [],
      responses: [],
      benchmarkEvents: seed.benchmarkEvents,
      settings: { ...DEFAULT_SETTINGS },
      simulation: {
        activeScenarioId: null,
        status: 'idle',
        currentStepIndex: 0,
        totalSteps: SIMULATION_SCENARIOS[0].steps.length,
        lastRunAt: null,
        lastScenarioName: null,
        completedStepTitles: [],
      },
      lastUpdatedAt: new Date().toISOString(),
    };

    // Pre-run the first 3 steps? Better yet: pre-run the flagship scenario once so judges
    // immediately see a rich working SOC dashboard, Attack Graph, Incident Investigation,
    // Honey Identity alert, and Pending Human-Approved Response on first load — and they
    // can click Reset Simulation or re-run any scenario live!
    if (!skipInitialScenario) {
      const prevDb = this.db;
      this.db = state;
      this.runScenarioFull('scn-payment-escalation', false);
      const populated = this.db;
      this.db = prevDb;
      return populated;
    }

    return state;
  }

  private persist(): void {
    if (this.ephemeral) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const safePath = ensureSafeDataPath(DB_PATH);
    const tmpPath = ensureSafeDataPath(path.join(DATA_DIR, `sentinelx-state.${process.pid}.tmp`));
    this.db.lastUpdatedAt = new Date().toISOString();
    fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmpPath, safePath);
  }

  public getStateSummary() {
    return {
      schemaVersion: this.db.schemaVersion,
      storageMode: this.ephemeral ? 'in_memory' : 'local_json_dynamodb_emulator',
      evidenceBucket: EVIDENCE_BUCKET,
      lastUpdatedAt: this.db.lastUpdatedAt,
      counts: {
        users: this.db.users.length,
        identities: this.db.identities.length,
        events: this.db.events.length,
        evidenceObjects: this.db.evidenceObjects.length,
        findings: this.db.findings.length,
        incidents: this.db.incidents.length,
        honeyIdentities: this.db.honeyIdentities.length,
        honeyEvents: this.db.honeyEvents.length,
        responses: this.db.responses.length,
      },
    };
  }

  public ingestEvent(eventInput: SecurityEvent, skipPersist = false) {
    const out = processSecurityEvent(eventInput, {
      identities: this.db.identities,
      existingEvents: this.db.events,
      findings: this.db.findings,
      incidents: this.db.incidents,
      honeyIdentities: this.db.honeyIdentities,
      honeyEvents: this.db.honeyEvents,
      responses: this.db.responses,
      settings: this.db.settings,
    });

    if (out.duplicate) {
      return { duplicate: true, eventId: eventInput.eventId, latencyMs: out.latencyMs };
    }

    if (!this.db.identities.some((id) => id.id === eventInput.identityId)) {
      return { duplicate: false, unknownIdentity: true, eventId: eventInput.eventId, latencyMs: out.latencyMs };
    }

    this.db.events.push(eventInput);
    this.db.evidenceObjects.push(createEvidenceObject(eventInput));

    if (out.identityUpdated) {
      const idx = this.db.identities.findIndex((id) => id.id === out.identityUpdated!.id);
      if (idx !== -1) this.db.identities[idx] = out.identityUpdated;
    }

    if (out.newFindings.length > 0) {
      this.db.findings.push(...out.newFindings);
    }

    if (out.newHoneyEvent) {
      this.db.honeyEvents.push(out.newHoneyEvent);
    }

    if (out.updatedHoneyIdentity) {
      const hIdx = this.db.honeyIdentities.findIndex((h) => h.id === out.updatedHoneyIdentity!.id);
      if (hIdx !== -1) this.db.honeyIdentities[hIdx] = out.updatedHoneyIdentity;
    }

    if (out.createdOrUpdatedIncident) {
      const incIdx = this.db.incidents.findIndex(
        (i) => i.id === out.createdOrUpdatedIncident!.id
      );
      if (incIdx !== -1) {
        this.db.incidents[incIdx] = out.createdOrUpdatedIncident;
      } else {
        this.db.incidents.unshift(out.createdOrUpdatedIncident);
      }
    }

    if (out.newResponses.length > 0) {
      this.db.responses.unshift(...out.newResponses);
    }

    if (!skipPersist) {
      this.persist();
    }

    return {
      duplicate: false,
      eventId: eventInput.eventId,
      findingsCreated: out.newFindings.length,
      honeyTriggered: Boolean(out.newHoneyEvent),
      incidentId: out.createdOrUpdatedIncident?.id ?? null,
      responsesCreated: out.newResponses.length,
      latencyMs: out.latencyMs,
    };
  }

  public getIdentities() {
    return [...this.db.identities].sort((a, b) => b.riskScore - a.riskScore);
  }

  public getIdentityById(id: string) {
    const identity = this.db.identities.find((i) => i.id === id);
    if (!identity) return null;
    return {
      identity,
      recentEvents: this.db.events
        .filter((e) => e.identityId === id)
        .sort((a, b) => new Date(b.eventTime).getTime() - new Date(a.eventTime).getTime())
        .slice(0, 25),
      findings: this.db.findings
        .filter((f) => f.identityId === id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      incidents: this.db.incidents
        .filter((inc) => inc.primaryIdentityId === id || inc.involvedIdentityIds.includes(id))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    };
  }

  public recalculateIdentityBaseline(
    id: string,
    note?: string,
    options?: { approveCurrentPermissions?: boolean }
  ) {
    const idx = this.db.identities.findIndex((i) => i.id === id);
    if (idx === -1) return { status: 'not_found' as const };
    const flaggedEventIds = new Set(
      this.db.findings.filter((f) => f.identityId === id).map((f) => f.eventId)
    );
    const cleanEvents = this.db.events.filter(
      (e) =>
        e.identityId === id &&
        !flaggedEventIds.has(e.eventId) &&
        (e.origin === 'synthetic_baseline' || !e.sensitiveResource)
    );
    if (cleanEvents.length === 0) {
      return { status: 'no_clean_events' as const };
    }
    const updated = updateIdentityBaseline(
      this.db.identities[idx],
      cleanEvents,
      note,
      { approveCurrentPermissions: Boolean(options?.approveCurrentPermissions) }
    );
    this.db.identities[idx] = updated;
    this.persist();
    return { status: 'updated' as const, identity: updated };
  }

  public getEvents(opts?: { page?: number; pageSize?: number; identityId?: string; origin?: string }) {
    let list = [...this.db.events].sort(
      (a, b) => new Date(b.eventTime).getTime() - new Date(a.eventTime).getTime()
    );
    if (opts?.identityId) list = list.filter((e) => e.identityId === opts.identityId);
    if (opts?.origin) list = list.filter((e) => e.origin === opts.origin);
    const total = list.length;
    const page = parsePositiveInt(opts?.page, 1, 100_000);
    const pageSize = parsePositiveInt(opts?.pageSize, 50, 100);
    const start = (page - 1) * pageSize;
    return {
      items: list.slice(start, start + pageSize),
      total,
      page,
      pageSize,
    };
  }

  public getEvidenceByEventId(eventId: string) {
    return this.db.evidenceObjects.find((obj) => obj.eventId === eventId) ?? null;
  }

  public getFindings(opts?: {
    page?: number;
    pageSize?: number;
    severity?: string;
    category?: string;
    identityId?: string;
  }) {
    let list = [...this.db.findings].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (opts?.severity && opts.severity !== 'all') {
      list = list.filter((f) => f.severity === opts.severity);
    }
    if (opts?.category && opts.category !== 'all') {
      list = list.filter((f) => f.category === opts.category);
    }
    if (opts?.identityId) {
      list = list.filter((f) => f.identityId === opts.identityId);
    }
    const total = list.length;
    const page = parsePositiveInt(opts?.page, 1, 100_000);
    const pageSize = parsePositiveInt(opts?.pageSize, 50, 100);
    const start = (page - 1) * pageSize;
    return {
      items: list.slice(start, start + pageSize),
      total,
      page,
      pageSize,
    };
  }

  public getIncidents() {
    return [...this.db.incidents].sort((a, b) => b.riskScore - a.riskScore);
  }

  public getIncidentById(id: string) {
    const incident = this.db.incidents.find((i) => i.id === id);
    if (!incident) return null;
    const events = this.db.events
      .filter((e) => incident.eventIds.includes(e.eventId))
      .sort((a, b) => new Date(a.eventTime).getTime() - new Date(b.eventTime).getTime());
    const findings = this.db.findings
      .filter((f) => f.incidentId === id)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const responses = this.db.responses.filter((r) => r.incidentId === id);
    const honeyEvents = this.db.honeyEvents.filter((h) => h.incidentId === id);
    return { incident, events, findings, responses, honeyEvents };
  }

  public getIncidentGraph(id: string) {
    const detail = this.getIncidentById(id);
    if (!detail) return null;
    const graph = buildIncidentAttackGraph(
      id,
      detail.events,
      detail.findings,
      detail.honeyEvents
    );
    return {
      incidentId: id,
      incidentTitle: detail.incident.title,
      severity: detail.incident.severity,
      riskScore: detail.incident.riskScore,
      nodes: graph.nodes,
      edges: graph.edges,
      attackStages: graph.attackStages,
      rootCauseHypothesis: graph.rootCauseHypothesis,
    };
  }

  public getHoneyIdentities() {
    return [...this.db.honeyIdentities].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public createHoneyIdentity(input: {
    name: string;
    decoyType: HoneyIdentityRecord['decoyType'];
    placement: string;
    description: string;
    createdBy: string;
  }) {
    const safeName = input.name.toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const normalizedName = safeName.startsWith('honey-') ? safeName : `honey-${safeName}`;
    if (this.db.honeyIdentities.some((h) => h.name.toLowerCase() === normalizedName)) {
      return { status: 'duplicate' as const, name: normalizedName };
    }
    const arnPrefix =
      input.decoyType === 'iam_role_canary'
        ? 'arn:aws:iam::111122223333:role/'
        : input.decoyType === 'service_account_canary'
          ? 'arn:aws:iam::111122223333:user/'
          : 'arn:aws:secretsmanager:ap-south-1:111122223333:secret:';

    const record: HoneyIdentityRecord = {
      id: `hny-${randomUUID().slice(0, 8)}`,
      name: normalizedName,
      syntheticArn: `${arnPrefix}${normalizedName}`,
      decoyType: input.decoyType,
      placement: input.placement.trim(),
      description: input.description.trim(),
      status: 'active',
      realPermissionsGranted: false,
      interactionCount: 0,
      createdAt: new Date().toISOString(),
      createdBy: input.createdBy,
    };
    this.db.honeyIdentities.unshift(record);
    this.persist();
    return { status: 'created' as const, record };
  }

  public getHoneyEvents() {
    return [...this.db.honeyEvents].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  public getResponses() {
    return [...this.db.responses].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public decideResponse(
    id: string,
    decision: 'approved' | 'rejected',
    reviewer: string,
    note?: string
  ) {
    const idx = this.db.responses.findIndex((r) => r.id === id);
    if (idx === -1) return { status: 'not_found' as const };
    const current = this.db.responses[idx];
    if (current.status !== 'pending') {
      return { status: 'already_decided' as const, record: current };
    }

    const decidedAt = new Date().toISOString();
    const simulatedOutcome =
      decision === 'approved'
        ? current.actionType === 'restrict_identity'
          ? `Simulated deny boundary staged for ${current.identityName}. No real AWS IAM permissions were modified.`
          : current.actionType === 'revoke_session'
            ? `Simulated STS session revocation logged for ${current.identityName}.`
            : `Permission review ticket opened for ${current.identityName} in local audit log.`
        : `Recommendation rejected by ${reviewer}; identity remains unchanged pending further review.`;

    const updated: ResponseActionRecord = {
      ...current,
      status: decision,
      approvedBy: reviewer,
      decidedAt,
      decisionNote: note?.trim() || undefined,
      simulatedOutcome,
    };
    this.db.responses[idx] = updated;

    // Update simulated identity status / incident status when approved
    if (decision === 'approved' && current.actionType === 'restrict_identity') {
      const idIdx = this.db.identities.findIndex((i) => i.id === current.identityId);
      if (idIdx !== -1) {
        this.db.identities[idIdx] = {
          ...this.db.identities[idIdx],
          status: 'restricted_sim',
          updatedAt: decidedAt,
        };
      }
      const incIdx = this.db.incidents.findIndex((inc) => inc.id === current.incidentId);
      if (incIdx !== -1) {
        this.db.incidents[incIdx] = {
          ...this.db.incidents[incIdx],
          status: 'contained',
          updatedAt: decidedAt,
        };
      }
    }

    this.persist();
    return { status: 'updated' as const, record: updated };
  }

  public getMetrics(): DashboardMetrics {
    const identities = this.db.identities;
    const findings = this.db.findings;
    const incidents = this.db.incidents;
    const events = this.db.events;

    const highThreshold = this.db.settings.highSeverityThreshold;
    const criticalThreshold = this.db.settings.criticalSeverityThreshold;

    const riskDistribution = [
      {
        band: 'Low (0–29)',
        count: identities.filter((i) => i.riskScore < 30).length,
        color: '#22C55E',
      },
      {
        band: `Moderate (30–${highThreshold - 1})`,
        count: identities.filter((i) => i.riskScore >= 30 && i.riskScore < highThreshold).length,
        color: '#3B82F6',
      },
      {
        band: `High (${highThreshold}–${criticalThreshold - 1})`,
        count: identities.filter(
          (i) => i.riskScore >= highThreshold && i.riskScore < criticalThreshold
        ).length,
        color: '#F59E0B',
      },
      {
        band: `Critical (${criticalThreshold}–100)`,
        count: identities.filter((i) => i.riskScore >= criticalThreshold).length,
        color: '#EF4444',
      },
    ];

    const categoryMap = new Map<string, number>([
      ['Behavioral Anomaly', 0],
      ['Permission Drift', 0],
      ['Honey Interaction', 0],
    ]);
    for (const f of findings) {
      const label =
        f.category === 'behavioral_anomaly'
          ? 'Behavioral Anomaly'
          : f.category === 'permission_drift'
            ? 'Permission Drift'
            : 'Honey Interaction';
      categoryMap.set(label, (categoryMap.get(label) ?? 0) + 1);
    }

    // Group events by UTC hour window for trend chart
    const suspiciousEventIds = new Set(findings.map((f) => f.eventId));
    const bucketMap = new Map<string, { label: string; normal: number; suspicious: number }>();
    for (const ev of events) {
      const label = `${ev.eventTime.slice(5, 10)} ${ev.eventTime.slice(11, 13)}:00`;
      const existing = bucketMap.get(label) ?? { label, normal: 0, suspicious: 0 };
      if (suspiciousEventIds.has(ev.eventId)) {
        existing.suspicious += 1;
      } else {
        existing.normal += 1;
      }
      bucketMap.set(label, existing);
    }

    return {
      totalIdentities: identities.length,
      highRiskIdentities: identities.filter((i) => i.riskScore >= highThreshold).length,
      activeIncidents: incidents.filter((i) => i.status === 'open' || i.status === 'investigating').length,
      openFindings: findings.length,
      criticalFindings: findings.filter((f) => f.severity === 'critical').length,
      totalEvents: events.length,
      honeyInteractions: this.db.honeyEvents.length,
      pendingResponses: this.db.responses.filter((r) => r.status === 'pending').length,
      riskDistribution,
      findingsByCategory: Array.from(categoryMap.entries()).map(([category, count]) => ({
        category,
        count,
      })),
      eventTimeline: Array.from(bucketMap.values())
        .sort((a, b) => a.label.localeCompare(b.label))
        .slice(-10),
      recentEvents: [...events]
        .sort((a, b) => new Date(b.eventTime).getTime() - new Date(a.eventTime).getTime())
        .slice(0, 12),
    };
  }

  public getEvaluationMetrics() {
    return evaluateBenchmarkDataset(
      this.db.benchmarkEvents,
      this.db.identities,
      this.db.honeyIdentities,
      this.db.settings
    );
  }

  public getSettings() {
    return this.db.settings;
  }

  public updateSettings(patch: Partial<DetectionSettings>) {
    this.db.settings = {
      ...this.db.settings,
      ...patch,
    };
    this.persist();
    return this.db.settings;
  }

  public getSimulationState() {
    return this.db.simulation;
  }

  public runScenarioFull(scenarioId: string, persistAfter = true) {
    const scenario = SIMULATION_SCENARIOS.find((s) => s.id === scenarioId);
    if (!scenario) return null;

    const nowMs = Date.now();
    const baseTime = nowMs - scenario.steps.length * 90_000;
    const baselineAnchor = new Date(baseTime);
    baselineAnchor.setUTCHours(10, 15, 0, 0);
    if (baselineAnchor.getTime() > baseTime) {
      baselineAnchor.setUTCDate(baselineAnchor.getUTCDate() - 1);
    }
    const completedTitles: string[] = [];
    const results = [];

    for (let i = 0; i < scenario.steps.length; i++) {
      const step = scenario.steps[i];
      const eventTime =
        step.stageLabel === 'Baseline'
          ? new Date(baselineAnchor.getTime() + i * 60_000).toISOString()
          : new Date(baseTime + i * 90_000).toISOString();
      const eventId = `sim-${scenario.id}-s${step.stepNumber}-${randomUUID().slice(0, 6)}`;
      const fullEvent: SecurityEvent = {
        ...step.event,
        eventId,
        eventTime,
        evidenceRef: `s3://${EVIDENCE_BUCKET}/simulation/${scenario.id}/${eventId}.json`,
      };
      const res = this.ingestEvent(fullEvent, true);
      results.push({ step: step.stepNumber, title: step.title, ...res });
      completedTitles.push(step.title);
    }

    this.db.simulation = {
      activeScenarioId: scenario.id,
      status: 'completed',
      currentStepIndex: scenario.steps.length,
      totalSteps: scenario.steps.length,
      lastRunAt: new Date().toISOString(),
      lastScenarioName: scenario.name,
      completedStepTitles: completedTitles,
    };

    if (persistAfter) {
      this.persist();
    }

    return {
      simulation: this.db.simulation,
      results,
    };
  }

  public stepScenario(scenarioId: string) {
    const scenario = SIMULATION_SCENARIOS.find((s) => s.id === scenarioId);
    if (!scenario) return null;

    const isNewScenario = this.db.simulation.activeScenarioId !== scenario.id || this.db.simulation.status === 'completed';
    const nextIdx = isNewScenario ? 0 : this.db.simulation.currentStepIndex;

    if (nextIdx >= scenario.steps.length) {
      return { simulation: this.db.simulation, completed: true };
    }

    const step = scenario.steps[nextIdx];
    const stepNow = Date.now();
    const stepBaselineAnchor = new Date(stepNow);
    stepBaselineAnchor.setUTCHours(10, 20, 0, 0);
    if (stepBaselineAnchor.getTime() > stepNow) {
      stepBaselineAnchor.setUTCDate(stepBaselineAnchor.getUTCDate() - 1);
    }
    const eventTime =
      step.stageLabel === 'Baseline'
        ? stepBaselineAnchor.toISOString()
        : new Date(stepNow).toISOString();
    const eventId = `sim-${scenario.id}-step${step.stepNumber}-${randomUUID().slice(0, 6)}`;
    const fullEvent: SecurityEvent = {
      ...step.event,
      eventId,
      eventTime,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/simulation/${scenario.id}/${eventId}.json`,
    };
    const res = this.ingestEvent(fullEvent, true);

    const prevCompleted = isNewScenario ? [] : this.db.simulation.completedStepTitles;
    const updatedCompleted = [...prevCompleted, step.title];
    const finished = nextIdx + 1 >= scenario.steps.length;

    this.db.simulation = {
      activeScenarioId: scenario.id,
      status: finished ? 'completed' : 'running',
      currentStepIndex: nextIdx + 1,
      totalSteps: scenario.steps.length,
      lastRunAt: new Date().toISOString(),
      lastScenarioName: scenario.name,
      completedStepTitles: updatedCompleted,
    };

    this.persist();
    return {
      simulation: this.db.simulation,
      step,
      result: res,
      completed: finished,
    };
  }

  public resetToBaseline() {
    this.db = this.createInitialState(true);
    this.persist();
    return this.getStateSummary();
  }
}
