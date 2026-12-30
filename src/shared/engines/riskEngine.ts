import type { DetectionSettings, RiskAssessment, RiskFactorBreakdown } from '../types.ts';
import { severityFromScore } from './identityDna.ts';

export interface RiskInputs {
  behavioralScore: number; // B (0-100)
  permissionDriftScore: number; // P (0-100)
  attackPathScore: number; // A (0-100)
  deceptionScore: number; // D (0-100)
  contextualScore: number; // C (0-100)
  decoyConfirmed: boolean;
  evidenceRefs: string[];
  behavioralRationale: string;
  permissionRationale: string;
  attackPathRationale: string;
  deceptionRationale: string;
  contextualRationale: string;
  sampleCount: number;
  hasZeroVarianceFallback?: boolean;
  identityName: string;
}

function clamp100(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Sentinel X Explainable Risk Formula:
 * R = (0.30 * B) + (0.25 * P) + (0.20 * A) + (0.15 * D) + (0.10 * C)
 *
 * Confirmed synthetic decoy interactions independently enforce a high-priority
 * alert floor (>= settings.decoyAutoEscalateMinScore, default 72).
 */
export function calculateExplainableRisk(
  inputs: RiskInputs,
  settings?: Partial<DetectionSettings>
): RiskAssessment {
  const B = clamp100(inputs.behavioralScore);
  const P = clamp100(inputs.permissionDriftScore);
  const A = clamp100(inputs.attackPathScore);
  const D = clamp100(inputs.deceptionScore);
  const C = clamp100(inputs.contextualScore);

  const factors: RiskFactorBreakdown[] = [
    {
      key: 'B',
      label: 'Behavioral Anomaly',
      weight: 0.3,
      rawScore: B,
      weightedScore: Number((0.3 * B).toFixed(2)),
      rationale: inputs.behavioralRationale,
    },
    {
      key: 'P',
      label: 'Permission Drift',
      weight: 0.25,
      rawScore: P,
      weightedScore: Number((0.25 * P).toFixed(2)),
      rationale: inputs.permissionRationale,
    },
    {
      key: 'A',
      label: 'Attack-Path Evidence',
      weight: 0.2,
      rawScore: A,
      weightedScore: Number((0.2 * A).toFixed(2)),
      rationale: inputs.attackPathRationale,
    },
    {
      key: 'D',
      label: 'Deception Interaction',
      weight: 0.15,
      rawScore: D,
      weightedScore: Number((0.15 * D).toFixed(2)),
      rationale: inputs.deceptionRationale,
    },
    {
      key: 'C',
      label: 'Contextual Risk',
      weight: 0.1,
      rawScore: C,
      weightedScore: Number((0.1 * C).toFixed(2)),
      rationale: inputs.contextualRationale,
    },
  ];

  const baseWeighted = factors.reduce((sum, f) => sum + f.weightedScore, 0);
  const decoyFloor = settings?.decoyAutoEscalateMinScore ?? 72;
  const decoyOverrideTriggered = inputs.decoyConfirmed && baseWeighted < decoyFloor;
  const finalScore = clamp100(decoyOverrideTriggered ? decoyFloor : baseWeighted);
  const severity = severityFromScore(finalScore, {
    high: settings?.highSeverityThreshold,
    critical: settings?.criticalSeverityThreshold,
  });

  const limitations: string[] = [];
  if (inputs.sampleCount < 3) {
    limitations.push(`Baseline sample size is low (n=${inputs.sampleCount}); statistical confidence is reduced.`);
  }
  if (inputs.hasZeroVarianceFallback) {
    limitations.push('Zero-variance baseline fallback applied for activity burst calculation.');
  }
  limitations.push('Telemetry originates from the synthetic lab environment, not live AWS CloudTrail.');

  const confidence: 'high' | 'medium' | 'low' =
    inputs.decoyConfirmed || inputs.sampleCount >= 10
      ? 'high'
      : inputs.sampleCount >= 3
        ? 'medium'
        : 'low';

  const topDrivers = [...factors]
    .sort((a, b) => b.weightedScore - a.weightedScore)
    .slice(0, 2)
    .map((f) => `${f.label} (${f.rawScore}/100)`)
    .join(' and ');

  const explanation = inputs.decoyConfirmed
    ? `Risk score ${finalScore}/100 (${severity.toUpperCase()}) for ${inputs.identityName}. Confirmed interaction with a non-privileged synthetic honey identity independently triggered high-priority escalation alongside ${topDrivers}.`
    : `Risk score ${finalScore}/100 (${severity.toUpperCase()}) computed deterministically via weighted Identity DNA, Permission Drift, ShadowTrace correlation, Deception, and Context factors. Primary drivers: ${topDrivers}.`;

  const criticalThreshold = settings?.criticalSeverityThreshold ?? 75;
  const highThreshold = settings?.highSeverityThreshold ?? 50;
  const recommendedNextAction =
    finalScore >= criticalThreshold
      ? 'Request human approval to restrict the identity, revoke active sessions, and review recent IAM policy mutations.'
      : finalScore >= highThreshold
        ? 'Review permission deltas and correlate resource access before approving temporary session revocation.'
        : finalScore >= 30
          ? 'Monitor identity behavior across the next correlation window and validate unusual calls with the service owner.'
          : 'No containment required; continue baseline telemetry monitoring.';

  return {
    score: finalScore,
    severity,
    formula: 'R = (0.30 × B) + (0.25 × P) + (0.20 × A) + (0.15 × D) + (0.10 × C)',
    decoyOverrideTriggered,
    factors,
    evidenceRefs: Array.from(new Set(inputs.evidenceRefs)),
    explanation,
    confidence,
    limitations,
    recommendedNextAction,
  };
}
