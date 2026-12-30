import type {
  FindingRecord,
  GraphEdgeRecord,
  GraphNode,
  HoneyInteractionEvent,
  IncidentRecord,
  SecurityEvent,
} from '../types.ts';
import { severityFromScore } from './identityDna.ts';

export interface ReconstructedGraph {
  nodes: GraphNode[];
  edges: GraphEdgeRecord[];
  attackPathScore: number; // 0-100 (A factor)
  attackStages: string[];
  rootCauseHypothesis: string;
}

/**
 * Module 4: ShadowTrace Attack Graph & Correlation Engine
 * Correlates identity events, permission changes, resource accesses, and decoy interactions
 * into a chronological attack graph with explicit observed vs inferred edge provenance.
 */
export function buildIncidentAttackGraph(
  incidentId: string,
  events: SecurityEvent[],
  findings: FindingRecord[],
  honeyEvents: HoneyInteractionEvent[]
): ReconstructedGraph {
  const sorted = [...events].sort(
    (a, b) => new Date(a.eventTime).getTime() - new Date(b.eventTime).getTime()
  );

  const nodeMap = new Map<string, GraphNode>();
  const edgeMap = new Map<string, GraphEdgeRecord>();

  const ensureNode = (id: string, node: Omit<GraphNode, 'id' | 'type' | 'position'>) => {
    if (!nodeMap.has(id)) {
      nodeMap.set(id, {
        id,
        type: 'sentinelNode',
        position: { x: 0, y: 0 },
        data: node.data,
      });
    } else if (node.data.suspicious) {
      const existing = nodeMap.get(id)!;
      existing.data.suspicious = true;
      if (
        node.data.riskScore &&
        (!existing.data.riskScore || node.data.riskScore > existing.data.riskScore)
      ) {
        existing.data.riskScore = node.data.riskScore;
        existing.data.severity = node.data.severity;
      }
    }
  };

  const ensureEdge = (edge: GraphEdgeRecord) => {
    if (!edgeMap.has(edge.id)) {
      edgeMap.set(edge.id, edge);
    }
  };

  const stages = new Set<string>();
  let hasAssume = false;
  let hasPrivChange = false;
  let hasSensitiveAccess = false;
  let hasDecoy = false;

  // Column x-positions for crisp left-to-right chronological flow
  const colIdentity = 40;
  const colOps = 340;
  const colResources = 660;
  const colFindings = 980;
  const colIncident = 1280;

  const rowCounters: Record<number, number> = {};
  const nextPos = (colX: number, baseY = 60, gapY = 132) => {
    const idx = rowCounters[colX] ?? 0;
    rowCounters[colX] = idx + 1;
    return { x: colX, y: baseY + idx * gapY };
  };

  const eventFindingsMap = new Map<string, FindingRecord[]>();
  for (const f of findings) {
    const list = eventFindingsMap.get(f.eventId) ?? [];
    list.push(f);
    eventFindingsMap.set(f.eventId, list);
  }

  let previousOpNodeId: string | null = null;
  let previousOpEvent: SecurityEvent | null = null;

  for (const ev of sorted) {
    const evFindings = eventFindingsMap.get(ev.eventId) ?? [];
    const maxRisk = evFindings.reduce((m, f) => Math.max(m, f.riskScore), 0);
    const isSuspicious = evFindings.length > 0 || Boolean(ev.sensitiveResource);
    const identityNodeId = `id:${ev.identityId}`;

    ensureNode(identityNodeId, {
      data: {
        label: ev.identityName,
        entityType: 'identity',
        subtitle: ev.identityArn.split(':').slice(-1)[0] || ev.identityName,
        severity: maxRisk > 0 ? severityFromScore(maxRisk) : 'low',
        riskScore: maxRisk,
        timestamp: ev.eventTime,
        identityId: ev.identityId,
        suspicious: isSuspicious,
        details: {
          arn: ev.identityArn,
          region: ev.awsRegion,
          sourceIp: ev.sourceIp,
          type: 'Machine Identity',
        },
      },
    });

    const opNodeId = `op:${ev.eventId}`;
    const isPermChange =
      Boolean(ev.permissionsDelta?.added?.length) ||
      ['PutRolePolicy', 'AttachRolePolicy', 'CreatePolicyVersion', 'UpdateAssumeRolePolicy'].includes(
        ev.eventName
      );

    ensureNode(opNodeId, {
      data: {
        label: ev.eventName,
        entityType: isPermChange ? 'permission_change' : 'api_operation',
        subtitle: `${ev.eventSource.split('.')[0]} · ${ev.eventTime.slice(11, 19)} UTC`,
        severity: maxRisk > 0 ? severityFromScore(maxRisk) : 'low',
        riskScore: maxRisk || undefined,
        timestamp: ev.eventTime,
        evidenceRef: ev.evidenceRef,
        eventId: ev.eventId,
        identityId: ev.identityId,
        suspicious: isSuspicious,
        details: {
          eventId: ev.eventId,
          eventSource: ev.eventSource,
          sourceIp: ev.sourceIp,
          awsRegion: ev.awsRegion,
          outcome: ev.outcome,
          evidenceRef: ev.evidenceRef,
          permissionsAdded: ev.permissionsDelta?.added?.join(', ') || 'None',
        },
      },
    });

    const opRel =
      ev.eventName === 'AssumeRole'
        ? 'assumed'
        : isPermChange
          ? 'escalated'
          : 'created';

    if (ev.eventName === 'AssumeRole') {
      hasAssume = true;
      stages.add('Unusual Role Assumption');
    }
    if (isPermChange) {
      hasPrivChange = true;
      stages.add('Privilege Escalation');
    }

    ensureEdge({
      id: `e:${identityNodeId}->${opNodeId}`,
      incidentId,
      source: identityNodeId,
      target: opNodeId,
      relationship: opRel,
      confidence: 'observed',
      suspicious: isSuspicious,
      label: opRel === 'escalated' ? 'escalated via' : opRel === 'assumed' ? 'assumed via' : 'executed',
      eventId: ev.eventId,
      evidenceRef: ev.evidenceRef,
      timestamp: ev.eventTime,
    });

    // Temporal inferred link between sequential suspicious actions in the same attack path
    if (previousOpNodeId && previousOpEvent && isSuspicious) {
      ensureEdge({
        id: `e:chain:${previousOpNodeId}->${opNodeId}`,
        incidentId,
        source: previousOpNodeId,
        target: opNodeId,
        relationship: 'associated_with',
        confidence: 'inferred',
        suspicious: true,
        label: 'inferred sequence',
        eventId: ev.eventId,
        evidenceRef: ev.evidenceRef,
        timestamp: ev.eventTime,
      });
    }
    if (isSuspicious) {
      previousOpNodeId = opNodeId;
      previousOpEvent = ev;
    }

    for (const res of ev.resources) {
      const lowerRes = res.trim().toLowerCase();
      const resSegments = lowerRes.split(/[:/]/);
      const honeyMatch = honeyEvents.find(
        (h) => h.eventId === ev.eventId || resSegments.includes(h.honeyIdentityName.trim().toLowerCase())
      );
      const resNodeId = `res:${res}`;
      const resShort = res.split(':').slice(-1)[0]?.split('/').slice(-1)[0] || res;

      if (honeyMatch) {
        hasDecoy = true;
        stages.add('Decoy Identity Triggered');
      } else if (ev.sensitiveResource) {
        hasSensitiveAccess = true;
        stages.add('Sensitive Resource Access');
      }

      ensureNode(resNodeId, {
        data: {
          label: resShort,
          entityType: honeyMatch ? 'honey_identity' : 'resource',
          subtitle: honeyMatch ? 'Synthetic canary decoy' : ev.sensitiveResource ? 'Sensitive target' : 'Cloud resource',
          severity: honeyMatch ? 'critical' : ev.sensitiveResource ? 'high' : 'low',
          riskScore: honeyMatch ? 92 : ev.sensitiveResource ? 65 : 15,
          timestamp: ev.eventTime,
          evidenceRef: ev.evidenceRef,
          eventId: ev.eventId,
          suspicious: Boolean(honeyMatch || ev.sensitiveResource || isSuspicious),
          details: {
            resourceArn: res,
            sensitive: Boolean(ev.sensitiveResource),
            isHoneyDecoy: Boolean(honeyMatch),
            lastEvent: ev.eventName,
          },
        },
      });

      const resRel = isPermChange ? 'modified' : ev.eventName === 'AssumeRole' ? 'assumed' : 'accessed';
      ensureEdge({
        id: `e:${opNodeId}->${resNodeId}`,
        incidentId,
        source: opNodeId,
        target: resNodeId,
        relationship: resRel,
        confidence: 'observed',
        suspicious: Boolean(honeyMatch || ev.sensitiveResource || isSuspicious),
        label: honeyMatch ? 'touched decoy' : resRel,
        eventId: ev.eventId,
        evidenceRef: ev.evidenceRef,
        timestamp: ev.eventTime,
      });
    }

    for (const f of evFindings) {
      const fNodeId = `fnd:${f.id}`;
      ensureNode(fNodeId, {
        data: {
          label: f.title.length > 34 ? `${f.title.slice(0, 32)}…` : f.title,
          entityType: 'finding',
          subtitle: `${f.category.replace('_', ' ')} · ${f.riskScore}/100`,
          severity: f.severity,
          riskScore: f.riskScore,
          timestamp: f.createdAt,
          evidenceRef: f.evidenceRef,
          eventId: f.eventId,
          identityId: f.identityId,
          suspicious: f.riskScore >= 30,
          details: {
            findingId: f.id,
            category: f.category,
            severity: f.severity,
            riskScore: f.riskScore,
            changeDescription: f.changeDescription ?? 'Behavioral or deception detection',
            evidenceRef: f.evidenceRef,
          },
        },
      });

      ensureEdge({
        id: `e:${opNodeId}->${fNodeId}`,
        incidentId,
        source: opNodeId,
        target: fNodeId,
        relationship: 'triggered',
        confidence: 'observed',
        suspicious: f.riskScore >= 50,
        label: 'triggered',
        eventId: f.eventId,
        evidenceRef: f.evidenceRef,
        timestamp: f.createdAt,
      });

      const incNodeId = `inc:${incidentId}`;
      ensureNode(incNodeId, {
        data: {
          label: `Incident ${incidentId.slice(-6).toUpperCase()}`,
          entityType: 'incident',
          subtitle: 'Correlated investigation',
          severity: f.severity,
          riskScore: f.riskScore,
          timestamp: f.createdAt,
          suspicious: true,
          details: {
            incidentId,
            findingCount: findings.length,
            correlatedEvents: sorted.length,
          },
        },
      });

      ensureEdge({
        id: `e:${fNodeId}->${incNodeId}`,
        incidentId,
        source: fNodeId,
        target: incNodeId,
        relationship: 'associated_with',
        confidence: 'inferred',
        suspicious: true,
        label: 'correlated into',
        eventId: f.eventId,
        evidenceRef: f.evidenceRef,
        timestamp: f.createdAt,
      });
    }
  }

  // Deterministic column layout by entity type
  for (const node of nodeMap.values()) {
    switch (node.data.entityType) {
      case 'identity':
        node.position = nextPos(colIdentity, 120, 150);
        break;
      case 'api_operation':
      case 'permission_change':
      case 'event':
        node.position = nextPos(colOps, 40, 128);
        break;
      case 'resource':
      case 'honey_identity':
        node.position = nextPos(colResources, 70, 134);
        break;
      case 'finding':
        node.position = nextPos(colFindings, 50, 132);
        break;
      case 'incident':
        node.position = nextPos(colIncident, 160, 150);
        break;
    }
  }

  // Attack-path evidence score (0-100)
  let attackPathScore = 0;
  if (sorted.length >= 2) attackPathScore += 18;
  if (hasAssume) attackPathScore += 22;
  if (hasPrivChange) attackPathScore += 24;
  if (hasSensitiveAccess) attackPathScore += 20;
  if (hasDecoy) attackPathScore += 26;
  if (findings.length >= 3) attackPathScore += 12;
  attackPathScore = Math.min(100, attackPathScore);

  const attackStages = Array.from(stages);
  const primaryName = sorted[0]?.identityName ?? 'Unknown identity';
  let rootCauseHypothesis = `Activity originating from ${primaryName} shows isolated deviation requiring review.`;
  if (hasAssume && hasPrivChange && hasDecoy) {
    rootCauseHypothesis = `Compromised or misconfigured session on ${primaryName} likely leveraged an unusual cross-role assumption to escalate IAM permissions, probed sensitive resources, and subsequently touched a non-privileged synthetic honey identity.`;
  } else if (hasPrivChange && hasSensitiveAccess) {
    rootCauseHypothesis = `Unexpected permission expansion on ${primaryName} enabled access to sensitive resources outside its learned Identity DNA baseline.`;
  } else if (hasDecoy) {
    rootCauseHypothesis = `${primaryName} interacted directly with a synthetic canary identity that carries zero production permissions, indicating unauthorized reconnaissance or credential misuse.`;
  } else if (hasAssume) {
    rootCauseHypothesis = `${primaryName} executed an out-of-baseline role assumption sequence that should be verified against approved automation schedules.`;
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges: Array.from(edgeMap.values()),
    attackPathScore,
    attackStages: attackStages.length > 0 ? attackStages : ['Behavioral Deviation'],
    rootCauseHypothesis,
  };
}

export function deriveIncidentStatusFromRisk(
  score: number,
  highThreshold = 50
): IncidentRecord['status'] {
  return score >= highThreshold ? 'investigating' : 'open';
}
