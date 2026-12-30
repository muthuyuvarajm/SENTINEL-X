import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Download,
  Play,
  RotateCcw,
  Search,
  StepForward,
} from 'lucide-react';
import type {
  DashboardMetrics,
  EvaluationMetrics,
  IdentityRecord,
  IncidentRecord,
  SeverityLevel,
  SimulationState,
} from '../../shared/types';
import type { SimulationScenarioSummary } from '../../lib/api';
import { downloadCsv } from '../../lib/download';
import { useTranslation } from 'react-i18next';
import {
  categoryLabel,
  formatShortTime,
  formatUtcTime,
  severityColorClass,
  severityHex,
  severityLabel,
  statusLabel,
} from '../../lib/format';
import { countBySeverity, SeverityFilterBar } from '../SeverityFilterBar';
import type { PageId, ThemeMode } from '../Layout';

interface OverviewPageProps {
  metrics: DashboardMetrics;
  incidents: IncidentRecord[];
  identities: IdentityRecord[];
  selectedSeverities: SeverityLevel[];
  onChangeSeverities: (next: SeverityLevel[]) => void;
  evaluation: EvaluationMetrics | null;
  scenarios: SimulationScenarioSummary[];
  simulationState: SimulationState | null;
  isSimulating: boolean;
  theme: ThemeMode;
  onRunScenario: (scenarioId: string, mode: 'full' | 'step') => void;
  onRequestReset: () => void;
  onInspectIncident: (incidentId: string) => void;
  onInspectIdentityByName: (identityName: string) => void;
  onNavigate: (page: PageId) => void;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function OverviewPage({
  metrics,
  incidents,
  identities,
  selectedSeverities,
  onChangeSeverities,
  evaluation,
  scenarios,
  simulationState,
  isSimulating,
  theme,
  onRunScenario,
  onRequestReset,
  onInspectIncident,
  onInspectIdentityByName,
  onNavigate,
  onNotify,
}: OverviewPageProps) {
  const { t } = useTranslation();
  const [selectedScenarioId, setSelectedScenarioId] = useState(
    scenarios[0]?.id ?? 'scn-payment-escalation'
  );
  const [eventQuery, setEventQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<'all' | 'synthetic_simulation' | 'synthetic_baseline' | 'synthetic_ingest'>('all');
  const [riskSort, setRiskSort] = useState<'desc' | 'asc'>('desc');

  const isDark = theme === 'dark';
  const gridStroke = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.07)';
  const tickFill = isDark ? '#8B98A9' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0B0F14' : '#FFFFFF',
    borderColor: isDark ? 'rgba(226,232,240,0.18)' : 'rgba(15,23,42,0.14)',
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#EEF2F6' : '#0F172A',
    boxShadow: isDark ? 'none' : '0 4px 14px rgba(15,23,42,0.08)',
  };

  const selectedScenario =
    scenarios.find((s) => s.id === selectedScenarioId) ?? scenarios[0];

  const kpis: Array<{
    label: string;
    value: number;
    sub: string;
    accent: string;
    target: PageId;
  }> = [
    {
      label: t('overview.kpi.monitoredIdentities'),
      value: metrics.totalIdentities,
      sub: t('overview.kpi.highRiskSub', { count: metrics.highRiskIdentities }),
      accent: 'text-[var(--sx-text)]',
      target: 'identities',
    },
    {
      label: t('overview.kpi.activeIncidents'),
      value: metrics.activeIncidents,
      sub: t('overview.kpi.awaitingApprovalSub', { count: metrics.pendingResponses }),
      accent: metrics.activeIncidents > 0 ? 'text-[var(--sx-accent)]' : 'text-[var(--sx-text)]',
      target: 'investigation',
    },
    {
      label: t('overview.kpi.criticalFindings'),
      value: metrics.criticalFindings,
      sub: t('overview.kpi.totalFindingsSub', { count: metrics.openFindings }),
      accent: metrics.criticalFindings > 0 ? 'text-[#DC2626] dark:text-[#F87171]' : 'text-[var(--sx-text)]',
      target: 'identities',
    },
    {
      label: t('overview.kpi.decoyInteractions'),
      value: metrics.honeyInteractions,
      sub: t('overview.kpi.syntheticEventsSub', { count: metrics.totalEvents }),
      accent: metrics.honeyInteractions > 0 ? 'text-[#B45309] dark:text-[#FBBF24]' : 'text-[var(--sx-text)]',
      target: 'deception',
    },
  ];

  const incidentSeverityCounts = useMemo(() => countBySeverity(incidents), [incidents]);
  const identitySeverityCounts = useMemo(() => countBySeverity(identities), [identities]);

  const identitySeverityByName = useMemo(() => {
    const map = new Map<string, SeverityLevel>();
    for (const identity of identities) {
      map.set(identity.name, identity.severity);
    }
    return map;
  }, [identities]);

  const sortedIncidents = useMemo(() => {
    const filtered =
      selectedSeverities.length === 0
        ? incidents
        : incidents.filter((inc) => selectedSeverities.includes(inc.severity));
    const copy = [...filtered];
    copy.sort((a, b) =>
      riskSort === 'desc' ? b.riskScore - a.riskScore : a.riskScore - b.riskScore
    );
    return copy;
  }, [incidents, selectedSeverities, riskSort]);

  const filteredIdentities = useMemo(() => {
    const filtered =
      selectedSeverities.length === 0
        ? identities
        : identities.filter((id) => selectedSeverities.includes(id.severity));
    return [...filtered].sort((a, b) =>
      riskSort === 'desc' ? b.riskScore - a.riskScore : a.riskScore - b.riskScore
    );
  }, [identities, selectedSeverities, riskSort]);

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return metrics.recentEvents.filter((ev) => {
      const matchesOrigin = originFilter === 'all' || ev.origin === originFilter;
      const matchesSeverity =
        selectedSeverities.length === 0 ||
        (identitySeverityByName.get(ev.identityName) !== undefined &&
          selectedSeverities.includes(identitySeverityByName.get(ev.identityName)!));
      const matchesQuery =
        !q ||
        ev.identityName.toLowerCase().includes(q) ||
        ev.eventName.toLowerCase().includes(q) ||
        ev.awsRegion.toLowerCase().includes(q) ||
        ev.sourceIp.toLowerCase().includes(q);
      return matchesOrigin && matchesSeverity && matchesQuery;
    });
  }, [metrics.recentEvents, eventQuery, originFilter, selectedSeverities, identitySeverityByName]);

  const handleExportEventsCsv = () => {
    downloadCsv(
      'sentinelx-security-events.csv',
      ['Event ID', 'Timestamp (UTC)', 'Identity', 'Service', 'Action', 'Region', 'Source IP', 'Outcome', 'Origin'],
      filteredEvents.map((ev) => [
        ev.eventId,
        formatUtcTime(ev.eventTime),
        ev.identityName,
        ev.eventSource,
        ev.eventName,
        ev.awsRegion,
        ev.sourceIp,
        ev.outcome,
        ev.origin,
      ])
    );
    onNotify(t('toasts.eventsExported', { count: filteredEvents.length }), 'success');
  };

  const maxCategoryCount = Math.max(
    1,
    ...metrics.findingsByCategory.map((item) => item.count)
  );

  const progressRatio =
    simulationState && simulationState.totalSteps > 0
      ? Math.min(100, Math.round((simulationState.currentStepIndex / simulationState.totalSteps) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Intro & Scenario Control Toolbar */}
      <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-6 pb-6 border-b border-[var(--sx-border)]">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-medium text-[var(--sx-accent)]">
            {t('overview.eyebrow')}
          </p>
          <h1 className="text-2xl lg:text-[28px] leading-tight font-bold tracking-tight text-[var(--sx-text)]">
            {t('overview.headline')}
          </h1>
          <p className="text-sm text-[var(--sx-text-secondary)] leading-relaxed">
            {t('overview.subheadline')}
          </p>
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <label className="sr-only" htmlFor="scenario-selector">
              {t('overview.scenarioLabel')}
            </label>
            <select
              id="scenario-selector"
              value={selectedScenarioId}
              onChange={(e) => setSelectedScenarioId(e.target.value)}
              className="sx-input px-3 py-2 text-xs min-h-[38px]"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isSimulating}
              onClick={() => onRunScenario(selectedScenarioId, 'step')}
              className="sx-btn-secondary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <StepForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('common.stepEvent')}</span>
            </button>
            <button
              type="button"
              disabled={isSimulating}
              onClick={() => onRunScenario(selectedScenarioId, 'full')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSimulating ? t('common.running') : t('common.runScenario')}</span>
            </button>
            <button
              type="button"
              disabled={isSimulating}
              onClick={onRequestReset}
              className="sx-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px] sm:hidden"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('common.reset')}</span>
            </button>
          </div>
          {selectedScenario && (
            <p className="text-[11px] text-[var(--sx-text-muted)] text-left sm:text-right max-w-md truncate" title={selectedScenario.description}>
              {t('overview.scenarioMeta', { steps: selectedScenario.stepCount })}{' '}
              <span className="font-mono text-[var(--sx-text-secondary)]">
                {selectedScenario.targetIdentityName}
              </span>
            </p>
          )}
        </div>
      </section>

      {/* Unified Hairline KPI Strip */}
      <section className="sx-panel overflow-hidden grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--sx-border)]">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.target)}
            className="group px-6 py-5 text-left space-y-2 hover:bg-[var(--sx-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--sx-accent)]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[var(--sx-text-muted)] group-hover:text-[var(--sx-text-secondary)] transition-colors">
                {kpi.label}
              </p>
              <ArrowUpRight
                className="w-3.5 h-3.5 text-[var(--sx-text-muted)] opacity-50 group-hover:opacity-100 group-hover:text-[var(--sx-accent)] transition-all shrink-0"
                aria-hidden="true"
              />
            </div>
            <p className={`font-mono text-3xl font-semibold tabular-nums tracking-tight ${kpi.accent}`}>
              {kpi.value}
            </p>
            <p className="text-xs text-[var(--sx-text-muted)] tabular-nums">{kpi.sub}</p>
          </button>
        ))}
      </section>

      {/* Active Scenario Progress Rail */}
      {simulationState && simulationState.lastScenarioName && (
        <section className="sx-panel px-5 py-3.5 space-y-2.5 text-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[var(--sx-text)] font-medium truncate">
                {t('overview.progress.lastScenario', { name: simulationState.lastScenarioName })}
              </p>
              <p className="text-[var(--sx-text-muted)] mt-0.5 tabular-nums">
                {t('overview.progress.summary', {
                  current: simulationState.currentStepIndex,
                  total: simulationState.totalSteps,
                })}{' '}
                <span className="capitalize text-[var(--sx-text-secondary)]">
                  {statusLabel(simulationState.status, t)}
                </span>
                {selectedScenario ? ` · ${t('overview.progress.target', { name: selectedScenario.targetIdentityName })}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('graph')}
              className="inline-flex items-center gap-1 text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap shrink-0 transition-opacity"
            >
              <span>{t('overview.progress.exploreGraph')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--sx-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--sx-accent)] transition-all duration-300"
              style={{ width: `${progressRatio}%` }}
            />
          </div>
        </section>
      )}

      {/* Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 sx-panel p-5 flex flex-col">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('overview.charts.riskDistribution')}</h2>
            <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">
              {t('overview.charts.rolesCount', { count: metrics.totalIdentities })}
            </span>
          </div>
          <div className="h-[232px] w-full">
            <ResponsiveContainer width="100%" height={232}>
              <BarChart
                data={metrics.riskDistribution.map((d) => {
                  const match = d.band.match(/^(low|moderate|high|critical)\s*(\(.*\))?$/i);
                  const localizedBand = match
                    ? `${severityLabel(match[1].toLowerCase() as SeverityLevel, t)}${match[2] ? ` ${match[2]}` : ''}`
                    : d.band;
                  return { ...d, localizedBand };
                })}
                margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
              >
                <CartesianGrid stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="localizedBand"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.04)' }}
                  contentStyle={tooltipStyle}
                />
                <Bar dataKey="count" name={t('common.roles')} radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {metrics.riskDistribution.map((entry) => (
                    <Cell key={entry.band} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 sx-panel p-5 flex flex-col">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('overview.charts.eventVolume')}</h2>
            <span className="text-xs text-[var(--sx-text-muted)]">
              {t('overview.charts.eventVolumeSub')}
            </span>
          </div>
          <div className="h-[232px] w-full">
            <ResponsiveContainer width="100%" height={232}>
              <AreaChart
                data={metrics.eventTimeline}
                margin={{ top: 8, right: 12, left: -20, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="sxNormalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={isDark ? 0.26 : 0.18} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="sxSuspiciousGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#EF4444" stopOpacity={isDark ? 0.28 : 0.2} />
                    <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickFill, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={28}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="normal"
                  name={t('overview.charts.normalSeries')}
                  stroke="#3B82F6"
                  fill="url(#sxNormalGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="suspicious"
                  name={t('overview.charts.suspiciousSeries')}
                  stroke="#EF4444"
                  fill="url(#sxSuspiciousGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Multi-Select Risk Severity Filter Bar */}
      <SeverityFilterBar
        selected={selectedSeverities}
        onChange={onChangeSeverities}
        incidentCounts={incidentSeverityCounts}
        identityCounts={identitySeverityCounts}
        filteredIncidentsCount={sortedIncidents.length}
        filteredIdentitiesCount={filteredIdentities.length}
        totalIncidentsCount={incidents.length}
        totalIdentitiesCount={identities.length}
      />

      {/* Active Incidents + Signal Mix & Benchmarks */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          <div className="sx-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sx-border)] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('overview.incidents.title')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('investigation')}
              className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
            >
              {t('overview.incidents.openInvestigation')}
            </button>
          </div>
          {sortedIncidents.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div>
                <p className="text-sm text-[var(--sx-text)] font-medium">
                  {incidents.length === 0
                    ? t('overview.incidents.emptyTitle')
                    : t('overview.incidents.filteredEmptyTitle')}
                </p>
                <p className="text-xs text-[var(--sx-text-muted)] mt-1">
                  {incidents.length === 0
                    ? t('overview.incidents.emptyDesc')
                    : t('overview.incidents.filteredEmptyDesc')}
                </p>
              </div>
              {incidents.length === 0 ? (
                <button
                  type="button"
                  disabled={isSimulating}
                  onClick={() => onRunScenario(selectedScenarioId, 'full')}
                  className="sx-btn-secondary px-4 py-2 text-xs"
                >
                  {t('overview.incidents.runSelected')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onChangeSeverities([])}
                  className="sx-btn-secondary px-4 py-2 text-xs"
                >
                  {t('overview.incidents.clearFilter')}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                    <th className="py-2.5 px-5 font-medium">{t('common.incident')}</th>
                    <th className="py-2.5 px-4 font-medium">{t('common.identity')}</th>
                    <th className="py-2.5 px-4 font-medium">{t('common.severity')}</th>
                    <th className="py-2.5 px-4 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => setRiskSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                        className="inline-flex items-center gap-1 hover:text-[var(--sx-text)] transition-colors"
                      >
                        <span>{t('common.risk')}</span>
                        {riskSort === 'desc' ? (
                          <ArrowDown className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <ArrowUp className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                    </th>
                    <th className="py-2.5 px-5 font-medium text-right">{t('common.action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sx-border)]">
                  {sortedIncidents.slice(0, 6).map((inc) => (
                    <tr key={inc.id} className="sx-table-row">
                      <td className="py-3 px-5">
                        <p className="font-medium text-[var(--sx-text)]">{inc.title}</p>
                        <p className="text-[var(--sx-text-muted)] mt-0.5 tabular-nums">
                          {t('overview.incidents.metaLine', {
                            events: inc.eventIds.length,
                            findings: inc.findingIds.length,
                          })}{' '}
                          <span className="capitalize">{statusLabel(inc.status, t)}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectIdentityByName(inc.primaryIdentityName)}
                          className="text-[var(--sx-text-secondary)] hover:text-[var(--sx-accent)] hover:underline transition-colors"
                          title={t('overview.incidents.inspectIdentityTitle', { name: inc.primaryIdentityName })}
                        >
                          {inc.primaryIdentityName}
                        </button>
                      </td>
                      <td className={`py-3 px-4 font-medium whitespace-nowrap ${severityColorClass(inc.severity)}`}>
                        {severityLabel(inc.severity, t)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1">
                          <span className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                            {inc.riskScore}/100
                          </span>
                          <span className="w-14 h-1 rounded-full bg-[var(--sx-elevated)] overflow-hidden block">
                            <span
                              className="block h-full rounded-full"
                              style={{
                                width: `${inc.riskScore}%`,
                                backgroundColor: severityHex(inc.severity),
                              }}
                            />
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectIncident(inc.id)}
                          className="text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
                        >
                          {t('overview.incidents.investigate')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>

          {/* Monitored Identities filtered by risk severity */}
          <div className="sx-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sx-border)] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('overview.identities.title')}</h2>
                <p className="text-xs text-[var(--sx-text-muted)] mt-0.5 tabular-nums">
                  {t('overview.identities.shownCount', {
                    shown: filteredIdentities.length,
                    total: identities.length,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('identities')}
                className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
              >
                {t('overview.identities.openIntelligence')}
              </button>
            </div>
            {filteredIdentities.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm text-[var(--sx-text)] font-medium">
                  {t('overview.identities.emptyFiltered')}
                </p>
                <button
                  type="button"
                  onClick={() => onChangeSeverities([])}
                  className="text-xs text-[var(--sx-accent)] hover:underline font-medium"
                >
                  {t('overview.incidents.clearFilter')}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                      <th className="py-2.5 px-5 font-medium">{t('common.identity')}</th>
                      <th className="py-2.5 px-4 font-medium">{t('common.team')}</th>
                      <th className="py-2.5 px-4 font-medium">{t('common.severity')}</th>
                      <th className="py-2.5 px-5 font-medium text-right">{t('common.risk')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sx-border)]">
                    {filteredIdentities.slice(0, 8).map((identity) => (
                      <tr key={identity.id} className="sx-table-row">
                        <td className="py-2.5 px-5 font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onInspectIdentityByName(identity.name)}
                            className="text-[var(--sx-text)] hover:text-[var(--sx-accent)] hover:underline transition-colors"
                          >
                            {identity.name}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-[var(--sx-text-secondary)] whitespace-nowrap">
                          {identity.ownerTeam}
                        </td>
                        <td className={`py-2.5 px-4 font-medium whitespace-nowrap ${severityColorClass(identity.severity)}`}>
                          {severityLabel(identity.severity, t)}
                        </td>
                        <td className="py-2.5 px-5 text-right whitespace-nowrap">
                          <span className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                            {identity.riskScore}/100
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 space-y-6">
          <div className="sx-panel p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('overview.signalMix.title')}</h2>
              <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
                {t('overview.signalMix.subtitle')}
              </p>
            </div>
            <div className="space-y-3 text-xs">
              {metrics.findingsByCategory.map((item) => {
                const color =
                  item.category === 'Honey Interaction'
                    ? '#EF4444'
                    : item.category === 'Permission Drift'
                      ? '#D97706'
                      : isDark
                        ? '#22D3EE'
                        : '#0E7490';
                const widthPct = item.count === 0 ? 0 : Math.max(8, Math.round((item.count / maxCategoryCount) * 100));
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--sx-text-secondary)]">{categoryLabel(item.category, t)}</span>
                      <span className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--sx-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${widthPct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="sx-panel p-5 space-y-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('overview.benchmarks.title')}</h2>
              <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
                {t('overview.benchmarks.subtitle', { count: evaluation?.datasetSize ?? 18 })}
              </p>
            </div>
            {evaluation ? (
              <dl className="divide-y divide-[var(--sx-border)] text-xs">
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">{t('overview.benchmarks.precisionRecall')}</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                    {evaluation.precision}% / {evaluation.recall}%
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">{t('overview.benchmarks.f1Score')}</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-accent)] font-medium">
                    {evaluation.f1Score}%
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">{t('overview.benchmarks.falsePositiveRate')}</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                    {evaluation.falsePositiveRate}%
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">{t('overview.benchmarks.avgLatency')}</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                    {evaluation.avgDetectionLatencyMs} ms
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-xs text-[var(--sx-text-muted)]">{t('overview.benchmarks.loading')}</p>
            )}
            <p className="text-[11px] text-[var(--sx-text-muted)] tabular-nums pt-1">
              TP {evaluation?.truePositives ?? 0} · TN {evaluation?.trueNegatives ?? 0} · FP {evaluation?.falsePositives ?? 0} · FN {evaluation?.falseNegatives ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Recent Event Feed with Search, Origin Filter & CSV Export */}
      <section className="sx-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sx-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('overview.recentEvents.title')}</h2>
            <p className="text-xs text-[var(--sx-text-muted)] mt-0.5 tabular-nums">
              {t('overview.recentEvents.shownCount', {
                shown: filteredEvents.length,
                total: metrics.recentEvents.length,
              })}
            </p>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 sm:flex-none">
              <Search
                className="w-3.5 h-3.5 text-[var(--sx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <label htmlFor="overview-event-search" className="sr-only">
                {t('overview.recentEvents.searchAria')}
              </label>
              <input
                id="overview-event-search"
                type="search"
                value={eventQuery}
                onChange={(e) => setEventQuery(e.target.value)}
                placeholder={t('overview.recentEvents.searchPlaceholder')}
                className="sx-input pl-8 pr-3 py-1.5 text-xs w-full sm:w-52 min-h-[36px]"
              />
            </div>
            <div className="sx-segmented flex items-center gap-1">
              {([
                ['all', t('origin.all')],
                ['synthetic_simulation', t('origin.simulated')],
                ['synthetic_baseline', t('origin.baseline')],
                ['synthetic_ingest', t('origin.ingested')],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setOriginFilter(value)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    originFilter === value
                      ? 'sx-segmented-active'
                      : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleExportEventsCsv}
              disabled={filteredEvents.length === 0}
              className="sx-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50 whitespace-nowrap min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('common.exportCsv')}</span>
            </button>
          </div>
        </div>
        {filteredEvents.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs text-[var(--sx-text-secondary)]">{t('overview.recentEvents.empty')}</p>
            <button
              type="button"
              onClick={() => {
                setEventQuery('');
                setOriginFilter('all');
                onChangeSeverities([]);
              }}
              className="text-xs text-[var(--sx-accent)] hover:underline font-medium"
            >
              {t('common.resetFilters')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                  <th className="py-2.5 px-5 font-medium">{t('common.time')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('common.identity')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('common.operation')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('common.region')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('common.sourceIp')}</th>
                  <th className="py-2.5 px-5 font-medium">{t('common.origin')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sx-border)]">
                {filteredEvents.map((ev) => (
                  <tr key={ev.eventId} className="sx-table-row">
                    <td className="py-2.5 px-5 font-mono tabular-nums text-[var(--sx-text-muted)] whitespace-nowrap">
                      {formatShortTime(ev.eventTime)}
                    </td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectIdentityByName(ev.identityName)}
                        className="text-[var(--sx-text)] hover:text-[var(--sx-accent)] hover:underline transition-colors"
                      >
                        {ev.identityName}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[var(--sx-text-secondary)] whitespace-nowrap">
                      {ev.eventSource.split('.')[0]}:{ev.eventName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[var(--sx-text-muted)] whitespace-nowrap">
                      {ev.awsRegion}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[var(--sx-text-muted)] whitespace-nowrap">
                      {ev.sourceIp}
                    </td>
                    <td
                      className={`py-2.5 px-5 whitespace-nowrap ${
                        ev.origin === 'synthetic_simulation'
                          ? 'text-[#B45309] dark:text-[#FBBF24] font-medium'
                          : 'text-[var(--sx-text-muted)]'
                      }`}
                    >
                      {ev.origin === 'synthetic_simulation'
                        ? t('origin.simulatedAttack')
                        : ev.origin === 'synthetic_baseline'
                          ? t('origin.baseline')
                          : t('origin.ingested')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
