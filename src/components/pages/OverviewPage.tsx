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
  IncidentRecord,
  SimulationState,
} from '../../shared/types';
import type { SimulationScenarioSummary } from '../../lib/api';
import { downloadCsv } from '../../lib/download';
import { formatShortTime, formatUtcTime, severityColorClass, severityHex, severityLabel } from '../../lib/format';
import type { PageId, ThemeMode } from '../Layout';

interface OverviewPageProps {
  metrics: DashboardMetrics;
  incidents: IncidentRecord[];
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
      label: 'Monitored Identities',
      value: metrics.totalIdentities,
      sub: `${metrics.highRiskIdentities} high risk`,
      accent: 'text-[var(--sx-text)]',
      target: 'identities',
    },
    {
      label: 'Active Incidents',
      value: metrics.activeIncidents,
      sub: `${metrics.pendingResponses} awaiting approval`,
      accent: metrics.activeIncidents > 0 ? 'text-[var(--sx-accent)]' : 'text-[var(--sx-text)]',
      target: 'investigation',
    },
    {
      label: 'Critical Findings',
      value: metrics.criticalFindings,
      sub: `${metrics.openFindings} total findings`,
      accent: metrics.criticalFindings > 0 ? 'text-[#DC2626] dark:text-[#F87171]' : 'text-[var(--sx-text)]',
      target: 'identities',
    },
    {
      label: 'Decoy Interactions',
      value: metrics.honeyInteractions,
      sub: `${metrics.totalEvents} synthetic events`,
      accent: metrics.honeyInteractions > 0 ? 'text-[#B45309] dark:text-[#FBBF24]' : 'text-[var(--sx-text)]',
      target: 'deception',
    },
  ];

  const sortedIncidents = useMemo(() => {
    const copy = [...incidents];
    copy.sort((a, b) =>
      riskSort === 'desc' ? b.riskScore - a.riskScore : a.riskScore - b.riskScore
    );
    return copy;
  }, [incidents, riskSort]);

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return metrics.recentEvents.filter((ev) => {
      const matchesOrigin = originFilter === 'all' || ev.origin === originFilter;
      const matchesQuery =
        !q ||
        ev.identityName.toLowerCase().includes(q) ||
        ev.eventName.toLowerCase().includes(q) ||
        ev.awsRegion.toLowerCase().includes(q) ||
        ev.sourceIp.toLowerCase().includes(q);
      return matchesOrigin && matchesQuery;
    });
  }, [metrics.recentEvents, eventQuery, originFilter]);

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
    onNotify(`Exported ${filteredEvents.length} security events to CSV.`, 'success');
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
            Sentinel X · Simulated Lab Environment (Synthetic CloudTrail Telemetry)
          </p>
          <h1 className="text-2xl lg:text-[28px] leading-tight font-bold tracking-tight text-[var(--sx-text)]">
            Detect the Deviation. Reconstruct the Attack. Recommend the Response.
          </h1>
          <p className="text-sm text-[var(--sx-text-secondary)] leading-relaxed">
            Unified Identity-to-Incident correlation across behavioral baselines, IAM permission drift, synthetic honey identities, and human-approved response workflows.
          </p>
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <label className="sr-only" htmlFor="scenario-selector">
              Simulation scenario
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
              <span>Step Event</span>
            </button>
            <button
              type="button"
              disabled={isSimulating}
              onClick={() => onRunScenario(selectedScenarioId, 'full')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSimulating ? 'Running…' : 'Run Scenario'}</span>
            </button>
            <button
              type="button"
              disabled={isSimulating}
              onClick={onRequestReset}
              className="sx-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px] sm:hidden"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
          {selectedScenario && (
            <p className="text-[11px] text-[var(--sx-text-muted)] text-left sm:text-right max-w-md truncate" title={selectedScenario.description}>
              {selectedScenario.stepCount} steps · Target:{' '}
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
                Last scenario: {simulationState.lastScenarioName}
              </p>
              <p className="text-[var(--sx-text-muted)] mt-0.5 tabular-nums">
                Progress {simulationState.currentStepIndex}/{simulationState.totalSteps} steps ·{' '}
                Status: <span className="capitalize text-[var(--sx-text-secondary)]">{simulationState.status}</span>
                {selectedScenario ? ` · Target: ${selectedScenario.targetIdentityName}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('graph')}
              className="inline-flex items-center gap-1 text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap shrink-0 transition-opacity"
            >
              <span>Explore Attack Graph</span>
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
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">Identity Risk Distribution</h2>
            <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">
              {metrics.totalIdentities} roles
            </span>
          </div>
          <div className="h-[232px] w-full">
            <ResponsiveContainer width="100%" height={232}>
              <BarChart
                data={metrics.riskDistribution}
                margin={{ top: 8, right: 8, left: -20, bottom: 4 }}
              >
                <CartesianGrid stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="band"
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
                <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={44}>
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
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">Security Event Volume</h2>
            <span className="text-xs text-[var(--sx-text-muted)]">
              Baseline vs suspicious detections (UTC)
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
                  name="Baseline / Normal"
                  stroke="#3B82F6"
                  fill="url(#sxNormalGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="suspicious"
                  name="Flagged Suspicious"
                  stroke="#EF4444"
                  fill="url(#sxSuspiciousGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Active Incidents + Signal Mix & Benchmarks */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 sx-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sx-border)] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">Correlated Incidents</h2>
            <button
              type="button"
              onClick={() => onNavigate('investigation')}
              className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
            >
              Open Investigation View
            </button>
          </div>
          {sortedIncidents.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div>
                <p className="text-sm text-[var(--sx-text)] font-medium">No active incidents</p>
                <p className="text-xs text-[var(--sx-text-muted)] mt-1">
                  All monitored identities match their learned Identity DNA baselines.
                </p>
              </div>
              <button
                type="button"
                disabled={isSimulating}
                onClick={() => onRunScenario(selectedScenarioId, 'full')}
                className="sx-btn-secondary px-4 py-2 text-xs"
              >
                Run Selected Scenario
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                    <th className="py-2.5 px-5 font-medium">Incident</th>
                    <th className="py-2.5 px-4 font-medium">Identity</th>
                    <th className="py-2.5 px-4 font-medium">Severity</th>
                    <th className="py-2.5 px-4 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => setRiskSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                        className="inline-flex items-center gap-1 hover:text-[var(--sx-text)] transition-colors"
                      >
                        <span>Risk</span>
                        {riskSort === 'desc' ? (
                          <ArrowDown className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <ArrowUp className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                    </th>
                    <th className="py-2.5 px-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sx-border)]">
                  {sortedIncidents.slice(0, 6).map((inc) => (
                    <tr key={inc.id} className="sx-table-row">
                      <td className="py-3 px-5">
                        <p className="font-medium text-[var(--sx-text)]">{inc.title}</p>
                        <p className="text-[var(--sx-text-muted)] mt-0.5 tabular-nums">
                          {inc.eventIds.length} events · {inc.findingIds.length} findings ·{' '}
                          <span className="capitalize">{inc.status}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectIdentityByName(inc.primaryIdentityName)}
                          className="text-[var(--sx-text-secondary)] hover:text-[var(--sx-accent)] hover:underline transition-colors"
                          title={`Inspect Identity DNA for ${inc.primaryIdentityName}`}
                        >
                          {inc.primaryIdentityName}
                        </button>
                      </td>
                      <td className={`py-3 px-4 font-medium whitespace-nowrap ${severityColorClass(inc.severity)}`}>
                        {severityLabel(inc.severity)}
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
                          Investigate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="xl:col-span-4 space-y-6">
          <div className="sx-panel p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">Findings by Signal</h2>
              <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
                Distribution across Identity DNA, IAM drift, and honey decoys.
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
                      <span className="text-[var(--sx-text-secondary)]">{item.category}</span>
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
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">Measured Detection Benchmarks</h2>
              <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
                Live evaluation on {evaluation?.datasetSize ?? 18} labeled synthetic events.
              </p>
            </div>
            {evaluation ? (
              <dl className="divide-y divide-[var(--sx-border)] text-xs">
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">Precision / Recall</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                    {evaluation.precision}% / {evaluation.recall}%
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">F1 Score</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-accent)] font-medium">
                    {evaluation.f1Score}%
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">False Positive Rate</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                    {evaluation.falsePositiveRate}%
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <dt className="text-[var(--sx-text-muted)]">Avg Latency</dt>
                  <dd className="font-mono tabular-nums text-[var(--sx-text)] font-medium">
                    {evaluation.avgDetectionLatencyMs} ms
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-xs text-[var(--sx-text-muted)]">Benchmark metrics loading…</p>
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
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">Recent Security Events</h2>
            <p className="text-xs text-[var(--sx-text-muted)] mt-0.5 tabular-nums">
              {filteredEvents.length} of {metrics.recentEvents.length} recent events shown
            </p>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 sm:flex-none">
              <Search
                className="w-3.5 h-3.5 text-[var(--sx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <label htmlFor="overview-event-search" className="sr-only">
                Filter recent events
              </label>
              <input
                id="overview-event-search"
                type="search"
                value={eventQuery}
                onChange={(e) => setEventQuery(e.target.value)}
                placeholder="Filter identity, action, IP…"
                className="sx-input pl-8 pr-3 py-1.5 text-xs w-full sm:w-52 min-h-[36px]"
              />
            </div>
            <div className="sx-segmented flex items-center gap-1">
              {([
                ['all', 'All'],
                ['synthetic_simulation', 'Simulated'],
                ['synthetic_baseline', 'Baseline'],
                ['synthetic_ingest', 'Ingested'],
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
              <span>Export CSV</span>
            </button>
          </div>
        </div>
        {filteredEvents.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs text-[var(--sx-text-secondary)]">No events match your active filter.</p>
            <button
              type="button"
              onClick={() => {
                setEventQuery('');
                setOriginFilter('all');
              }}
              className="text-xs text-[var(--sx-accent)] hover:underline font-medium"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                  <th className="py-2.5 px-5 font-medium">Time</th>
                  <th className="py-2.5 px-4 font-medium">Identity</th>
                  <th className="py-2.5 px-4 font-medium">Operation</th>
                  <th className="py-2.5 px-4 font-medium">Region</th>
                  <th className="py-2.5 px-4 font-medium">Source IP</th>
                  <th className="py-2.5 px-5 font-medium">Origin</th>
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
                        ? 'Simulated Attack'
                        : ev.origin === 'synthetic_baseline'
                          ? 'Baseline'
                          : 'Ingested'}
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
