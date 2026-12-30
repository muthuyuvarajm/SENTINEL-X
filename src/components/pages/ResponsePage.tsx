import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Download, X } from 'lucide-react';
import type { ResponseActionRecord } from '../../shared/types';
import { api } from '../../lib/api';
import { downloadCsv } from '../../lib/download';
import {
  formatUtcTime,
  responseActionLabel,
  severityColorClass,
  severityLabel,
  statusLabel,
} from '../../lib/format';

interface ResponsePageProps {
  responses: ResponseActionRecord[];
  onRefresh: () => void;
  onInspectIncident: (incidentId: string) => void;
  onNotify?: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function ResponsePage({
  responses,
  onRefresh,
  onInspectIncident,
  onNotify,
}: ResponsePageProps) {
  const { t } = useTranslation();
  const quickRationales = [
    t('responses.quickRationales.confirmed'),
    t('responses.quickRationales.maintenance'),
    t('responses.quickRationales.escalated'),
  ];
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingSeverity, setPendingSeverity] = useState<'all' | 'critical' | 'high'>('all');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'approved' | 'rejected'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const pending = responses.filter((r) => r.status === 'pending');
  const filteredPending =
    pendingSeverity === 'all' ? pending : pending.filter((r) => r.severity === pendingSeverity);
  const history = responses.filter((r) => r.status !== 'pending');
  const approvedCount = history.filter((r) => r.status === 'approved').length;
  const rejectedCount = history.filter((r) => r.status === 'rejected').length;

  const filteredHistory =
    historyFilter === 'all' ? history : history.filter((r) => r.status === historyFilter);

  const handleExportAuditCsv = () => {
    downloadCsv(
      'sentinelx-response-audit.csv',
      ['Action ID', 'Title', 'Identity', 'Action Type', 'Severity', 'Risk Score', 'Status', 'Reviewer', 'Decided At (UTC)', 'Note / Outcome'],
      filteredHistory.map((item) => [
        item.id,
        item.title,
        item.identityName,
        item.actionType,
        item.severity,
        item.riskScore,
        item.status,
        item.approvedBy ?? '',
        item.decidedAt ? formatUtcTime(item.decidedAt) : '',
        item.simulatedOutcome ?? item.decisionNote ?? '',
      ])
    );
    onNotify?.(t('toasts.auditExported', { count: filteredHistory.length }), 'success');
  };

  const handleDecision = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const note = notes[id]?.trim() || undefined;
      if (action === 'approve') {
        await api.approveResponse(id, note);
        setNotice(t('responses.feedback.approved'));
      } else {
        await api.rejectResponse(id, note);
        setNotice(t('responses.feedback.rejected'));
      }
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('responses.errors.decisionFailed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">{t('responses.title')}</h1>
        <p className="text-sm text-[var(--sx-text-muted)] mt-1">
          {t('responses.subtitle')}
        </p>
      </div>

      {/* Summary Strip */}
      <section className="sx-panel grid grid-cols-3 divide-x divide-[var(--sx-border)]">
        {[
          {
            label: t('responses.summary.pendingReview'),
            value: pending.length,
            tone: pending.length > 0 ? 'text-[#B45309] dark:text-[#FBBF24]' : 'text-[var(--sx-text)]',
          },
          { label: t('responses.summary.approvedSimulated'), value: approvedCount, tone: 'text-[#15803D] dark:text-[#4ADE80]' },
          { label: t('responses.summary.rejected'), value: rejectedCount, tone: 'text-[var(--sx-text-secondary)]' },
        ].map((item) => (
          <div key={item.label} className="px-5 py-4">
            <p className="text-xs text-[var(--sx-text-muted)]">{item.label}</p>
            <p className={`font-mono text-2xl font-semibold tabular-nums mt-1 ${item.tone}`}>
              {item.value}
            </p>
          </div>
        ))}
      </section>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#15803D] dark:text-[#86EFAC]"
        >
          {notice}
        </div>
      )}

      {/* Pending Queue */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('responses.pending.title')}</h2>
            <p className="text-xs text-[var(--sx-text-muted)] tabular-nums mt-0.5">
              {t('responses.pending.awaitingCount', { filtered: filteredPending.length, total: pending.length })}
            </p>
          </div>
          {pending.length > 0 && (
            <div className="sx-segmented flex items-center gap-1 self-start sm:self-auto">
              {(['all', 'critical', 'high'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setPendingSeverity(sev)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    pendingSeverity === sev
                      ? 'sx-segmented-active'
                      : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
                  }`}
                >
                  {sev === 'all' ? t('common.all') : severityLabel(sev, t)}
                </button>
              ))}
            </div>
          )}
        </div>

        {pending.length === 0 ? (
          <div className="sx-panel p-8 text-center">
            <p className="text-sm font-medium text-[var(--sx-text)]">{t('responses.pending.emptyTitle')}</p>
            <p className="text-xs text-[var(--sx-text-muted)] mt-1">
              {t('responses.pending.emptyDesc')}
            </p>
          </div>
        ) : filteredPending.length === 0 ? (
          <div className="sx-panel p-6 text-center space-y-2 text-xs">
            <p className="text-[var(--sx-text-secondary)]">{t('responses.pending.filteredEmpty')}</p>
            <button
              type="button"
              onClick={() => setPendingSeverity('all')}
              className="text-[var(--sx-accent)] hover:underline font-medium"
            >
              {t('responses.pending.showAll')}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredPending.map((item) => (
              <div key={item.id} className="sx-panel p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[var(--sx-text-muted)]">
                      {responseActionLabel(item.actionType, t)} ·{' '}
                      <span className="font-mono text-[var(--sx-text-secondary)]">{item.identityName}</span> ·{' '}
                      {t('common.simulatedOnly')}
                    </p>
                    <h3 className="text-base font-semibold text-[var(--sx-text)]">{item.title}</h3>
                    <p className="text-xs text-[var(--sx-text-secondary)] leading-relaxed max-w-2xl">
                      {item.rationale}
                    </p>
                    <button
                      type="button"
                      onClick={() => onInspectIncident(item.incidentId)}
                      className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium pt-0.5 transition-opacity"
                    >
                      {t('responses.pending.inspectIncident', { id: item.incidentId })}
                    </button>
                  </div>
                  <div className="text-left lg:text-right shrink-0">
                    <p className={`font-mono text-lg font-semibold tabular-nums ${severityColorClass(item.severity)}`}>
                      {item.riskScore}/100
                    </p>
                    <p className={`text-xs ${severityColorClass(item.severity)}`}>
                      {severityLabel(item.severity, t)}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-[var(--sx-border)] space-y-2.5">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <label htmlFor={`note-${item.id}`} className="sr-only">
                      {t('responses.pending.noteAria', { title: item.title })}
                    </label>
                    <input
                      id={`note-${item.id}`}
                      type="text"
                      value={notes[item.id] ?? ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder={t('responses.pending.notePlaceholder')}
                      className="sx-input flex-1 px-3 py-2 text-xs min-h-[38px]"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleDecision(item.id, 'reject')}
                        className="sx-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50 whitespace-nowrap min-h-[38px]"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('responses.pending.reject')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleDecision(item.id, 'approve')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] disabled:opacity-50 transition-colors whitespace-nowrap min-h-[38px]"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('responses.pending.approve')}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {quickRationales.map((phrase) => (
                      <button
                        key={phrase}
                        type="button"
                        onClick={() => setNotes((prev) => ({ ...prev, [item.id]: phrase }))}
                        className="px-2.5 py-1 rounded-md border border-[var(--sx-border)] text-[11px] text-[var(--sx-text-muted)] hover:text-[var(--sx-text)] hover:bg-[var(--sx-elevated)] transition-colors"
                      >
                        {phrase}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Audit History */}
      <section className="sx-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sx-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('responses.history.title')}</h2>
            <p className="text-xs text-[var(--sx-text-muted)] tabular-nums mt-0.5">
              {t('responses.history.decidedCount', { count: history.length })}
            </p>
          </div>
          {history.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <div className="sx-segmented flex items-center gap-1">
                {(['all', 'approved', 'rejected'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setHistoryFilter(tab)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      historyFilter === tab
                        ? 'sx-segmented-active'
                        : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
                    }`}
                  >
                    {tab === 'all' ? t('common.all') : statusLabel(tab, t)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleExportAuditCsv}
                disabled={filteredHistory.length === 0}
                className="sx-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50 whitespace-nowrap min-h-[34px]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('common.exportCsv')}</span>
              </button>
            </div>
          )}
        </div>
        {filteredHistory.length === 0 ? (
          <p className="p-6 text-xs text-[var(--sx-text-muted)]">
            {history.length === 0
              ? t('responses.history.emptyAll')
              : t('responses.history.emptyFiltered', { filter: statusLabel(historyFilter, t) })}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                  <th className="py-2.5 px-5 font-medium">{t('common.action')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('common.status')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('responses.history.reviewer')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('common.timestamp')}</th>
                  <th className="py-2.5 px-5 font-medium">{t('responses.history.outcome')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sx-border)]">
                {filteredHistory.map((item) => (
                  <tr key={item.id} className="sx-table-row">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[var(--sx-text)]">{item.title}</p>
                      <p className="font-mono text-[11px] text-[var(--sx-text-muted)] mt-0.5">
                        {item.identityName}
                      </p>
                    </td>
                    <td
                      className={`py-3 px-4 font-medium whitespace-nowrap ${
                        item.status === 'approved'
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : 'text-[#DC2626] dark:text-[#F87171]'
                      }`}
                    >
                      {statusLabel(item.status, t)}
                    </td>
                    <td className="py-3 px-4 text-[var(--sx-text-secondary)] whitespace-nowrap">
                      {item.approvedBy ?? '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-[var(--sx-text-muted)] whitespace-nowrap tabular-nums">
                      {formatUtcTime(item.decidedAt)}
                    </td>
                    <td className="py-3 px-5 text-[var(--sx-text-secondary)] max-w-sm">
                      {item.simulatedOutcome ?? item.decisionNote ?? '—'}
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
