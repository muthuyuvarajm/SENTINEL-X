import type {
  BaselineVersion,
  DetectionSettings,
  IdentityRecord,
  SecurityEvent,
  SeverityLevel,
} from '../types.ts';

export interface ZScoreResult {
  zScore: number;
  usedFallback: boolean;
  reason: string;
}

export interface BehavioralEvaluation {
  anomalyScore: number; // 0-100 normalized (B factor)
  zScore: number;
  zScoreFallback: boolean;
  isAnomaly: boolean;
  reasons: string[];
  novelAction: boolean;
  novelResource: boolean;
  novelRegion: boolean;
  novelIp: boolean;
  offHours: boolean;
  confidence: 'high' | 'medium' | 'low';
  dataQualityNote?: string;
}

export function severityFromScore(
  score: number,
  thresholds?: { high?: number; critical?: number }
): SeverityLevel {
  const critical = thresholds?.critical ?? 75;
  const high = thresholds?.high ?? 50;
  if (score >= critical) return 'critical';
  if (score >= high) return 'high';
  if (score >= 30) return 'moderate';
  return 'low';
}

/**
 * Normalizes S3 object ARNs (arn:aws:s3:::bucket/object/key) to bucket prefix patterns
 * (arn:aws:s3:::bucket/*) so normal reads across sibling keys in the same approved bucket
 * do not trigger false novelResource alerts. Non-S3 ARNs remain exact.
 */
export function normalizeResourcePattern(resource: string): string {
  const trimmed = resource.trim();
  const s3Match = /^arn:aws:s3:::([^/*]+)\/.+$/.exec(trimmed);
  if (s3Match) {
    return `arn:aws:s3:::${s3Match[1]}/*`;
  }
  return trimmed;
}

/**
 * Computes Z-score with explicit safe fallbacks for:
 * 1) Insufficient sample count (sampleCount < 3)
 * 2) Zero or near-zero variance (stdDev <= 1e-6)
 */
export function computeSafeZScore(
  observed: number,
  mean: number,
  stdDev: number,
  sampleCount: number
): ZScoreResult {
  if (sampleCount < 3) {
    const ratio = mean > 0 ? Math.abs(observed - mean) / mean : observed > 0 ? 1 : 0;
    const bounded = Math.min(4, Number((ratio * 2).toFixed(2)));
    return {
      zScore: bounded,
      usedFallback: true,
      reason: `Insufficient baseline samples (n=${sampleCount} < 3); applied bounded relative ratio fallback.`,
    };
  }

  if (!Number.isFinite(stdDev) || stdDev <= 1e-6) {
    if (observed <= mean + 1e-6) {
      return {
        zScore: 0,
        usedFallback: true,
        reason: 'Zero baseline variance; observed activity rate is within expected mean.',
      };
    }
    const delta = observed - mean;
    const bounded = Math.min(5, Number((1.5 + delta / Math.max(1, Math.abs(mean))).toFixed(2)));
    return {
      zScore: bounded,
      usedFallback: true,
      reason: 'Zero baseline variance detected; applied deterministic upper-tail step-deviation fallback.',
    };
  }

  const raw = (observed - mean) / stdDev;
  return {
    zScore: Number(Math.max(0, raw).toFixed(2)),
    usedFallback: false,
    reason: 'Standard one-sided Z-score computed against established identity baseline.',
  };
}

/**
 * Builds a versioned behavioral baseline from historical normal events.
 */
export function buildBaselineFromEvents(
  events: SecurityEvent[],
  permissions: string[],
  version = 1,
  note = 'Initial behavioral fingerprint learned from synthetic baseline telemetry.'
): BaselineVersion {
  const hourlyDistribution = Array.from({ length: 24 }, () => 0);
  const actions = new Set<string>();
  const resources = new Set<string>();
  const regions = new Set<string>();
  const ips = new Set<string>();
  const dailyCounts = new Map<string, number>();
  const dayHourCounts = new Map<string, number>();

  for (const ev of events) {
    const dt = new Date(ev.eventTime);
    if (!Number.isNaN(dt.getTime())) {
      hourlyDistribution[dt.getUTCHours()] += 1;
      const dayKey = ev.eventTime.slice(0, 10);
      const dayHourKey = `${dayKey}T${String(dt.getUTCHours()).padStart(2, '0')}`;
      dailyCounts.set(dayKey, (dailyCounts.get(dayKey) ?? 0) + 1);
      dayHourCounts.set(dayHourKey, (dayHourCounts.get(dayHourKey) ?? 0) + 1);
    }
    actions.add(`${ev.eventSource.split('.')[0]}:${ev.eventName}`);
    ev.resources.forEach((r) => resources.add(normalizeResourcePattern(r)));
    regions.add(ev.awsRegion);
    ips.add(ev.sourceIp);
  }

  const counts = Array.from(dailyCounts.values());
  const burstValues = Array.from(dayHourCounts.values());
  const sampleCount = events.length;
  const meanDaily = counts.length > 0 ? counts.reduce((a, b) => a + b, 0) / counts.length : 0;
  const varianceDaily =
    counts.length > 1
      ? counts.reduce((acc, v) => acc + (v - meanDaily) ** 2, 0) / (counts.length - 1)
      : 0;

  const meanBurst =
    burstValues.length > 0 ? burstValues.reduce((a, b) => a + b, 0) / burstValues.length : 1;
  const varianceBurst =
    burstValues.length > 1
      ? burstValues.reduce((acc, v) => acc + (v - meanBurst) ** 2, 0) / (burstValues.length - 1)
      : 0;

  const activeHoursUtc = hourlyDistribution
    .map((count, hour) => ({ count, hour }))
    .filter((item) => item.count > 0)
    .map((item) => item.hour);

  return {
    version,
    createdAt: new Date().toISOString(),
    sampleCount,
    meanDailyEvents: Number(meanDaily.toFixed(2)),
    stdDailyEvents: Number(Math.sqrt(varianceDaily).toFixed(2)),
    meanBurstEvents: Math.max(1, Number(meanBurst.toFixed(2))),
    stdBurstEvents: Number(Math.sqrt(varianceBurst).toFixed(2)),
    allowedActions: Array.from(actions).sort(),
    allowedResources: Array.from(resources).sort(),
    allowedRegions: Array.from(regions).sort(),
    allowedSourceIps: Array.from(ips).sort(),
    activeHoursUtc,
    hourlyDistribution,
    baselinePermissions: Array.from(new Set(permissions.map((p) => p.trim()).filter(Boolean))).sort(),
    note,
  };
}

/**
 * Updates an identity baseline cleanly while keeping version history.
 * Preserves previously approved baselinePermissions by default so recalculation
 * cannot silently bless unapproved drifted IAM permissions (baseline poisoning).
 */
export function updateIdentityBaseline(
  identity: IdentityRecord,
  newEvents: SecurityEvent[],
  note?: string,
  options?: { approveCurrentPermissions?: boolean }
): IdentityRecord {
  const nextVersion = identity.currentBaselineVersion + 1;
  const permissionsToBaseline = options?.approveCurrentPermissions
    ? identity.currentPermissions
    : identity.baseline.baselinePermissions;
  const defaultNote = options?.approveCurrentPermissions
    ? `Baseline v${nextVersion} recalculated from ${newEvents.length} events (current permissions explicitly approved).`
    : `Baseline v${nextVersion} recalculated from ${newEvents.length} unflagged events (approved permissions preserved).`;
  const nextBaseline = buildBaselineFromEvents(
    newEvents,
    permissionsToBaseline,
    nextVersion,
    note ?? defaultNote
  );
  return {
    ...identity,
    currentBaselineVersion: nextVersion,
    baseline: nextBaseline,
    baselineHistory: [nextBaseline, ...identity.baselineHistory].slice(0, 10),
    updatedAt: nextBaseline.createdAt,
  };
}

/**
 * Evaluates a single event against the identity's DNA baseline.
 */
export function evaluateIdentityBehavior(
  identity: IdentityRecord,
  event: SecurityEvent,
  recentBurstCount: number,
  settings: DetectionSettings
): BehavioralEvaluation {
  const baseline = identity.baseline;
  const actionKey = `${event.eventSource.split('.')[0]}:${event.eventName}`;
  const eventDate = new Date(event.eventTime);
  const hourUtc = Number.isNaN(eventDate.getTime()) ? 12 : eventDate.getUTCHours();

  const novelAction = !baseline.allowedActions.includes(actionKey);
  const novelResource = event.resources.some(
    (res) => !baseline.allowedResources.some((allowed) => res.startsWith(allowed.replace(/\*$/, '')))
  );
  const novelRegion = !baseline.allowedRegions.includes(event.awsRegion);
  const novelIp = !baseline.allowedSourceIps.includes(event.sourceIp);
  const offHours = baseline.activeHoursUtc.length > 0 && !baseline.activeHoursUtc.includes(hourUtc);

  const zResult = computeSafeZScore(
    recentBurstCount,
    baseline.meanBurstEvents,
    baseline.stdBurstEvents,
    baseline.sampleCount
  );

  let score = 0;
  const reasons: string[] = [];

  if (novelAction) {
    score += 28;
    reasons.push(`Unseen API operation '${actionKey}' outside baseline v${baseline.version}`);
  }
  if (novelResource) {
    score += 24;
    reasons.push(`Accessed resource outside approved baseline targets`);
  }
  if (novelRegion) {
    score += 18;
    reasons.push(`Activity originated in unusual region '${event.awsRegion}'`);
  }
  if (novelIp) {
    score += 16;
    reasons.push(`Source IP '${event.sourceIp}' not observed in baseline history`);
  }
  if (offHours) {
    score += settings.offHoursRiskBonus;
    reasons.push(`Event occurred at ${String(hourUtc).padStart(2, '0')}:00 UTC outside typical active hours`);
  }
  if (zResult.zScore >= settings.zScoreThreshold) {
    score += Math.min(24, Math.round(zResult.zScore * 6));
    reasons.push(`Activity rate Z-score (${zResult.zScore}) exceeded threshold (${settings.zScoreThreshold})`);
  }
  if (event.sensitiveResource) {
    score += 14;
    reasons.push('Target resource is tagged sensitive');
  }
  if (event.eventName === 'AssumeRole' && (novelAction || novelResource)) {
    score += 16;
    reasons.push('Unusual cross-role assumption pattern detected');
  }

  const normalized = Math.min(100, Math.max(0, Math.round(score)));
  const isAnomaly =
    normalized >= 30 ||
    (zResult.zScore >= settings.zScoreThreshold && (novelAction || novelResource || offHours));

  const confidence: 'high' | 'medium' | 'low' =
    baseline.sampleCount >= 12 && !zResult.usedFallback
      ? 'high'
      : baseline.sampleCount >= 3
        ? 'medium'
        : 'low';

  return {
    anomalyScore: normalized,
    zScore: zResult.zScore,
    zScoreFallback: zResult.usedFallback,
    isAnomaly,
    reasons,
    novelAction,
    novelResource,
    novelRegion,
    novelIp,
    offHours,
    confidence,
    dataQualityNote: zResult.usedFallback ? zResult.reason : undefined,
  };
}
