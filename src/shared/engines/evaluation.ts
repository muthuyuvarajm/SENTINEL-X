import type {
  DetectionSettings,
  EvaluationMetrics,
  HoneyIdentityRecord,
  IdentityRecord,
  SecurityEvent,
} from '../types.ts';
import { processSecurityEvent } from './detectionPipeline.ts';

/**
 * Runs the REAL detection pipeline over a labeled synthetic benchmark dataset
 * and computes honest measured confusion matrix metrics (no invented numbers).
 */
export function evaluateBenchmarkDataset(
  benchmarkEvents: SecurityEvent[],
  identities: IdentityRecord[],
  honeyIdentities: HoneyIdentityRecord[],
  settings: DetectionSettings
): EvaluationMetrics {
  const labeled = benchmarkEvents.filter((e) => typeof e.expectedMalicious === 'boolean');
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let totalLatencyMs = 0;
  let correlatedCorrectly = 0;
  let maliciousCount = 0;

  // Run each event in isolation against a cloned baseline context so measurements are clean
  for (const ev of labeled) {
    const clonedIdentities = identities.map((id) => ({
      ...id,
      openFindingCount: 0,
      riskScore: 10,
      severity: 'low' as const,
    }));
    const out = processSecurityEvent(ev, {
      identities: clonedIdentities,
      existingEvents: [],
      findings: [],
      incidents: [],
      honeyIdentities: honeyIdentities.map((h) => ({ ...h })),
      honeyEvents: [],
      responses: [],
      settings,
    });

    totalLatencyMs += out.latencyMs;
    const predictedMalicious = out.newFindings.some((f) => f.riskScore >= 30);
    const actualMalicious = Boolean(ev.expectedMalicious);

    if (actualMalicious) {
      maliciousCount += 1;
      if (predictedMalicious) {
        tp += 1;
        if (out.createdOrUpdatedIncident) {
          correlatedCorrectly += 1;
        }
      } else {
        fn += 1;
      }
    } else {
      if (predictedMalicious) {
        fp += 1;
      } else {
        tn += 1;
      }
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const correlationAccuracy = maliciousCount > 0 ? correlatedCorrectly / maliciousCount : 0;

  return {
    measuredAt: new Date().toISOString(),
    datasetSize: labeled.length,
    maliciousSamples: maliciousCount,
    benignSamples: labeled.length - maliciousCount,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,
    precision: Number((precision * 100).toFixed(1)),
    recall: Number((recall * 100).toFixed(1)),
    f1Score: Number((f1 * 100).toFixed(1)),
    falsePositiveRate: Number((fpr * 100).toFixed(1)),
    avgDetectionLatencyMs:
      labeled.length > 0 ? Number((totalLatencyMs / labeled.length).toFixed(3)) : 0,
    correlationAccuracy: Number((correlationAccuracy * 100).toFixed(1)),
    note: 'Measured live by running the Sentinel X detection pipeline against the labeled synthetic benchmark dataset.',
  };
}
