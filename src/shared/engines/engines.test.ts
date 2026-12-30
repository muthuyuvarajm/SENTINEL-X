import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBaselineFromEvents,
  computeSafeZScore,
  evaluateIdentityBehavior,
  normalizeResourcePattern,
  severityFromScore,
  updateIdentityBaseline,
} from './identityDna.ts';
import { evaluatePermissionDrift } from './permissionDrift.ts';
import { calculateExplainableRisk } from './riskEngine.ts';
import { buildIncidentAttackGraph } from './correlationEngine.ts';
import { processSecurityEvent } from './detectionPipeline.ts';
import { evaluateBenchmarkDataset } from './evaluation.ts';
import type {
  DetectionSettings,
  HoneyIdentityRecord,
  IdentityRecord,
  SecurityEvent,
} from '../types.ts';

const DEFAULT_SETTINGS: DetectionSettings = {
  zScoreThreshold: 2.0,
  correlationWindowMinutes: 60,
  offHoursRiskBonus: 18,
  highSeverityThreshold: 50,
  criticalSeverityThreshold: 75,
  decoyAutoEscalateMinScore: 72,
  autoRecommendContainment: true,
  dataSourceMode: 'local_synthetic',
  bedrockEnabled: false,
  retentionDays: 30,
};

function makeSampleIdentity(): IdentityRecord {
  const baselineEvents: SecurityEvent[] = [0, 1, 2, 3, 4].map((day) => ({
    eventId: `base-${day}`,
    eventTime: `2026-12-2${day}T10:00:00.000Z`,
    identityId: 'id-pay',
    identityArn: 'arn:aws:iam::111122223333:role/payment-service-role',
    identityName: 'payment-service-role',
    eventSource: 's3.amazonaws.com',
    eventName: 'GetObject',
    awsRegion: 'ap-south-1',
    sourceIp: '10.0.10.14',
    userAgent: 'aws-sdk-js/3.x',
    resources: ['arn:aws:s3:::payments-approved-data/*'],
    outcome: 'success',
    evidenceRef: `s3://sentinel-x-evidence-sim/base-${day}.json`,
    origin: 'synthetic_baseline',
  }));
  const perms = ['s3:GetObject'];
  const baseline = buildBaselineFromEvents(baselineEvents, perms, 1);

  return {
    id: 'id-pay',
    name: 'payment-service-role',
    arn: 'arn:aws:iam::111122223333:role/payment-service-role',
    type: 'iam_role',
    environment: 'production-sim',
    accountId: '111122223333',
    ownerTeam: 'Payments Platform',
    criticality: 'critical',
    currentPermissions: perms,
    currentBaselineVersion: 1,
    baseline,
    baselineHistory: [baseline],
    riskScore: 10,
    severity: 'low',
    lastActivityAt: '2026-12-24T10:00:00.000Z',
    eventCount: 5,
    openFindingCount: 0,
    status: 'healthy',
    isSimulated: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-24T10:00:00.000Z',
  };
}

function makeHoney(): HoneyIdentityRecord {
  return {
    id: 'hny-1',
    name: 'honey-prod-treasury-admin',
    syntheticArn: 'arn:aws:iam::111122223333:role/honey-prod-treasury-admin',
    decoyType: 'iam_role_canary',
    placement: 'IAM Role Listing',
    description: 'Synthetic canary role with zero permissions',
    status: 'active',
    realPermissionsGranted: false,
    interactionCount: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    createdBy: 'analyst@sentinelx.local',
  };
}

test('computeSafeZScore handles insufficient samples and zero variance safely', () => {
  const lowSample = computeSafeZScore(10, 2, 1, 2);
  assert.equal(lowSample.usedFallback, true);
  assert.ok(Number.isFinite(lowSample.zScore));

  const zeroVarMatch = computeSafeZScore(3, 3, 0, 10);
  assert.equal(zeroVarMatch.usedFallback, true);
  assert.equal(zeroVarMatch.zScore, 0);

  const zeroVarDiff = computeSafeZScore(12, 3, 0, 10);
  assert.equal(zeroVarDiff.usedFallback, true);
  assert.ok(zeroVarDiff.zScore >= 1.5);

  const standard = computeSafeZScore(10, 2, 2, 15);
  assert.equal(standard.usedFallback, false);
  assert.equal(standard.zScore, 4);
});

test('normal baseline activity is not flagged as anomalous', () => {
  const id = makeSampleIdentity();
  const ev: SecurityEvent = {
    eventId: 'ev-normal',
    eventTime: '2026-12-29T10:15:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 's3.amazonaws.com',
    eventName: 'GetObject',
    awsRegion: 'ap-south-1',
    sourceIp: '10.0.10.14',
    userAgent: 'aws-sdk-js/3.x',
    resources: ['arn:aws:s3:::payments-approved-data/orders-2026.csv'],
    outcome: 'success',
    evidenceRef: 's3://sentinel-x-evidence-sim/ev-normal.json',
    origin: 'synthetic_ingest',
  };
  const evalRes = evaluateIdentityBehavior(id, ev, 1, DEFAULT_SETTINGS);
  assert.equal(evalRes.isAnomaly, false);
  assert.equal(evalRes.anomalyScore, 0);
});

test('behavioral anomaly detects off-hours novel action, region, IP and sensitive resource', () => {
  const id = makeSampleIdentity();
  const ev: SecurityEvent = {
    eventId: 'ev-anom',
    eventTime: '2026-12-29T03:40:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'secretsmanager.amazonaws.com',
    eventName: 'GetSecretValue',
    awsRegion: 'eu-central-1',
    sourceIp: '185.220.101.42',
    userAgent: 'python-requests/2.31',
    resources: ['arn:aws:secretsmanager:eu-central-1:111122223333:secret:prod-ledger-key'],
    outcome: 'success',
    sensitiveResource: true,
    evidenceRef: 's3://sentinel-x-evidence-sim/ev-anom.json',
    origin: 'synthetic_simulation',
  };
  const evalRes = evaluateIdentityBehavior(id, ev, 8, DEFAULT_SETTINGS);
  assert.equal(evalRes.isAnomaly, true);
  assert.ok(evalRes.anomalyScore >= 75);
  assert.equal(evalRes.offHours, true);
  assert.equal(evalRes.novelAction, true);
  assert.equal(evalRes.novelRegion, true);
});

test('permission drift detects wildcard IAM escalation', () => {
  const id = makeSampleIdentity();
  const ev: SecurityEvent = {
    eventId: 'ev-drift',
    eventTime: '2026-12-29T03:42:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'iam.amazonaws.com',
    eventName: 'PutRolePolicy',
    awsRegion: 'us-east-1',
    sourceIp: '198.51.100.24',
    userAgent: 'aws-cli/2.15',
    resources: [id.arn],
    permissionsDelta: {
      added: ['iam:*', '*'],
      policyName: 'inline-temp-override',
      previousState: ['s3:GetObject'],
      currentState: ['s3:GetObject', 'iam:*', '*'],
    },
    outcome: 'success',
    evidenceRef: 's3://sentinel-x-evidence-sim/ev-drift.json',
    origin: 'synthetic_simulation',
  };
  const drift = evaluatePermissionDrift(id, ev);
  assert.equal(drift.hasDrift, true);
  assert.ok(drift.driftScore >= 90);
  assert.equal(drift.findings[0].severity, 'critical');
});

test('explainable risk formula matches exact weights and applies decoy floor override', () => {
  const risk = calculateExplainableRisk({
    behavioralScore: 80, // 24
    permissionDriftScore: 60, // 15
    attackPathScore: 50, // 10
    deceptionScore: 0, // 0
    contextualScore: 90, // 9
    decoyConfirmed: false,
    evidenceRefs: ['s3://sim/1'],
    behavioralRationale: 'test',
    permissionRationale: 'test',
    attackPathRationale: 'test',
    deceptionRationale: 'test',
    contextualRationale: 'test',
    sampleCount: 12,
    identityName: 'payment-service-role',
  });
  assert.equal(risk.score, 58); // 24 + 15 + 10 + 0 + 9
  assert.equal(risk.severity, 'high');
  assert.equal(risk.decoyOverrideTriggered, false);

  const decoyRisk = calculateExplainableRisk(
    {
      behavioralScore: 10,
      permissionDriftScore: 0,
      attackPathScore: 20,
      deceptionScore: 95,
      contextualScore: 30,
      decoyConfirmed: true,
      evidenceRefs: ['s3://sim/decoy'],
      behavioralRationale: 'low',
      permissionRationale: 'none',
      attackPathRationale: 'single hit',
      deceptionRationale: 'confirmed decoy',
      contextualRationale: 'low',
      sampleCount: 12,
      identityName: 'inventory-read-role',
    },
    DEFAULT_SETTINGS
  );
  assert.ok(decoyRisk.score >= 72);
  assert.equal(decoyRisk.decoyOverrideTriggered, true);
  assert.equal(severityFromScore(decoyRisk.score), 'high');
});

test('pipeline detects duplicate idempotency, correlates multi-step attack, and triggers decoy response', () => {
  const id = makeSampleIdentity();
  const honey = makeHoney();

  const ev1: SecurityEvent = {
    eventId: 'evt-step-1',
    eventTime: '2026-12-29T03:40:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'sts.amazonaws.com',
    eventName: 'AssumeRole',
    awsRegion: 'us-east-1',
    sourceIp: '198.51.100.77',
    userAgent: 'aws-cli/2.15',
    resources: ['arn:aws:iam::111122223333:role/prod-admin-override'],
    permissionsDelta: { targetRole: 'arn:aws:iam::111122223333:role/prod-admin-override' },
    outcome: 'success',
    evidenceRef: 's3://sentinel-x-evidence-sim/evt-step-1.json',
    origin: 'synthetic_simulation',
  };

  const out1 = processSecurityEvent(ev1, {
    identities: [id],
    existingEvents: [],
    findings: [],
    incidents: [],
    honeyIdentities: [honey],
    honeyEvents: [],
    responses: [],
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(out1.duplicate, false);
  assert.ok(out1.createdOrUpdatedIncident);

  // Duplicate event check
  const dup = processSecurityEvent(ev1, {
    identities: [id],
    existingEvents: [ev1],
    findings: out1.newFindings,
    incidents: [out1.createdOrUpdatedIncident!],
    honeyIdentities: [honey],
    honeyEvents: [],
    responses: out1.newResponses,
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(dup.duplicate, true);

  // Step 2: Decoy access correlated into same incident
  const ev2: SecurityEvent = {
    eventId: 'evt-step-2',
    eventTime: '2026-12-29T03:44:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'sts.amazonaws.com',
    eventName: 'AssumeRole',
    awsRegion: 'us-east-1',
    sourceIp: '198.51.100.77',
    userAgent: 'aws-cli/2.15',
    resources: [honey.syntheticArn],
    outcome: 'denied',
    sensitiveResource: true,
    evidenceRef: 's3://sentinel-x-evidence-sim/evt-step-2.json',
    origin: 'synthetic_simulation',
  };

  const out2 = processSecurityEvent(ev2, {
    identities: [out1.identityUpdated!],
    existingEvents: [ev1],
    findings: out1.newFindings,
    incidents: [out1.createdOrUpdatedIncident!],
    honeyIdentities: [honey],
    honeyEvents: [],
    responses: out1.newResponses,
    settings: DEFAULT_SETTINGS,
  });

  assert.ok(out2.newHoneyEvent);
  assert.equal(out2.updatedHoneyIdentity?.status, 'triggered');
  assert.equal(out2.createdOrUpdatedIncident?.id, out1.createdOrUpdatedIncident?.id);
  assert.ok(out2.createdOrUpdatedIncident!.riskScore >= 75);
  assert.ok(out2.newResponses.some((r) => r.actionType === 'revoke_session'));

  const graph = buildIncidentAttackGraph(
    out2.createdOrUpdatedIncident!.id,
    [ev1, ev2],
    [...out1.newFindings, ...out2.newFindings],
    [out2.newHoneyEvent!]
  );
  assert.ok(graph.edges.some((e) => e.confidence === 'observed'));
  assert.ok(graph.edges.some((e) => e.confidence === 'inferred'));
});

test('benchmark evaluation computes real confusion matrix metrics with no NaN', () => {
  const id = makeSampleIdentity();
  const honey = makeHoney();
  const dataset: SecurityEvent[] = [
    {
      eventId: 'bm-1',
      eventTime: '2026-12-29T10:00:00.000Z',
      identityId: id.id,
      identityArn: id.arn,
      identityName: id.name,
      eventSource: 's3.amazonaws.com',
      eventName: 'GetObject',
      awsRegion: 'ap-south-1',
      sourceIp: '10.0.10.14',
      userAgent: 'aws-sdk-js/3.x',
      resources: ['arn:aws:s3:::payments-approved-data/file1.csv'],
      outcome: 'success',
      evidenceRef: 's3://sim/bm-1.json',
      origin: 'synthetic_benchmark',
      expectedMalicious: false,
    },
    {
      eventId: 'bm-2',
      eventTime: '2026-12-29T03:00:00.000Z',
      identityId: id.id,
      identityArn: id.arn,
      identityName: id.name,
      eventSource: 'iam.amazonaws.com',
      eventName: 'PutRolePolicy',
      awsRegion: 'eu-central-1',
      sourceIp: '198.51.100.88',
      userAgent: 'aws-cli/2.15',
      resources: [id.arn],
      permissionsDelta: { added: ['*'] },
      outcome: 'success',
      evidenceRef: 's3://sim/bm-2.json',
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
  ];
  const metrics = evaluateBenchmarkDataset(dataset, [id], [honey], DEFAULT_SETTINGS);
  assert.equal(metrics.datasetSize, 2);
  assert.equal(metrics.truePositives, 1);
  assert.equal(metrics.trueNegatives, 1);
  assert.equal(metrics.precision, 100);
  assert.equal(metrics.recall, 100);
});

test('S3 object ARNs normalize to bucket prefix so sibling objects do not false-alert', () => {
  assert.equal(
    normalizeResourcePattern('arn:aws:s3:::payments-approved-data/2026/12/ledger.parquet'),
    'arn:aws:s3:::payments-approved-data/*'
  );
  assert.equal(
    normalizeResourcePattern('arn:aws:iam::111122223333:role/payment-service-role'),
    'arn:aws:iam::111122223333:role/payment-service-role'
  );

  const baselineEvents: SecurityEvent[] = [0, 1, 2].map((day) => ({
    eventId: `s3-base-${day}`,
    eventTime: `2026-12-2${day}T10:00:00.000Z`,
    identityId: 'id-pay',
    identityArn: 'arn:aws:iam::111122223333:role/payment-service-role',
    identityName: 'payment-service-role',
    eventSource: 's3.amazonaws.com',
    eventName: 'GetObject',
    awsRegion: 'ap-south-1',
    sourceIp: '10.0.10.14',
    userAgent: 'aws-sdk-js/3.x',
    resources: [`arn:aws:s3:::payments-approved-data/day-${day}.csv`],
    outcome: 'success',
    evidenceRef: `s3://sim/s3-base-${day}.json`,
    origin: 'synthetic_baseline',
  }));
  const baseline = buildBaselineFromEvents(baselineEvents, ['s3:GetObject'], 1);
  assert.ok(baseline.allowedResources.includes('arn:aws:s3:::payments-approved-data/*'));

  const id: IdentityRecord = {
    ...makeSampleIdentity(),
    baseline,
    baselineHistory: [baseline],
  };
  const siblingEvent: SecurityEvent = {
    ...baselineEvents[0],
    eventId: 's3-sibling',
    eventTime: '2026-12-29T10:05:00.000Z',
    resources: ['arn:aws:s3:::payments-approved-data/day-99-new-file.csv'],
  };
  const res = evaluateIdentityBehavior(id, siblingEvent, 1, DEFAULT_SETTINGS);
  assert.equal(res.novelResource, false);
  assert.equal(res.anomalyScore, 0);
  assert.equal(res.isAnomaly, false);
});

test('honey identity matching avoids substring collisions and isolates stale hits across incidents', () => {
  const id = makeSampleIdentity();
  const shortHoney: HoneyIdentityRecord = {
    ...makeHoney(),
    id: 'hny-short',
    name: 'honey-pay',
    syntheticArn: 'arn:aws:iam::111122223333:role/honey-pay',
  };

  const nonMatchingEvent: SecurityEvent = {
    eventId: 'evt-substring-check',
    eventTime: '2026-12-29T03:40:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'sts.amazonaws.com',
    eventName: 'AssumeRole',
    awsRegion: 'us-east-1',
    sourceIp: '198.51.100.77',
    userAgent: 'aws-cli/2.15',
    resources: ['arn:aws:iam::111122223333:role/honey-payment-v2'],
    outcome: 'denied',
    evidenceRef: 's3://sim/evt-substring-check.json',
    origin: 'synthetic_ingest',
  };

  const staleHoneyEvent = {
    id: 'hnyev-old',
    honeyIdentityId: shortHoney.id,
    honeyIdentityName: shortHoney.name,
    eventId: 'evt-ancient-hit',
    incidentId: 'inc-closed-old',
    actorIdentityId: id.id,
    actorIdentityName: id.name,
    action: 'AssumeRole',
    sourceIp: '198.51.100.1',
    awsRegion: 'us-east-1',
    findingId: 'fnd-old',
    severity: 'critical' as const,
    evidenceRef: 's3://sim/old.json',
    timestamp: '2026-12-01T00:00:00.000Z',
  };

  const out = processSecurityEvent(nonMatchingEvent, {
    identities: [id],
    existingEvents: [],
    findings: [],
    incidents: [],
    honeyIdentities: [shortHoney],
    honeyEvents: [staleHoneyEvent],
    responses: [],
    settings: DEFAULT_SETTINGS,
  });

  assert.equal(out.newHoneyEvent, undefined);
  assert.equal(out.createdOrUpdatedIncident?.riskAssessment.decoyOverrideTriggered, false);
  const deceptionFactor = out.createdOrUpdatedIncident?.riskAssessment.factors.find(
    (f) => f.key === 'D'
  );
  assert.equal(deceptionFactor?.rawScore, 0);
});

test('updateIdentityBaseline preserves approved permissions unless explicitly approved', () => {
  const driftedId: IdentityRecord = {
    ...makeSampleIdentity(),
    currentPermissions: ['s3:GetObject', 'iam:*'],
  };
  const cleanEvent: SecurityEvent = {
    eventId: 'clean-1',
    eventTime: '2026-12-29T10:10:00.000Z',
    identityId: driftedId.id,
    identityArn: driftedId.arn,
    identityName: driftedId.name,
    eventSource: 's3.amazonaws.com',
    eventName: 'GetObject',
    awsRegion: 'ap-south-1',
    sourceIp: '10.0.10.14',
    userAgent: 'aws-sdk-js/3.x',
    resources: ['arn:aws:s3:::payments-approved-data/ok.csv'],
    outcome: 'success',
    evidenceRef: 's3://sim/clean-1.json',
    origin: 'synthetic_baseline',
  };

  const guarded = updateIdentityBaseline(driftedId, [cleanEvent], 'guarded rebuild');
  assert.equal(guarded.currentBaselineVersion, 2);
  assert.deepEqual(guarded.baseline.baselinePermissions, ['s3:GetObject']);
  assert.equal(guarded.baselineHistory.length, 2);

  const approved = updateIdentityBaseline(driftedId, [cleanEvent], 'explicit approval', {
    approveCurrentPermissions: true,
  });
  assert.deepEqual(approved.baseline.baselinePermissions, ['iam:*', 's3:GetObject']);
});

test('permission drift normalizes whitespace and deduplicates added permissions', () => {
  const id = makeSampleIdentity();
  const ev: SecurityEvent = {
    eventId: 'ev-drift-ws',
    eventTime: '2026-12-29T03:45:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'iam.amazonaws.com',
    eventName: 'PutRolePolicy',
    awsRegion: 'us-east-1',
    sourceIp: '198.51.100.24',
    userAgent: 'aws-cli/2.15',
    resources: [id.arn],
    permissionsDelta: {
      added: ['  iam:* ', 'iam:*', ' s3:GetObject ', ''],
    },
    outcome: 'success',
    evidenceRef: 's3://sim/ev-drift-ws.json',
    origin: 'synthetic_ingest',
  };
  const drift = evaluatePermissionDrift(id, ev);
  assert.deepEqual(drift.addedPermissions, ['iam:*']);
});

test('custom severityThresholds and incident-level contextualScore are respected', () => {
  const customSettings: DetectionSettings = {
    ...DEFAULT_SETTINGS,
    highSeverityThreshold: 40,
    criticalSeverityThreshold: 65,
  };
  assert.equal(severityFromScore(42, { high: 40, critical: 65 }), 'high');
  assert.equal(severityFromScore(66, { high: 40, critical: 65 }), 'critical');

  const id = makeSampleIdentity();
  const evSensitive: SecurityEvent = {
    eventId: 'ctx-1',
    eventTime: '2026-12-29T03:40:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'secretsmanager.amazonaws.com',
    eventName: 'GetSecretValue',
    awsRegion: 'eu-central-1',
    sourceIp: '185.220.101.42',
    userAgent: 'python-requests/2.31',
    resources: ['arn:aws:secretsmanager:eu-central-1:111122223333:secret:prod-key'],
    outcome: 'success',
    sensitiveResource: true,
    evidenceRef: 's3://sim/ctx-1.json',
    origin: 'synthetic_ingest',
  };
  const out1 = processSecurityEvent(evSensitive, {
    identities: [id],
    existingEvents: [],
    findings: [],
    incidents: [],
    honeyIdentities: [],
    honeyEvents: [],
    responses: [],
    settings: customSettings,
  });

  const evFollowupNonSensitive: SecurityEvent = {
    eventId: 'ctx-2',
    eventTime: '2026-12-29T03:42:00.000Z',
    identityId: id.id,
    identityArn: id.arn,
    identityName: id.name,
    eventSource: 'sts.amazonaws.com',
    eventName: 'AssumeRole',
    awsRegion: 'eu-central-1',
    sourceIp: '185.220.101.42',
    userAgent: 'python-requests/2.31',
    resources: ['arn:aws:iam::111122223333:role/other-role'],
    outcome: 'denied',
    sensitiveResource: false,
    evidenceRef: 's3://sim/ctx-2.json',
    origin: 'synthetic_ingest',
  };
  const out2 = processSecurityEvent(evFollowupNonSensitive, {
    identities: [out1.identityUpdated!],
    existingEvents: [evSensitive],
    findings: out1.newFindings,
    incidents: [out1.createdOrUpdatedIncident!],
    honeyIdentities: [],
    honeyEvents: [],
    responses: out1.newResponses,
    settings: customSettings,
  });

  const contextualFactor = out2.createdOrUpdatedIncident?.riskAssessment.factors.find(
    (f) => f.key === 'C'
  );
  assert.equal(contextualFactor?.rawScore, 100);
  assert.match(contextualFactor?.rationale ?? '', /targeting sensitive data/);
  const score = out2.createdOrUpdatedIncident!.riskScore;
  assert.equal(
    out2.createdOrUpdatedIncident?.severity,
    severityFromScore(score, { high: 40, critical: 65 })
  );
  if (score >= 65 && score < 75) {
    assert.equal(out2.createdOrUpdatedIncident?.severity, 'critical');
  }
});
