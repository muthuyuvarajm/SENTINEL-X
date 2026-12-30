import type {
  DetectionSettings,
  FindingRecord,
  HoneyIdentityRecord,
  HoneyInteractionEvent,
  IdentityRecord,
  IncidentRecord,
  ResponseActionRecord,
  SecurityEvent,
} from '../types.ts';
import { randomUUID } from 'node:crypto';
import { evaluateIdentityBehavior, severityFromScore } from './identityDna.ts';
import { evaluatePermissionDrift } from './permissionDrift.ts';
import { buildIncidentAttackGraph, deriveIncidentStatusFromRisk } from './correlationEngine.ts';
import { calculateExplainableRisk } from './riskEngine.ts';

export interface PipelineContext {
  identities: IdentityRecord[];
  existingEvents: SecurityEvent[];
  findings: FindingRecord[];
  incidents: IncidentRecord[];
  honeyIdentities: HoneyIdentityRecord[];
  honeyEvents: HoneyInteractionEvent[];
  responses: ResponseActionRecord[];
  settings: DetectionSettings;
}

export interface PipelineOutput {
  duplicate: boolean;
  identityUpdated?: IdentityRecord;
  newFindings: FindingRecord[];
  newHoneyEvent?: HoneyInteractionEvent;
  updatedHoneyIdentity?: HoneyIdentityRecord;
  createdOrUpdatedIncident?: IncidentRecord;
  newResponses: ResponseActionRecord[];
  latencyMs: number;
}

const CRITICALITY_SCORE: Record<IdentityRecord['criticality'], number> = {
  low: 20,
  medium: 45,
  high: 72,
  critical: 92,
};

export function processSecurityEvent(
  event: SecurityEvent,
  ctx: PipelineContext
): PipelineOutput {
  const start = performance.now();

  // Idempotency check
  if (ctx.existingEvents.some((e) => e.eventId === event.eventId)) {
    return {
      duplicate: true,
      newFindings: [],
      newResponses: [],
      latencyMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  const identity = ctx.identities.find((id) => id.id === event.identityId);
  if (!identity) {
    return {
      duplicate: false,
      newFindings: [],
      newResponses: [],
      latencyMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  const windowMs = ctx.settings.correlationWindowMinutes * 60_000;
  const eventMs = new Date(event.eventTime).getTime();

  const recentIdentityEvents = ctx.existingEvents.filter(
    (e) =>
      e.identityId === identity.id &&
      Math.abs(eventMs - new Date(e.eventTime).getTime()) <= windowMs
  );

  // Module 1: Identity DNA Behavioral Evaluation
  const behavior = evaluateIdentityBehavior(
    identity,
    event,
    recentIdentityEvents.length + 1,
    ctx.settings
  );

  const severityThresholds = {
    high: ctx.settings.highSeverityThreshold,
    critical: ctx.settings.criticalSeverityThreshold,
  };

  const newFindings: FindingRecord[] = [];
  if (behavior.isAnomaly) {
    newFindings.push({
      id: `fnd-${randomUUID().slice(0, 8)}`,
      category: 'behavioral_anomaly',
      identityId: identity.id,
      identityName: identity.name,
      eventId: event.eventId,
      title: `Behavioral deviation detected for ${identity.name}`,
      description:
        behavior.reasons.join('. ') +
        ` (Z-score: ${behavior.zScore}${behavior.zScoreFallback ? ', safe fallback applied' : ''}).`,
      severity: severityFromScore(behavior.anomalyScore, severityThresholds),
      riskScore: behavior.anomalyScore,
      zScore: behavior.zScore,
      evidenceRef: event.evidenceRef,
      recommendedSteps: [
        `Inspect Identity DNA baseline v${identity.currentBaselineVersion} for ${identity.name}.`,
        'Validate whether source IP, region, and API operation align with scheduled workloads.',
      ],
      confidence: behavior.confidence,
      dataQualityNote: behavior.dataQualityNote,
      createdAt: event.eventTime,
      isSimulated: true,
    });
  }

  // Module 2: Permission Drift Engine
  const drift = evaluatePermissionDrift(identity, event);
  newFindings.push(...drift.findings);

  // Module 3: Honey Identity Deception Engine (exact ARN or terminal segment match — avoids substring collisions)
  const matchedHoney = ctx.honeyIdentities.find(
    (h) =>
      h.status !== 'paused' &&
      event.resources.some((res) => {
        const lowerRes = res.trim().toLowerCase();
        const lowerArn = h.syntheticArn.trim().toLowerCase();
        const lowerName = h.name.trim().toLowerCase();
        if (lowerRes === lowerArn) return true;
        const segments = lowerRes.split(/[:/]/);
        return segments.includes(lowerName);
      })
  );

  let newHoneyEvent: HoneyInteractionEvent | undefined;
  let updatedHoneyIdentity: HoneyIdentityRecord | undefined;
  let deceptionScore = 0;

  if (matchedHoney) {
    deceptionScore = 95;
    const honeyFinding: FindingRecord = {
      id: `fnd-${randomUUID().slice(0, 8)}`,
      category: 'honey_interaction',
      identityId: identity.id,
      identityName: identity.name,
      eventId: event.eventId,
      title: `Synthetic honey identity '${matchedHoney.name}' accessed by ${identity.name}`,
      description: `Controlled decoy credential/identifier (${matchedHoney.syntheticArn}) carries zero real privileges. Interaction from ${event.sourceIp} in ${event.awsRegion} via ${event.eventName} independently triggered a high-priority alert.`,
      severity: 'critical',
      riskScore: 95,
      evidenceRef: event.evidenceRef,
      recommendedSteps: [
        `Immediately inspect recent sessions and permissions for ${identity.name}.`,
        'Review ShadowTrace attack graph to determine whether lateral movement preceded the decoy hit.',
        'Approve simulated containment only after verifying blast radius.',
      ],
      confidence: 'high',
      createdAt: event.eventTime,
      isSimulated: true,
    };
    newFindings.push(honeyFinding);

    newHoneyEvent = {
      id: `hnyev-${randomUUID().slice(0, 8)}`,
      honeyIdentityId: matchedHoney.id,
      honeyIdentityName: matchedHoney.name,
      eventId: event.eventId,
      actorIdentityId: identity.id,
      actorIdentityName: identity.name,
      action: event.eventName,
      sourceIp: event.sourceIp,
      awsRegion: event.awsRegion,
      findingId: honeyFinding.id,
      severity: 'critical',
      evidenceRef: event.evidenceRef,
      timestamp: event.eventTime,
    };

    updatedHoneyIdentity = {
      ...matchedHoney,
      status: 'triggered',
      interactionCount: matchedHoney.interactionCount + 1,
      lastInteractionAt: event.eventTime,
    };
  }

  // Update permissions state on identity if drift added new ones
  const nextPermissions =
    drift.addedPermissions.length > 0
      ? Array.from(new Set([...identity.currentPermissions, ...drift.addedPermissions]))
      : identity.currentPermissions;

  // Correlate into incident if there is any high-signal finding
  let createdOrUpdatedIncident: IncidentRecord | undefined;
  const newResponses: ResponseActionRecord[] = [];
  const shouldCorrelate =
    newFindings.some((f) => f.riskScore >= 40) || Boolean(matchedHoney);

  if (shouldCorrelate) {
    // Find existing open/investigating incident for this identity inside the correlation window
    const existingIncident = ctx.incidents.find(
      (inc) =>
        inc.primaryIdentityId === identity.id &&
        (inc.status === 'open' || inc.status === 'investigating') &&
        Math.abs(eventMs - new Date(inc.updatedAt).getTime()) <= windowMs * 2
    );

    const incidentId = existingIncident?.id ?? `inc-${randomUUID().slice(0, 8)}`;

    const correlatedEventIds = Array.from(
      new Set([...(existingIncident?.eventIds ?? []), event.eventId])
    );
    const allEvents = [...ctx.existingEvents, event];
    const incidentEvents = allEvents.filter((e) => correlatedEventIds.includes(e.eventId));

    const allFindings = [...ctx.findings, ...newFindings];
    const incidentFindings = allFindings.filter(
      (f) => f.incidentId === incidentId || newFindings.some((nf) => nf.id === f.id)
    );

    // Attach incidentId to new findings
    for (const nf of newFindings) {
      nf.incidentId = incidentId;
    }
    if (newHoneyEvent) {
      newHoneyEvent.incidentId = incidentId;
    }

    const allHoneyEvents = newHoneyEvent ? [...ctx.honeyEvents, newHoneyEvent] : ctx.honeyEvents;
    // Scope strictly to this incident's correlated events so unrelated historical decoy hits do not leak into new incidents
    const relevantHoney = allHoneyEvents.filter((h) => correlatedEventIds.includes(h.eventId));

    const hasSensitiveInIncident = incidentEvents.some((e) => Boolean(e.sensitiveResource));
    const contextualScore = Math.min(
      100,
      CRITICALITY_SCORE[identity.criticality] + (hasSensitiveInIncident ? 18 : 0)
    );

    // Module 4: ShadowTrace Graph Reconstruction
    const graph = buildIncidentAttackGraph(incidentId, incidentEvents, incidentFindings, relevantHoney);

    const maxBehavior = Math.max(
      behavior.anomalyScore,
      ...incidentFindings
        .filter((f) => f.category === 'behavioral_anomaly')
        .map((f) => f.riskScore),
      0
    );
    const maxDrift = Math.max(
      drift.driftScore,
      ...incidentFindings
        .filter((f) => f.category === 'permission_drift')
        .map((f) => f.riskScore),
      0
    );
    const maxDeception = Math.max(
      deceptionScore,
      relevantHoney.length > 0 ? 95 : 0
    );

    // Module 5: Explainable Risk Calculation
    const assessment = calculateExplainableRisk(
      {
        behavioralScore: maxBehavior,
        permissionDriftScore: maxDrift,
        attackPathScore: graph.attackPathScore,
        deceptionScore: maxDeception,
        contextualScore,
        decoyConfirmed: relevantHoney.length > 0,
        evidenceRefs: incidentEvents.map((e) => e.evidenceRef),
        behavioralRationale:
          maxBehavior > 0
            ? `Deviation score ${maxBehavior}/100 from baseline v${identity.currentBaselineVersion} (Z=${behavior.zScore}).`
            : 'No significant behavioral deviation observed yet.',
        permissionRationale:
          maxDrift > 0
            ? `Detected IAM drift/unusual assumption scored at ${maxDrift}/100.`
            : 'Permissions match baseline v' + identity.currentBaselineVersion + '.',
        attackPathRationale: `Correlated ${incidentEvents.length} event(s) across ${graph.attackStages.length} stage(s): ${graph.attackStages.join(', ')}.`,
        deceptionRationale:
          relevantHoney.length > 0
            ? `Confirmed ${relevantHoney.length} synthetic honey identity interaction(s).`
            : 'No decoy identity interaction detected.',
        contextualRationale: `Identity criticality is '${identity.criticality}'${hasSensitiveInIncident ? ' targeting sensitive data.' : '.'}`,
        sampleCount: identity.baseline.sampleCount,
        hasZeroVarianceFallback: behavior.zScoreFallback,
        identityName: identity.name,
      },
      ctx.settings
    );

    const resources = Array.from(
      new Set(incidentEvents.flatMap((e) => e.resources))
    );

    createdOrUpdatedIncident = {
      id: incidentId,
      title:
        relevantHoney.length > 0
          ? `Deception & Privilege Threat on ${identity.name}`
          : maxDrift >= 60
            ? `Permission Escalation Path on ${identity.name}`
            : `Anomalous Identity Activity on ${identity.name}`,
      summary: `${identity.name} triggered ${incidentFindings.length} correlated finding(s) across ${incidentEvents.length} event(s) in ${event.awsRegion}. Stages: ${graph.attackStages.join(' → ')}.`,
      status: existingIncident?.status ?? deriveIncidentStatusFromRisk(assessment.score, severityThresholds.high),
      primaryIdentityId: identity.id,
      primaryIdentityName: identity.name,
      involvedIdentityIds: Array.from(new Set(incidentEvents.map((e) => e.identityId))),
      involvedResources: resources,
      eventIds: correlatedEventIds,
      findingIds: incidentFindings.map((f) => f.id),
      riskScore: assessment.score,
      severity: assessment.severity,
      riskAssessment: assessment,
      rootCauseHypothesis: graph.rootCauseHypothesis,
      attackStages: graph.attackStages,
      evidenceRefs: assessment.evidenceRefs,
      explanationSource: 'deterministic_engine',
      createdAt: existingIncident?.createdAt ?? event.eventTime,
      updatedAt: event.eventTime,
      isSimulated: true,
    };

    // Module 6: Safe Response Engine (human-approved simulation only)
    if (ctx.settings.autoRecommendContainment && assessment.score >= 50) {
      const hasPendingRestrict = ctx.responses.some(
        (r) =>
          r.incidentId === incidentId &&
          r.actionType === 'restrict_identity' &&
          r.status === 'pending'
      );
      if (!hasPendingRestrict && assessment.score >= 60) {
        newResponses.push({
          id: `rsp-${randomUUID().slice(0, 8)}`,
          incidentId,
          incidentTitle: createdOrUpdatedIncident.title,
          identityId: identity.id,
          identityName: identity.name,
          actionType: 'restrict_identity',
          title: `Restrict ${identity.name} permissions (simulated)`,
          rationale: `Risk score reached ${assessment.score}/100 (${assessment.severity}). Apply temporary deny boundary pending human investigation.`,
          riskScore: assessment.score,
          severity: assessment.severity,
          status: 'pending',
          executionMode: 'simulated_only',
          createdAt: event.eventTime,
        });
      }

      if (maxDrift >= 45) {
        const hasPendingPermReview = ctx.responses.some(
          (r) =>
            r.incidentId === incidentId &&
            r.actionType === 'review_permissions' &&
            r.status === 'pending'
        );
        if (!hasPendingPermReview) {
          newResponses.push({
            id: `rsp-${randomUUID().slice(0, 8)}`,
            incidentId,
            incidentTitle: createdOrUpdatedIncident.title,
            identityId: identity.id,
            identityName: identity.name,
            actionType: 'review_permissions',
            title: `Review IAM policy delta for ${identity.name}`,
            rationale: `Unexpected permission drift or role assumption detected relative to baseline v${identity.currentBaselineVersion}.`,
            riskScore: assessment.score,
            severity: assessment.severity,
            status: 'pending',
            executionMode: 'simulated_only',
            createdAt: event.eventTime,
          });
        }
      }

      if (relevantHoney.length > 0) {
        const hasPendingRevoke = ctx.responses.some(
          (r) =>
            r.incidentId === incidentId &&
            r.actionType === 'revoke_session' &&
            r.status === 'pending'
        );
        if (!hasPendingRevoke) {
          newResponses.push({
            id: `rsp-${randomUUID().slice(0, 8)}`,
            incidentId,
            incidentTitle: createdOrUpdatedIncident.title,
            identityId: identity.id,
            identityName: identity.name,
            actionType: 'revoke_session',
            title: `Revoke active STS sessions for ${identity.name} (simulated)`,
            rationale: `Confirmed synthetic honey identity interaction requires immediate session revocation review.`,
            riskScore: assessment.score,
            severity: assessment.severity,
            status: 'pending',
            executionMode: 'simulated_only',
            createdAt: event.eventTime,
          });
        }
      }
    }
  }

  // Update identity risk posture
  const nextIdentityScore = createdOrUpdatedIncident
    ? Math.max(identity.riskScore, createdOrUpdatedIncident.riskScore)
    : Math.max(
        identity.riskScore,
        behavior.isAnomaly ? behavior.anomalyScore : Math.min(identity.riskScore, 22)
      );

  const identityUpdated: IdentityRecord = {
    ...identity,
    currentPermissions: nextPermissions,
    riskScore: nextIdentityScore,
    severity: severityFromScore(nextIdentityScore, severityThresholds),
    lastActivityAt: event.eventTime,
    eventCount: identity.eventCount + 1,
    openFindingCount: identity.openFindingCount + newFindings.length,
    status:
      identity.status === 'restricted_sim'
        ? 'restricted_sim'
        : nextIdentityScore >= severityThresholds.high
          ? 'elevated'
          : nextIdentityScore >= 30
            ? 'monitoring'
            : 'healthy',
    updatedAt: event.eventTime,
  };

  return {
    duplicate: false,
    identityUpdated,
    newFindings,
    newHoneyEvent,
    updatedHoneyIdentity,
    createdOrUpdatedIncident,
    newResponses,
    latencyMs: Number((performance.now() - start).toFixed(2)),
  };
}
