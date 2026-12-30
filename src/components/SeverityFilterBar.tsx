import { Filter, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SeverityLevel } from '../shared/types';
import { severityHex, severityLabel } from '../lib/format';

export const SEVERITY_ORDER: SeverityLevel[] = ['critical', 'high', 'moderate', 'low'];

interface SeverityFilterBarProps {
  selected: SeverityLevel[];
  onChange: (next: SeverityLevel[]) => void;
  incidentCounts: Record<SeverityLevel, number>;
  identityCounts: Record<SeverityLevel, number>;
  filteredIncidentsCount: number;
  filteredIdentitiesCount: number;
  totalIncidentsCount: number;
  totalIdentitiesCount: number;
}

const ACTIVE_STYLES: Record<SeverityLevel, string> = {
  critical: 'border-[#EF4444]/60 bg-[#EF4444]/12 text-[#DC2626] dark:text-[#FCA5A5]',
  high: 'border-[#F59E0B]/60 bg-[#F59E0B]/12 text-[#B45309] dark:text-[#FCD34D]',
  moderate: 'border-[#3B82F6]/60 bg-[#3B82F6]/12 text-[#1D4ED8] dark:text-[#93C5FD]',
  low: 'border-[#22C55E]/60 bg-[#22C55E]/12 text-[#15803D] dark:text-[#86EFAC]',
};

export function SeverityFilterBar({
  selected,
  onChange,
  incidentCounts,
  identityCounts,
  filteredIncidentsCount,
  filteredIdentitiesCount,
  totalIncidentsCount,
  totalIdentitiesCount,
}: SeverityFilterBarProps) {
  const { t } = useTranslation();

  const toggleSeverity = (level: SeverityLevel) => {
    if (selected.includes(level)) {
      onChange(selected.filter((item) => item !== level));
    } else {
      onChange([...selected, level]);
    }
  };

  const hasFilter = selected.length > 0;

  return (
    <section
      aria-label={t('severityFilter.ariaLabel')}
      className="sx-panel px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sx-text-secondary)] mr-1 shrink-0">
          <Filter className="w-3.5 h-3.5 text-[var(--sx-text-muted)]" aria-hidden="true" />
          <span>{t('severityFilter.label')}</span>
        </span>

        <div role="group" aria-label={t('severityFilter.groupAria')} className="flex flex-wrap items-center gap-1.5">
          {SEVERITY_ORDER.map((level) => {
            const isSelected = selected.includes(level);
            const incCount = incidentCounts[level];
            const idCount = identityCounts[level];
            const label = severityLabel(level, t);
            return (
              <button
                key={level}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleSeverity(level)}
                title={t('severityFilter.tooltip', {
                  severity: label,
                  incidents: incCount,
                  identities: idCount,
                })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-accent)] ${
                  isSelected
                    ? ACTIVE_STYLES[level]
                    : 'border-[var(--sx-border)] bg-[var(--sx-elevated)]/60 text-[var(--sx-text-secondary)] hover:text-[var(--sx-text)] hover:border-[var(--sx-border-strong)]'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: severityHex(level) }}
                  aria-hidden="true"
                />
                <span>{label}</span>
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    isSelected ? 'opacity-90' : 'text-[var(--sx-text-muted)]'
                  }`}
                >
                  {incCount}/{idCount}
                </span>
              </button>
            );
          })}
        </div>

        {hasFilter && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[var(--sx-accent)] hover:bg-[var(--sx-hover)] transition-colors"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            <span>{t('common.clear')}</span>
          </button>
        )}
      </div>

      <p className="text-[11px] text-[var(--sx-text-muted)] tabular-nums whitespace-nowrap shrink-0">
        {t('severityFilter.showing')}{' '}
        <span className="font-mono text-[var(--sx-text-secondary)]">
          {filteredIncidentsCount}/{totalIncidentsCount}
        </span>{' '}
        {t('severityFilter.incidentsWord')} ·{' '}
        <span className="font-mono text-[var(--sx-text-secondary)]">
          {filteredIdentitiesCount}/{totalIdentitiesCount}
        </span>{' '}
        {t('severityFilter.identitiesWord')}
        <span className="hidden sm:inline text-[var(--sx-text-muted)]"> {t('severityFilter.unitHint')}</span>
      </p>
    </section>
  );
}

export function countBySeverity<T extends { severity: SeverityLevel }>(
  items: T[]
): Record<SeverityLevel, number> {
  const counts: Record<SeverityLevel, number> = {
    critical: 0,
    high: 0,
    moderate: 0,
    low: 0,
  };
  for (const item of items) {
    counts[item.severity] += 1;
  }
  return counts;
}
