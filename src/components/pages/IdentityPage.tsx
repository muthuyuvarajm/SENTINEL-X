import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, Check, Copy, RefreshCw, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { IdentityRecord } from '../../shared/types';
import { api, type IdentityDetailResponse } from '../../lib/api';
import { copyText } from '../../lib/download';
import {
  categoryLabel,
  formatUtcTime,
  identityTypeLabel,
  severityColorClass,
  severityHex,
  severityLabel,
  statusLabel,
} from '../../lib/format';
import type { ThemeMode } from '../Layout';

interface IdentityPageProps {
  identities: IdentityRecord[];
  selectedIdentityId?: string | null;
  onSelectIdentity?: (id: string) => void;
  onInspectIncident?: (incidentId: string) => void;
  theme: ThemeMode;
  onIdentityUpdated: () => void;
}

export function IdentityPage({
  identities,
  selectedIdentityId,
  onSelectIdentity,
  onInspectIncident,
  theme,
  onIdentityUpdated,
}: IdentityPageProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'all' | 'elevated' | 'healthy'>('all');
  const [sortMode, setSortMode] = useState<'risk' | 'name'>('risk');
  const [copiedArn, setCopiedArn] = useState(false);
  const [localSelectedId, setLocalSelectedId] = useState<string>(identities[0]?.id ?? '');
  const selectedId = selectedIdentityId ?? localSelectedId;
  const setSelectedId = (id: string) => {
    setLocalSelectedId(id);
    onSelectIdentity?.(id);
  };

  const [detail, setDetail] = useState<IdentityDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [approveDrift, setApproveDrift] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isDark = theme === 'dark';

  useEffect(() => {
    if (!selectedId && identities[0]?.id) {
      setSelectedId(identities[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identities, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getIdentity(selectedId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : t('identities.errors.loadFailed'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId, identities]);

  const filtered = identities
    .filter((id) => {
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        id.name.toLowerCase().includes(q) ||
        id.ownerTeam.toLowerCase().includes(q) ||
        id.arn.toLowerCase().includes(q);
      const matchesRisk =
        riskFilter === 'all' ||
        (riskFilter === 'elevated' && id.riskScore >= 30) ||
        (riskFilter === 'healthy' && id.riskScore < 30);
      return matchesSearch && matchesRisk;
    })
    .sort((a, b) =>
      sortMode === 'risk' ? b.riskScore - a.riskScore : a.name.localeCompare(b.name)
    );

  const handleCopyArn = async (arn: string) => {
    await copyText(arn);
    setCopiedArn(true);
    window.setTimeout(() => setCopiedArn(false), 1600);
  };

  const handleRecalculate = async () => {
    if (!detail) return;
    setRecalculating(true);
    setFeedback(null);
    setError(null);
    try {
      await api.recalculateBaseline(
        detail.identity.id,
        approveDrift
          ? 'Manual baseline recalculation with explicit approval of current permissions.'
          : 'Manual baseline recalculation from unflagged events (approved permissions preserved).',
        approveDrift
      );
      setFeedback(
        approveDrift
          ? t('identities.feedback.approved', { version: detail.identity.currentBaselineVersion + 1 })
          : t('identities.feedback.preserved', { version: detail.identity.currentBaselineVersion + 1 })
      );
      setApproveDrift(false);
      onIdentityUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('identities.errors.recalcFailed'));
    } finally {
      setRecalculating(false);
    }
  };

  const hourlyData = detail
    ? detail.identity.baseline.hourlyDistribution.map((count, hour) => ({
        hour: `${String(hour).padStart(2, '0')}`,
        count,
      }))
    : [];

  const peakHourEntry = hourlyData.reduce(
    (best, cur) => (cur.count > best.count ? cur : best),
    { hour: '00', count: 0 }
  );

  const addedPermissions = detail
    ? detail.identity.currentPermissions.filter(
        (p) => !detail.identity.baseline.baselinePermissions.includes(p)
      )
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">{t('identities.title')}</h1>
          <p className="text-sm text-[var(--sx-text-muted)] mt-1">
            {t('identities.subtitle')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--sx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <label htmlFor="identity-search" className="sr-only">
              {t('identities.searchAria')}
            </label>
            <input
              id="identity-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('identities.searchPlaceholder')}
              className="sx-input pl-8 pr-3 py-2 text-xs w-full sm:w-56 min-h-[38px]"
            />
          </div>
          <div className="sx-segmented flex items-center gap-1">
            {(['all', 'elevated', 'healthy'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRiskFilter(tab)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  riskFilter === tab
                    ? 'sx-segmented-active'
                    : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
                }`}
              >
                {tab === 'all'
                  ? t('identities.filterAll')
                  : tab === 'elevated'
                    ? t('identities.filterElevated')
                    : t('identities.filterBaseline')}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Identity Inventory */}
        <div className="xl:col-span-5 sx-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--sx-border)] flex items-center justify-between gap-2 text-xs text-[var(--sx-text-muted)]">
            <span className="font-semibold text-[var(--sx-text)]">
              {t('identities.inventoryTitle')} <span className="font-normal text-[var(--sx-text-muted)] tabular-nums">({filtered.length})</span>
            </span>
            <button
              type="button"
              onClick={() => setSortMode((prev) => (prev === 'risk' ? 'name' : 'risk'))}
              className="text-[11px] hover:text-[var(--sx-text)] transition-colors whitespace-nowrap"
            >
              {t('common.sort')}:{' '}
              <span className="text-[var(--sx-accent)] font-medium">
                {sortMode === 'risk' ? t('identities.sortHighestRisk') : t('identities.sortAZ')}
              </span>
            </button>
          </div>
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2 text-xs">
              <p className="text-[var(--sx-text-secondary)]">{t('identities.emptyFiltered')}</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setRiskFilter('all');
                }}
                className="text-[var(--sx-accent)] hover:underline font-medium"
              >
                {t('common.resetFilters')}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--sx-border)] max-h-[700px] overflow-y-auto">
              {filtered.map((item) => {
                const selected = item.id === selectedId;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(item.id);
                        setApproveDrift(false);
                        setFeedback(null);
                      }}
                      className={`w-full text-left px-5 py-3.5 transition-colors space-y-2 ${
                        selected ? 'bg-[var(--sx-elevated)]' : 'hover:bg-[var(--sx-hover)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p
                            className={`font-mono text-xs font-medium truncate ${
                              selected ? 'text-[var(--sx-accent)]' : 'text-[var(--sx-text)]'
                            }`}
                          >
                            {item.name}
                          </p>
                          <p className="text-[11px] text-[var(--sx-text-muted)] mt-0.5 truncate">
                            {identityTypeLabel(item.type, t)} · {item.ownerTeam} · v{item.currentBaselineVersion}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`font-mono text-xs font-semibold tabular-nums ${severityColorClass(item.severity)}`}>
                            {item.riskScore}/100
                          </p>
                          <p className="text-[11px] text-[var(--sx-text-muted)] mt-0.5">
                            {item.status === 'restricted_sim' ? t('status.restricted_sim') : severityLabel(item.severity, t)}
                          </p>
                        </div>
                      </div>
                      <div className="h-1 rounded-full bg-[var(--sx-input)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, item.riskScore)}%`,
                            backgroundColor: severityHex(item.severity),
                          }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Identity DNA Detail Panel */}
        <div className="xl:col-span-7 space-y-6">
          {error && (
            <div role="alert" className="px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}
          {feedback && (
            <div role="status" className="px-4 py-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#15803D] dark:text-[#86EFAC]">
              {feedback}
            </div>
          )}

          {loading && !detail ? (
            <div className="sx-panel p-8 text-xs text-[var(--sx-text-muted)]">
              {t('identities.loadingProfile')}
            </div>
          ) : detail ? (
            <>
              <div className="sx-panel p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--sx-text-muted)]">
                      {identityTypeLabel(detail.identity.type, t)} · {detail.identity.environment} ·{' '}
                      {detail.identity.ownerTeam}
                    </p>
                    <h2 className="font-mono text-lg font-semibold text-[var(--sx-text)] mt-1 break-all">
                      {detail.identity.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <p className="font-mono text-[11px] text-[var(--sx-text-muted)] break-all">
                        {detail.identity.arn}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyArn(detail.identity.arn)}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--sx-accent)] hover:opacity-80 font-medium shrink-0"
                        aria-label={t('identities.copyArnAria')}
                      >
                        {copiedArn ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>{t('common.copied')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>{t('common.copyArn')}</span>
                          </>
                        )}
                      </button>
                    </div>
                    {detail.incidents.length > 0 && onInspectIncident && (
                      <button
                        type="button"
                        onClick={() => onInspectIncident(detail.incidents[0].id)}
                        className="inline-flex items-center gap-1 text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium mt-2"
                      >
                        <span>{t('identities.investigateLinked', { id: detail.incidents[0].id })}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col sm:items-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRecalculate}
                      disabled={recalculating}
                      className="sx-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50 whitespace-nowrap min-h-[38px]"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} aria-hidden="true" />
                      <span>{recalculating ? t('identities.updating') : t('identities.recalculate')}</span>
                    </button>
                    {addedPermissions.length > 0 && (
                      <label className="inline-flex items-center gap-2 text-[11px] text-[var(--sx-text-secondary)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={approveDrift}
                          onChange={(e) => setApproveDrift(e.target.checked)}
                          className="w-3.5 h-3.5 accent-[var(--sx-accent)]"
                        />
                        <span>{t('identities.approveDriftLabel')}</span>
                      </label>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-[var(--sx-border)] pt-4 border-t border-[var(--sx-border)] text-xs">
                  <div className="pr-4">
                    <dt className="text-[var(--sx-text-muted)]">{t('identities.stats.riskScore')}</dt>
                    <dd className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${severityColorClass(detail.identity.severity)}`}>
                      {detail.identity.riskScore}/100
                    </dd>
                  </div>
                  <div className="px-4">
                    <dt className="text-[var(--sx-text-muted)]">{t('identities.stats.baselineVersion')}</dt>
                    <dd className="font-mono text-lg font-semibold tabular-nums text-[var(--sx-text)] mt-0.5">
                      v{detail.identity.currentBaselineVersion}
                    </dd>
                  </div>
                  <div className="px-4">
                    <dt className="text-[var(--sx-text-muted)]">{t('identities.stats.meanDailyEvents')}</dt>
                    <dd className="font-mono text-lg font-semibold tabular-nums text-[var(--sx-text)] mt-0.5">
                      {detail.identity.baseline.meanDailyEvents}
                    </dd>
                  </div>
                  <div className="pl-4">
                    <dt className="text-[var(--sx-text-muted)]">{t('identities.stats.baselineSamples')}</dt>
                    <dd className="font-mono text-lg font-semibold tabular-nums text-[var(--sx-text)] mt-0.5">
                      {detail.identity.baseline.sampleCount}
                    </dd>
                  </div>
                </dl>

                <div className="pt-4 border-t border-[var(--sx-border)]">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                    <h3 className="text-xs font-semibold text-[var(--sx-text)]">
                      {t('identities.hourly.title')}
                    </h3>
                    <span className="text-[11px] text-[var(--sx-text-muted)] tabular-nums">
                      {t('identities.hourly.meta', {
                        peak: peakHourEntry.hour,
                        std: detail.identity.baseline.stdDailyEvents,
                        regions: detail.identity.baseline.allowedRegions.join(', '),
                      })}
                    </span>
                  </div>
                  <div className="h-[176px] w-full">
                    <ResponsiveContainer width="100%" height={176}>
                      <BarChart data={hourlyData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                        <CartesianGrid
                          stroke={isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.07)'}
                          vertical={false}
                        />
                        <XAxis
                          dataKey="hour"
                          tick={{ fill: isDark ? '#8B98A9' : '#64748B', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: isDark ? '#8B98A9' : '#64748B', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: isDark ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.04)' }}
                          contentStyle={{
                            backgroundColor: isDark ? '#0B0F14' : '#FFFFFF',
                            borderColor: isDark ? 'rgba(226,232,240,0.18)' : 'rgba(15,23,42,0.14)',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: isDark ? '#EEF2F6' : '#0F172A',
                          }}
                        />
                        <Bar
                          dataKey="count"
                          fill={isDark ? '#22D3EE' : '#0E7490'}
                          radius={[3, 3, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* IAM Permission Diff */}
              <div className="sx-panel p-6 space-y-4">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('identities.permissions.title')}</h3>
                  <span
                    className={`text-xs font-medium tabular-nums ${
                      addedPermissions.length > 0
                        ? 'text-[#DC2626] dark:text-[#F87171]'
                        : 'text-[#15803D] dark:text-[#4ADE80]'
                    }`}
                  >
                    {addedPermissions.length > 0
                      ? t('identities.permissions.driftedCount', { count: addedPermissions.length })
                      : t('identities.permissions.matchesBaseline')}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs pt-3 border-t border-[var(--sx-border)]">
                  <div className="space-y-2">
                    <p className="text-[var(--sx-text-muted)] font-medium">
                      {t('identities.permissions.approvedTitle', { version: detail.identity.currentBaselineVersion })}
                    </p>
                    <ul className="space-y-1 font-mono text-[var(--sx-text-secondary)]">
                      {detail.identity.baseline.baselinePermissions.map((p) => (
                        <li key={p} className="px-2 py-1 rounded bg-[var(--sx-input)]">
                          = {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[var(--sx-text-muted)] font-medium">{t('identities.permissions.currentTitle')}</p>
                    <ul className="space-y-1 font-mono">
                      {detail.identity.currentPermissions.map((p) => {
                        const isAdded = addedPermissions.includes(p);
                        return (
                          <li
                            key={p}
                            className={`px-2 py-1 rounded ${
                              isAdded
                                ? 'bg-[#EF4444]/10 text-[#DC2626] dark:text-[#F87171] font-medium'
                                : 'bg-[var(--sx-input)] text-[var(--sx-text-secondary)]'
                            }`}
                          >
                            {isAdded ? `+ ${p} (${t('identities.permissions.unbaselined')})` : `= ${p}`}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Baseline Version History */}
              <div className="sx-panel overflow-hidden">
                <div className="px-6 py-4 border-b border-[var(--sx-border)] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('identities.history.title')}</h3>
                  <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">
                    {t('identities.history.versionCount', { count: detail.identity.baselineHistory.length })}
                  </span>
                </div>
                <ul className="divide-y divide-[var(--sx-border)] max-h-60 overflow-y-auto">
                  {detail.identity.baselineHistory.map((ver) => (
                    <li key={ver.version} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono text-[var(--sx-text)] font-medium">
                          v{ver.version}
                          {ver.version === detail.identity.currentBaselineVersion ? (
                            <span className="ml-2 font-sans text-[11px] font-medium text-[var(--sx-accent)]">
                              {t('identities.history.active')}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[11px] text-[var(--sx-text-muted)] mt-0.5 truncate" title={ver.note}>
                          {ver.note}
                        </p>
                      </div>
                      <div className="text-left sm:text-right shrink-0 text-[11px] text-[var(--sx-text-muted)] tabular-nums">
                        <p>
                          {t('identities.history.samplesPerms', {
                            samples: ver.sampleCount,
                            perms: ver.baselinePermissions.length,
                          })}
                        </p>
                        <p className="mt-0.5 opacity-80">{formatUtcTime(ver.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Findings for Identity */}
              <div className="sx-panel overflow-hidden">
                <div className="px-6 py-4 border-b border-[var(--sx-border)] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--sx-text)]">{t('identities.findings.title')}</h3>
                  <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">
                    {t('identities.findings.recorded', { count: detail.findings.length })}
                  </span>
                </div>
                {detail.findings.length === 0 ? (
                  <p className="p-6 text-xs text-[var(--sx-text-muted)]">
                    {t('identities.findings.empty')}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--sx-border)]">
                    {detail.findings.map((f) => (
                      <li key={f.id} className="px-6 py-4 space-y-1.5 sx-table-row">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-xs font-semibold text-[var(--sx-text)]">{f.title}</p>
                          <span className={`font-mono text-xs tabular-nums shrink-0 ${severityColorClass(f.severity)}`}>
                            {severityLabel(f.severity, t)} · {f.riskScore}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--sx-text-secondary)] leading-relaxed">{f.description}</p>
                        <p className="text-[11px] text-[var(--sx-text-muted)]">
                          {categoryLabel(f.category, t)} · {formatUtcTime(f.createdAt)} ·{' '}
                          {f.changeDescription
                            ? f.changeDescription
                            : t('identities.findings.confidence', { value: statusLabel(f.confidence, t) })}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
