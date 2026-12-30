import type { FindingRecord, IdentityRecord, SecurityEvent } from '../types.ts';
import { randomUUID } from 'node:crypto';
import { severityFromScore } from './identityDna.ts';

const PRIVILEGED_PERMISSION_PATTERNS = [
  /^\*$/,
  /^iam:\*/i,
  /^iam:(put|attach|create|update|passrole)/i,
  /^sts:assumerole$/i,
  /^s3:(\*|getobject|putbucketpolicy|delete)/i,
  /^kms:(decrypt|\*|disable|schedule)/i,
  /^secretsmanager:(getsecretvalue|\*)/i,
  /^ec2:\*/i,
];

const HIGH_RISK_ROLE_KEYWORDS = ['admin', 'root', 'security-override', 'breakglass', 'poweruser', 'master'];

export interface DriftEvaluation {
  driftScore: number; // 0-100 (P factor)
  hasDrift: boolean;
  addedPermissions: string[];
  removedPermissions: string[];
  findings: FindingRecord[];
}

export function isPrivilegedPermission(permission: string): boolean {
  return PRIVILEGED_PERMISSION_PATTERNS.some((pattern) => pattern.test(permission.trim()));
}

export function evaluatePermissionDrift(
  identity: IdentityRecord,
  event: SecurityEvent
): DriftEvaluation {
  const baselinePerms = new Set(identity.baseline.baselinePermissions.map((p) => p.trim()));
  const delta = event.permissionsDelta;
  const added = Array.from(
    new Set((delta?.added ?? []).map((p) => p.trim()).filter((p) => p && !baselinePerms.has(p)))
  );
  const removed = Array.from(new Set((delta?.removed ?? []).map((p) => p.trim()).filter(Boolean)));

  const isRoleAssumption = event.eventName === 'AssumeRole';
  const targetRole = (delta?.targetRole ?? event.resources[0] ?? '').trim();
  const suspiciousRoleAssume =
    isRoleAssumption &&
    (HIGH_RISK_ROLE_KEYWORDS.some((kw) => targetRole.toLowerCase().includes(kw)) ||
      !identity.baseline.allowedResources.some((res) => targetRole.startsWith(res.replace(/\*$/, ''))));

  const isPolicyMutation = [
    'PutRolePolicy',
    'AttachRolePolicy',
    'CreatePolicyVersion',
    'PutUserPolicy',
    'UpdateAssumeRolePolicy',
    'PutBucketPolicy',
  ].includes(event.eventName);

  const findings: FindingRecord[] = [];
  let driftScore = 0;

  if (added.length > 0 || isPolicyMutation) {
    const privilegedAdds = added.filter(isPrivilegedPermission);
    const wildcardAdded = added.some((p) => p === '*' || p.endsWith(':*'));

    let score = 38;
    if (privilegedAdds.length > 0) score += 28;
    if (wildcardAdded) score += 24;
    if (added.length >= 2) score += 10;
    score = Math.min(100, score);
    driftScore = Math.max(driftScore, score);

    const prevState = delta?.previousState ?? identity.baseline.baselinePermissions;
    const currState = delta?.currentState ?? Array.from(new Set([...identity.currentPermissions, ...added]));

    findings.push({
      id: `fnd-${randomUUID().slice(0, 8)}`,
      category: 'permission_drift',
      identityId: identity.id,
      identityName: identity.name,
      eventId: event.eventId,
      title: wildcardAdded
        ? `Critical privilege wildcard granted to ${identity.name}`
        : `Unexpected permission drift on ${identity.name}`,
      description:
        added.length > 0
          ? `${event.eventName} added ${added.length} permission(s) absent from baseline v${identity.currentBaselineVersion}: ${added.join(', ')}.`
          : `Inline policy mutation (${event.eventName}) altered permissions outside the approved baseline.`,
      severity: severityFromScore(score),
      riskScore: score,
      previousState: prevState.join(', ') || 'No permissions recorded',
      currentState: currState.join(', '),
      changeDescription:
        added.length > 0
          ? `Added [${added.join(', ')}]${removed.length > 0 ? `; Removed [${removed.join(', ')}]` : ''}${delta?.policyName ? ` via policy '${delta.policyName}'` : ''}`
          : `Policy update via ${event.eventName}${delta?.policyName ? ` (${delta.policyName})` : ''}`,
      evidenceRef: event.evidenceRef,
      recommendedSteps: [
        `Compare current IAM policy against baseline v${identity.currentBaselineVersion} for ${identity.name}.`,
        'Verify whether an approved change ticket authorized this permission modification.',
        'If unauthorized, stage a human-approved session revocation and revert the policy delta.',
      ],
      confidence: 'high',
      createdAt: event.eventTime,
      isSimulated: true,
    });
  }

  if (suspiciousRoleAssume) {
    const score = HIGH_RISK_ROLE_KEYWORDS.some((kw) => targetRole.toLowerCase().includes(kw)) ? 78 : 58;
    driftScore = Math.max(driftScore, score);

    findings.push({
      id: `fnd-${randomUUID().slice(0, 8)}`,
      category: 'permission_drift',
      identityId: identity.id,
      identityName: identity.name,
      eventId: event.eventId,
      title: `Unusual role assumption by ${identity.name}`,
      description: `${identity.name} assumed '${targetRole}', which is outside its established baseline role graph.`,
      severity: severityFromScore(score),
      riskScore: score,
      previousState: identity.baseline.allowedResources.join(', ') || 'Baseline approved roles only',
      currentState: targetRole,
      changeDescription: `Unexpected sts:AssumeRole target: ${targetRole}`,
      evidenceRef: event.evidenceRef,
      recommendedSteps: [
        `Inspect trust policy on '${targetRole}' for overly broad Principal statements.`,
        'Correlate subsequent API calls executed under the assumed session.',
        'Confirm whether temporary credentials should be revoked.',
      ],
      confidence: 'high',
      createdAt: event.eventTime,
      isSimulated: true,
    });
  }

  return {
    driftScore,
    hasDrift: findings.length > 0,
    addedPermissions: added,
    removedPermissions: removed,
    findings,
  };
}
