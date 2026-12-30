import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronDown, ChevronUp, Download } from 'lucide-react';
import type { IdentityRecord, IncidentRecord, SeverityLevel } from '../../shared/types';
import { api, type IncidentDetailResponse, type IncidentGraphResponse } from '../../lib/api';
import { downloadJson } from '../../lib/download';
import { AttackGraphCanvas } from '../AttackGraphCanvas';
import { countBySeverity, SeverityFilterBar } from '../SeverityFilterBar';
import {
  formatUtcTime,
  responseActionLabel,
  severityColorClass,
  severityHex,
  severityLabel,
  statusLabel,
} from '../../lib/format';
import type { PageId, ThemeMode } from '../Layout';

interface InvestigationPageProps {
  incidents: IncidentRecord[];
  identities: IdentityRecord[];
  selectedSeverities: SeverityLevel[];
  onChangeSeverities: (next: SeverityLevel[]) => void;
  selectedIncidentId: string | null;
  onSelectIncident: (id: string) => void;
  onInspectIdentityByName: (identityName: string) => void;
  onNavigate: (page: PageId) => void;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
  theme: ThemeMode;
}

const FACTOR_COLORS: Record<string, string> = {
  B: '#22D3EE',
  P: '#F59E0B',
  A: '#3B82F6',
  D: '#EF4444',
  C: '#A78BFA',
};

function RiskRadialGauge({ score, severity }: { score: number; severity: SeverityLevel }) {
  const { t } = useTranslation();
  const clamped = Math.max(0, Math.min(100, score));
  const r = 36;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - clamped / 100);
  const stroke = severityHex(severity);

  return (
    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center" aria-label={t('investigation.gaugeAria', { score: clamped })}>
      <svg viewBox="0 0 88 88" className="w-24 h-24 -rotate-90" aria-hidden="true">
        <circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          stroke="var(--sx-elevated)"
          strokeWidth="6.5"
        />
        <circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-mono text-2xl font-bold tabular-nums leading-none ${severityColorClass(severity)}`}>
          {clamped}
        </span>
        <span className="font-mono text-[10px] text-[var(--sx-text-muted)] mt-0.5">/100</span>
      </div>
    </div>
  );
}

export function InvestigationPage({
  incidents,
  identities,
  selectedSeverities,
  onChangeSeverities,
  selectedIncidentId,
  onSelectIncident,
  onInspectIdentityByName,
  onNavigate,
  onNotify,
  theme,
}: InvestigationPageProps) {
  const { t } = useTranslation();
  const incidentSeverityCounts = useMemo(() => countBySeverity(incidents), [incidents]);
  const identitySeverityCounts = useMemo(() => countBySeverity(identities), [identities]);

  const filteredIncidents = useMemo(
    () =>
      selectedSeverities.length === 0
        ? incidents
        : incidents.filter((inc) => selectedSeverities.includes(inc.severity)),
    [incidents, selectedSeverities]
  );

  const filteredIdentities = useMemo(() => {
    const list =
      selectedSeverities.length === 0
        ? identities
        : identities.filter((id) => selectedSeverities.includes(id.severity));
    return [...list].sort((a, b) => b.riskScore - a.riskScore);
  }, [identities, selectedSeverities]);

  const activeId =
    selectedIncidentId && filteredIncidents.some((inc) => inc.id === selectedIncidentId)
      ? selectedIncidentId
      : (filteredIncidents[0]?.id ?? null);
  const [detail, setDetail] = useState<IncidentDetailResponse | null>(null);
  const [graph, setGraph] = useState<IncidentGraphResponse | null>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [focusedFactor, setFocusedFactor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      setGraph(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    setExpandedEventId(null);
    setFocusedFactor(null);
    Promise.all([api.getIncident(activeId), api.getIncidentGraph(activeId)])
      .then(([dRes, gRes]) => {
        if (!mounted) return;
        setDetail(dRes);
        setGraph(gRes);
      })
      .catch((err) => {
        if (mounted) setError(err instanceof Error ? err.message : t('investigation.errors.loadFailed'));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeId]);

  const handleExportDossier = () => {
    if (!detail) return;
    downloadJson(`sentinelx-incident-${detail.incident.id}.json`, {
      exportedAt: new Date().toISOString(),
      incident: detail.incident,
      events: detail.events,
      findings: detail.findings,
      responses: detail.responses,
      honeyEvents: detail.honeyEvents,
    });
    onNotify(t('toasts.dossierExported', { id: detail.incident.id }), 'success');
  };

  if (incidents.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">{t('investigation.title')}</h1>
        <div className="sx-panel p-10 text-center space-y-3">
          <div>
            <p className="text-sm font-medium text-[var(--sx-text)]">{t('investigation.emptyTitle')}</p>
            <p className="text-xs text-[var(--sx-text-muted)] mt-1">
              {t('investigation.emptyDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="sx-btn-secondary px-4 py-2 text-xs"
          >
            {t('investigation.goToOverview')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">{t('investigation.title')}</h1>
          <p className="text-sm text-[var(--sx-text-muted)] mt-1">
            {t('investigation.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <label htmlFor="inv-select" className="sr-only">
            {t('investigation.chooseAria')}
          </label>
          <select
            id="inv-select"
            value={activeId ?? ''}
            onChange={(e) => onSelectIncident(e.target.value)}
            disabled={filteredIncidents.length === 0}
            className="sx-input px-3 py-2 text-xs min-h-[38px] disabled:opacity-50"
          >
            {filteredIncidents.length === 0 ? (
              <option value="">{t('investigation.noMatching')}</option>
            ) : (
              filteredIncidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.title} · {inc.riskScore}/100
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={handleExportDossier}
            disabled={!detail}
            className="sx-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50 whitespace-nowrap min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('common.exportJson')}</span>
          </button>
        </div>
      </div>

      {/* Multi-Select Risk Severity Filter Bar */}
      <SeverityFilterBar
        selected={selectedSeverities}
        onChange={onChangeSeverities}
        incidentCounts={incidentSeverityCounts}
        identityCounts={identitySeverityCounts}
        filteredIncidentsCount={filteredIncidents.length}
        filteredIdentitiesCount={filteredIdentities.length}
        totalIncidentsCount={incidents.length}
        totalIdentitiesCount={identities.length}
      />

      {/* Compact Matching Identities Strip */}
      <section className="sx-panel px-5 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-[var(--sx-text)]">
            {t('investigation.matchingIdentities', { count: filteredIdentities.length })}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('identities')}
            className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
          >
            {t('investigation.viewAllIdentities')}
          </button>
        </div>
        {filteredIdentities.length === 0 ? (
          <p className="text-xs text-[var(--sx-text-muted)]">
            {t('investigation.noMatchingIdentities')}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {filteredIdentities.map((identity) => (
              <button
                key={identity.id}
                type="button"
                onClick={() => onInspectIdentityByName(identity.name)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--sx-border)] bg-[var(--sx-elevated)]/50 hover:border-[var(--sx-border-strong)] hover:bg-[var(--sx-hover)] transition-colors text-xs"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: severityHex(identity.severity) }}
                  aria-hidden="true"
                />
                <span className="font-mono text-[var(--sx-text)]">{identity.name}</span>
                <span className={`font-mono text-[11px] tabular-nums ${severityColorClass(identity.severity)}`}>
                  {identity.riskScore}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {filteredIncidents.length === 0 ? (
        <div className="sx-panel p-10 text-center space-y-3">
          <div>
            <p className="text-sm font-medium text-[var(--sx-text)]">{t('investigation.filteredEmptyTitle')}</p>
            <p className="text-xs text-[var(--sx-text-muted)] mt-1">
              {t('investigation.filteredEmptyDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeSeverities([])}
            className="sx-btn-secondary px-4 py-2 text-xs"
          >
            {t('overview.incidents.clearFilter')}
          </button>
        </div>
      ) : loading && !detail ? (
        <div className="sx-panel p-8 text-xs text-[var(--sx-text-muted)]">
          {t('investigation.loading')}
        </div>
      ) : detail ? (
        <>
          {/* Summary Banner with Radial Risk Gauge */}
          <section className="sx-panel p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-1.5 max-w-3xl">
                <p className="text-xs text-[var(--sx-text-muted)]">
                  <span className="font-mono">{detail.incident.id}</span> · {t('investigation.statusLabel')}{' '}
                  <span className="text-[var(--sx-text)]">{statusLabel(detail.incident.status, t)}</span> · {t('investigation.primaryIdentity')}{' '}
                  <button
                    type="button"
                    onClick={() => onInspectIdentityByName(detail.incident.primaryIdentityName)}
                    className="font-mono text-[var(--sx-accent)] hover:underline"
                  >
                    {detail.incident.primaryIdentityName}
                  </button>
                </p>
                <h2 className="text-xl font-bold text-[var(--sx-text)]">{detail.incident.title}</h2>
                <p className="text-sm text-[var(--sx-text-secondary)] leading-relaxed">{detail.incident.summary}</p>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <RiskRadialGauge
                  score={detail.incident.riskScore}
                  severity={detail.incident.severity}
                />
                <div className="text-left">
                  <p className="text-xs text-[var(--sx-text-muted)]">{t('investigation.explainableRisk')}</p>
                  <p className={`text-sm font-semibold mt-0.5 ${severityColorClass(detail.incident.severity)}`}>
                    {severityLabel(detail.incident.severity, t)}
                  </p>
                  {detail.incident.riskAssessment.decoyOverrideTriggered && (
                    <p className="text-[11px] text-[var(--sx-text-muted)] mt-0.5">
                      {t('investigation.decoyFloorActive')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Attack Stage Sequence */}
            {detail.incident.attackStages.length > 0 && (
              <div className="pt-4 border-t border-[var(--sx-border)]">
                <p className="text-[11px] text-[var(--sx-text-muted)] font-medium mb-2">
                  {t('investigation.attackSequence')}
                </p>
                <ol className="flex flex-wrap items-center gap-y-2 gap-x-2 text-xs text-[var(--sx-text)]">
                  {detail.incident.attackStages.map((stage, idx) => (
                    <li key={stage} className="inline-flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[var(--sx-accent)] tabular-nums">
                        0{idx + 1}.
                      </span>
                      <span className="font-medium">{stage}</span>
                      {idx < detail.incident.attackStages.length - 1 && (
                        <ArrowRight className="w-3 h-3 text-[var(--sx-text-muted)] ml-1" aria-hidden="true" />
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="pt-4 border-t border-[var(--sx-border)] grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              <div className="space-y-1.5">
                <h3 className="font-semibold text-[var(--sx-text)]">{t('investigation.rootCause')}</h3>
                <p className="text-[var(--sx-text-secondary)] leading-relaxed">
                  {detail.incident.rootCauseHypothesis}
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-[var(--sx-text)]">{t('investigation.recommendedNext')}</h3>
                <p className="text-[var(--sx-text-secondary)] leading-relaxed">
                  {detail.incident.riskAssessment.recommendedNextAction}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('responses')}
                  className="inline-flex items-center gap-1 text-[var(--sx-accent)] hover:opacity-80 font-medium pt-1 transition-opacity"
                >
                  <span>{t('investigation.reviewLinkedResponses', { count: detail.responses.length })}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>

          {/* Explainable Risk Formula Breakdown + Expandable Connected Timeline */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 sx-panel p-6 space-y-5">
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('investigation.riskCalcTitle')}</h3>
                  <p className="font-mono text-xs text-[var(--sx-accent)] mt-1">
                    {detail.incident.riskAssessment.formula}
                  </p>
                </div>

                {/* Interactive Proportional Contribution Strip */}
                <div className="space-y-2">
                  <div className="flex h-2.5 w-full rounded-full bg-[var(--sx-elevated)] overflow-hidden">
                    {detail.incident.riskAssessment.factors.map((f) =>
                      f.weightedScore > 0 ? (
                        <div
                          key={f.key}
                          title={`${f.label}: +${f.weightedScore}`}
                          style={{
                            width: `${f.weightedScore}%`,
                            backgroundColor: FACTOR_COLORS[f.key] ?? '#22D3EE',
                            opacity: focusedFactor && focusedFactor !== f.key ? 0.25 : 1,
                            transition: 'opacity 150ms',
                          }}
                        />
                      ) : null
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                    {detail.incident.riskAssessment.factors.map((f) => {
                      const active = focusedFactor === f.key;
                      return (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setFocusedFactor((prev) => (prev === f.key ? null : f.key))}
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md tabular-nums transition-colors ${
                            active
                              ? 'bg-[var(--sx-elevated)] text-[var(--sx-text)] font-medium'
                              : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-sm shrink-0"
                            style={{ backgroundColor: FACTOR_COLORS[f.key] ?? '#22D3EE' }}
                            aria-hidden="true"
                          />
                          <span>{f.key}: +{f.weightedScore}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-3 border-t border-[var(--sx-border)]">
                {detail.incident.riskAssessment.factors.map((f) => {
                  const dimmed = focusedFactor !== null && focusedFactor !== f.key;
                  return (
                    <div
                      key={f.key}
                      className={`space-y-1.5 transition-opacity duration-150 ${dimmed ? 'opacity-35' : 'opacity-100'}`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--sx-text)]">
                          {f.key} · {f.label} ({Math.round(f.weight * 100)}%)
                        </span>
                        <span className="font-mono tabular-nums text-[var(--sx-text-secondary)]">
                          {f.rawScore}/100 → +{f.weightedScore}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--sx-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${f.rawScore}%`,
                            backgroundColor: severityHex(
                              f.rawScore >= 75
                                ? 'critical'
                                : f.rawScore >= 50
                                  ? 'high'
                                  : f.rawScore >= 30
                                    ? 'moderate'
                                    : 'low'
                            ),
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-[var(--sx-text-muted)] leading-relaxed">{f.rationale}</p>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-[var(--sx-border)] space-y-1.5 text-[11px] text-[var(--sx-text-muted)]">
                <p className="font-medium text-[var(--sx-text-secondary)]">
                  {t('investigation.confidenceLine', {
                    confidence: statusLabel(detail.incident.riskAssessment.confidence, t),
                  })}
                </p>
                <p>{detail.incident.riskAssessment.explanation}</p>
                {detail.incident.riskAssessment.limitations.map((lim) => (
                  <p key={lim}>{t('investigation.limitationPrefix', { text: lim })}</p>
                ))}
              </div>
            </div>

            {/* Expandable Connected Event Timeline */}
            <div className="lg:col-span-5 sx-panel p-6 space-y-4">
              <div className="flex items-baseline justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('investigation.timeline.title')}</h3>
                  <p className="text-[11px] text-[var(--sx-text-muted)] mt-0.5">{t('investigation.timeline.subtitle')}</p>
                </div>
                <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">
                  {detail.events.length} {t('common.events')}
                </span>
              </div>
              <ol className="relative space-y-3 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-[var(--sx-border)]">
                {detail.events.map((ev, idx) => {
                  const isOpen = expandedEventId === ev.eventId;
                  return (
                    <li key={ev.eventId} className="relative flex gap-3.5 pl-0">
                      <span className="relative z-10 w-6 h-6 rounded-full bg-[var(--sx-elevated)] border border-[var(--sx-border-strong)] font-mono text-[10px] font-semibold text-[var(--sx-accent)] tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                        0{idx + 1}
                      </span>
                      <div className="min-w-0 flex-1 pb-3 border-b border-[var(--sx-border)] last:border-b-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => setExpandedEventId((prev) => (prev === ev.eventId ? null : ev.eventId))}
                          aria-expanded={isOpen}
                          className="w-full text-left space-y-1 group focus-visible:outline-none"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-medium text-[var(--sx-text)] group-hover:text-[var(--sx-accent)] truncate transition-colors">
                              {ev.eventSource.split('.')[0]}:{ev.eventName}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--sx-text-muted)] whitespace-nowrap tabular-nums shrink-0">
                              <span>{formatUtcTime(ev.eventTime).slice(11, 19)}</span>
                              {isOpen ? (
                                <ChevronUp className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3 h-3" aria-hidden="true" />
                              )}
                            </span>
                          </div>
                          <p
                            title={ev.resources[0]}
                            className="font-mono text-[11px] text-[var(--sx-text-muted)] truncate"
                          >
                            {ev.resources[0]}
                          </p>
                          <p className="text-[11px] text-[var(--sx-text-muted)]">
                            {ev.sourceIp} · {ev.awsRegion} ·{' '}
                            <span className={ev.outcome === 'denied' ? 'text-[#B45309] dark:text-[#FBBF24] font-medium' : 'text-[var(--sx-text-secondary)]'}>
                              {statusLabel(ev.outcome, t)}
                            </span>
                          </p>
                        </button>

                        {isOpen && (
                          <dl className="mt-2.5 p-3 rounded-lg bg-[var(--sx-code-bg)] border border-[var(--sx-border)] space-y-1.5 text-[11px]">
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">{t('investigation.timeline.eventId')}</dt>
                              <dd className="font-mono text-[var(--sx-text-secondary)] break-all">{ev.eventId}</dd>
                            </div>
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">{t('investigation.timeline.resources')}</dt>
                              <dd className="font-mono text-[var(--sx-text-secondary)] break-all">
                                {ev.resources.join(', ')}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">{t('investigation.timeline.userAgent')}</dt>
                              <dd className="font-mono text-[var(--sx-text-secondary)] break-all">
                                {ev.userAgent}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">{t('investigation.timeline.fullTimestamp')}</dt>
                              <dd className="font-mono text-[var(--sx-text-secondary)]">
                                {formatUtcTime(ev.eventTime)}
                              </dd>
                            </div>
                          </dl>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>

          {/* Embedded ShadowTrace Graph Preview */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('investigation.graphTitle')}</h3>
              <button
                type="button"
                onClick={() => onNavigate('graph')}
                className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium transition-opacity"
              >
                {t('investigation.openFullExplorer')}
              </button>
            </div>
            <AttackGraphCanvas
              nodes={graph?.nodes ?? []}
              edges={graph?.edges ?? []}
              heightClass="h-[380px]"
              showMiniMap={false}
              theme={theme}
            />
          </section>

          {/* Evidence & Responses Row */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="sx-panel p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('investigation.evidenceTitle')}</h3>
              <ul className="divide-y divide-[var(--sx-border)] font-mono text-[11px] text-[var(--sx-text-secondary)] break-all">
                {detail.incident.evidenceRefs.map((ref) => (
                  <li key={ref} className="py-2 first:pt-0 last:pb-0">
                    {ref}
                  </li>
                ))}
              </ul>
            </div>

            <div className="sx-panel p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('investigation.linkedResponsesTitle')}</h3>
              {detail.responses.length === 0 ? (
                <p className="text-xs text-[var(--sx-text-muted)]">{t('investigation.noLinkedResponses')}</p>
              ) : (
                <ul className="divide-y divide-[var(--sx-border)] text-xs">
                  {detail.responses.map((r) => (
                    <li key={r.id} className="py-2.5 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3">
                      <span className="text-[var(--sx-text-secondary)]">
                        {responseActionLabel(r.actionType, t)} — {r.title}
                      </span>
                      <span
                        className={`font-mono shrink-0 ${
                          r.status === 'approved'
                            ? 'text-[#15803D] dark:text-[#4ADE80]'
                            : r.status === 'rejected'
                              ? 'text-[#DC2626] dark:text-[#F87171]'
                              : 'text-[#B45309] dark:text-[#FBBF24]'
                        }`}
                      >
                        {statusLabel(r.status, t)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
