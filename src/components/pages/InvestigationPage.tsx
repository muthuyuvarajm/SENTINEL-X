import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Download } from 'lucide-react';
import type { IncidentRecord, SeverityLevel } from '../../shared/types';
import { api, type IncidentDetailResponse, type IncidentGraphResponse } from '../../lib/api';
import { downloadJson } from '../../lib/download';
import { AttackGraphCanvas } from '../AttackGraphCanvas';
import {
  formatUtcTime,
  responseActionLabel,
  severityColorClass,
  severityHex,
  severityLabel,
} from '../../lib/format';
import type { PageId, ThemeMode } from '../Layout';

interface InvestigationPageProps {
  incidents: IncidentRecord[];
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
  const clamped = Math.max(0, Math.min(100, score));
  const r = 36;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - clamped / 100);
  const stroke = severityHex(severity);

  return (
    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center" aria-label={`Risk score ${clamped} out of 100`}>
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
  selectedIncidentId,
  onSelectIncident,
  onInspectIdentityByName,
  onNavigate,
  onNotify,
  theme,
}: InvestigationPageProps) {
  const activeId = selectedIncidentId ?? incidents[0]?.id ?? null;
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
        if (mounted) setError(err instanceof Error ? err.message : 'Unable to load incident.');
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
    onNotify(`Exported dossier for ${detail.incident.id}.`, 'success');
  };

  if (incidents.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">Incident Investigation</h1>
        <div className="sx-panel p-10 text-center space-y-3">
          <div>
            <p className="text-sm font-medium text-[var(--sx-text)]">No incidents available to investigate</p>
            <p className="text-xs text-[var(--sx-text-muted)] mt-1">
              Run a simulation scenario from Security Overview or the top bar to generate a correlated incident dossier.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="sx-btn-secondary px-4 py-2 text-xs"
          >
            Go to Security Overview
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">Incident Investigation</h1>
          <p className="text-sm text-[var(--sx-text-muted)] mt-1">
            Evidence-backed root-cause hypothesis, explainable risk formula breakdown, expandable timeline, and linked responses.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <label htmlFor="inv-select" className="sr-only">
            Choose incident
          </label>
          <select
            id="inv-select"
            value={activeId ?? ''}
            onChange={(e) => onSelectIncident(e.target.value)}
            className="sx-input px-3 py-2 text-xs min-h-[38px]"
          >
            {incidents.map((inc) => (
              <option key={inc.id} value={inc.id}>
                {inc.title} · {inc.riskScore}/100
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportDossier}
            disabled={!detail}
            className="sx-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50 whitespace-nowrap min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {loading && !detail ? (
        <div className="sx-panel p-8 text-xs text-[var(--sx-text-muted)]">
          Loading investigation dossier…
        </div>
      ) : detail ? (
        <>
          {/* Summary Banner with Radial Risk Gauge */}
          <section className="sx-panel p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-1.5 max-w-3xl">
                <p className="text-xs text-[var(--sx-text-muted)]">
                  <span className="font-mono">{detail.incident.id}</span> · Status:{' '}
                  <span className="capitalize text-[var(--sx-text)]">{detail.incident.status}</span> · Primary Identity:{' '}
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
                  <p className="text-xs text-[var(--sx-text-muted)]">Explainable Risk</p>
                  <p className={`text-sm font-semibold mt-0.5 ${severityColorClass(detail.incident.severity)}`}>
                    {severityLabel(detail.incident.severity)}
                  </p>
                  {detail.incident.riskAssessment.decoyOverrideTriggered && (
                    <p className="text-[11px] text-[var(--sx-text-muted)] mt-0.5">
                      Decoy floor active
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Attack Stage Sequence */}
            {detail.incident.attackStages.length > 0 && (
              <div className="pt-4 border-t border-[var(--sx-border)]">
                <p className="text-[11px] text-[var(--sx-text-muted)] font-medium mb-2">
                  Correlated Attack Sequence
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
                <h3 className="font-semibold text-[var(--sx-text)]">Root-Cause Hypothesis</h3>
                <p className="text-[var(--sx-text-secondary)] leading-relaxed">
                  {detail.incident.rootCauseHypothesis}
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-[var(--sx-text)]">Recommended Next Action</h3>
                <p className="text-[var(--sx-text-secondary)] leading-relaxed">
                  {detail.incident.riskAssessment.recommendedNextAction}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('responses')}
                  className="inline-flex items-center gap-1 text-[var(--sx-accent)] hover:opacity-80 font-medium pt-1 transition-opacity"
                >
                  <span>Review Linked Responses ({detail.responses.length})</span>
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
                  <h3 className="text-sm font-semibold text-[var(--sx-text)]">Explainable Risk Calculation</h3>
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
                  Confidence: <span className="capitalize">{detail.incident.riskAssessment.confidence}</span> · Source: deterministic correlation engine
                </p>
                <p>{detail.incident.riskAssessment.explanation}</p>
                {detail.incident.riskAssessment.limitations.map((lim) => (
                  <p key={lim}>Limitation: {lim}</p>
                ))}
              </div>
            </div>

            {/* Expandable Connected Event Timeline */}
            <div className="lg:col-span-5 sx-panel p-6 space-y-4">
              <div className="flex items-baseline justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--sx-text)]">Chronological Event Timeline</h3>
                  <p className="text-[11px] text-[var(--sx-text-muted)] mt-0.5">Click any event to inspect details</p>
                </div>
                <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">
                  {detail.events.length} events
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
                              {ev.outcome}
                            </span>
                          </p>
                        </button>

                        {isOpen && (
                          <dl className="mt-2.5 p-3 rounded-lg bg-[var(--sx-code-bg)] border border-[var(--sx-border)] space-y-1.5 text-[11px]">
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">Event ID</dt>
                              <dd className="font-mono text-[var(--sx-text-secondary)] break-all">{ev.eventId}</dd>
                            </div>
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">Resources</dt>
                              <dd className="font-mono text-[var(--sx-text-secondary)] break-all">
                                {ev.resources.join(', ')}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">User Agent</dt>
                              <dd className="font-mono text-[var(--sx-text-secondary)] break-all">
                                {ev.userAgent}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[var(--sx-text-muted)]">Timestamp (Full UTC)</dt>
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
              <h3 className="text-sm font-semibold text-[var(--sx-text)]">Correlated Attack Graph</h3>
              <button
                type="button"
                onClick={() => onNavigate('graph')}
                className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium transition-opacity"
              >
                Open Full Explorer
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
              <h3 className="text-sm font-semibold text-[var(--sx-text)]">Evidence References (Simulated S3)</h3>
              <ul className="divide-y divide-[var(--sx-border)] font-mono text-[11px] text-[var(--sx-text-secondary)] break-all">
                {detail.incident.evidenceRefs.map((ref) => (
                  <li key={ref} className="py-2 first:pt-0 last:pb-0">
                    {ref}
                  </li>
                ))}
              </ul>
            </div>

            <div className="sx-panel p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--sx-text)]">Linked Response Recommendations</h3>
              {detail.responses.length === 0 ? (
                <p className="text-xs text-[var(--sx-text-muted)]">No response recommendations linked yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--sx-border)] text-xs">
                  {detail.responses.map((r) => (
                    <li key={r.id} className="py-2.5 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3">
                      <span className="text-[var(--sx-text-secondary)]">
                        {responseActionLabel(r.actionType)} — {r.title}
                      </span>
                      <span
                        className={`font-mono shrink-0 capitalize ${
                          r.status === 'approved'
                            ? 'text-[#15803D] dark:text-[#4ADE80]'
                            : r.status === 'rejected'
                              ? 'text-[#DC2626] dark:text-[#F87171]'
                              : 'text-[#B45309] dark:text-[#FBBF24]'
                        }`}
                      >
                        {r.status}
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
