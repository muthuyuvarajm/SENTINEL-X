import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  CornerDownLeft,
  FileSearch,
  Fingerprint,
  GitBranch,
  Moon,
  Play,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  StepForward,
  Sun,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { IdentityRecord, IncidentRecord } from '../shared/types';
import { severityColorClass, severityLabel } from '../lib/format';
import type { PageId, ThemeMode } from './Layout';

interface CommandItem {
  id: string;
  groupKey: 'quickActions' | 'navigation' | 'incidents' | 'identities';
  label: string;
  meta: string;
  metaClass?: string;
  icon: typeof Activity;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  identities: IdentityRecord[];
  incidents: IncidentRecord[];
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRunSimulation: () => void;
  onStepSimulation: () => void;
  onRequestReset: () => void;
  onOpenGuide: () => void;
  onNavigate: (page: PageId) => void;
  onSelectIncident: (incidentId: string) => void;
  onSelectIdentity: (identityId: string) => void;
}

const PAGE_ENTRIES: Array<{ id: PageId; label: string; meta: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Security Overview', meta: 'Operations', icon: Activity },
  { id: 'identities', label: 'Identity Intelligence', meta: 'Detection', icon: Fingerprint },
  { id: 'graph', label: 'Attack Graph Explorer', meta: 'Investigation', icon: GitBranch },
  { id: 'investigation', label: 'Incident Investigation', meta: 'Investigation', icon: FileSearch },
  { id: 'deception', label: 'Deception Center', meta: 'Detection', icon: ShieldAlert },
  { id: 'responses', label: 'Response Center', meta: 'Operations', icon: ShieldCheck },
  { id: 'settings', label: 'System Settings', meta: 'Platform', icon: Settings },
];

export function CommandPalette({
  open,
  onClose,
  identities,
  incidents,
  theme,
  onToggleTheme,
  onRunSimulation,
  onStepSimulation,
  onRequestReset,
  onOpenGuide,
  onNavigate,
  onSelectIncident,
  onSelectIdentity,
}: CommandPaletteProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: CommandItem[] = [];

    const actions: CommandItem[] = [
      {
        id: 'act-run',
        groupKey: 'quickActions',
        label: t('commandPalette.actions.runSimulation'),
        meta: t('commandPalette.actions.runSimulationMeta'),
        icon: Play,
        action: () => {
          onClose();
          onRunSimulation();
        },
      },
      {
        id: 'act-step',
        groupKey: 'quickActions',
        label: t('commandPalette.actions.stepSimulation'),
        meta: t('commandPalette.actions.stepSimulationMeta'),
        icon: StepForward,
        action: () => {
          onClose();
          onStepSimulation();
        },
      },
      {
        id: 'act-theme',
        groupKey: 'quickActions',
        label: theme === 'dark' ? t('commandPalette.actions.switchToLight') : t('commandPalette.actions.switchToDark'),
        meta: t('commandPalette.actions.appearanceMeta'),
        icon: theme === 'dark' ? Sun : Moon,
        action: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'act-guide',
        groupKey: 'quickActions',
        label: t('commandPalette.actions.openGuide'),
        meta: t('commandPalette.actions.helpMeta'),
        icon: BookOpen,
        action: () => {
          onClose();
          onOpenGuide();
        },
      },
      {
        id: 'act-reset',
        groupKey: 'quickActions',
        label: t('commandPalette.actions.resetLab'),
        meta: t('commandPalette.actions.confirmMeta'),
        icon: RotateCcw,
        action: () => {
          onClose();
          onRequestReset();
        },
      },
    ];

    for (const a of actions) {
      if (!q || a.label.toLowerCase().includes(q) || a.meta.toLowerCase().includes(q)) {
        list.push(a);
      }
    }

    for (const p of PAGE_ENTRIES) {
      const pLabel = t(`nav.pages.${p.id}`);
      const pMeta = t(`nav.groups.${p.meta}`);
      if (!q || pLabel.toLowerCase().includes(q) || pMeta.toLowerCase().includes(q) || p.label.toLowerCase().includes(q)) {
        list.push({
          id: `page-${p.id}`,
          groupKey: 'navigation',
          label: pLabel,
          meta: pMeta,
          icon: p.icon,
          action: () => {
            onNavigate(p.id);
            onClose();
          },
        });
      }
    }

    for (const inc of incidents) {
      if (
        !q ||
        inc.title.toLowerCase().includes(q) ||
        inc.primaryIdentityName.toLowerCase().includes(q) ||
        inc.id.toLowerCase().includes(q)
      ) {
        list.push({
          id: `inc-${inc.id}`,
          groupKey: 'incidents',
          label: inc.title,
          meta: `${severityLabel(inc.severity, t)} · ${inc.riskScore}/100`,
          metaClass: severityColorClass(inc.severity),
          icon: FileSearch,
          action: () => {
            onSelectIncident(inc.id);
            onClose();
          },
        });
      }
    }

    for (const ident of identities) {
      if (
        !q ||
        ident.name.toLowerCase().includes(q) ||
        ident.ownerTeam.toLowerCase().includes(q) ||
        ident.arn.toLowerCase().includes(q)
      ) {
        list.push({
          id: `id-${ident.id}`,
          groupKey: 'identities',
          label: ident.name,
          meta: `${ident.ownerTeam} · ${ident.riskScore}/100`,
          metaClass: ident.riskScore >= 50 ? severityColorClass(ident.severity) : undefined,
          icon: Fingerprint,
          action: () => {
            onSelectIdentity(ident.id);
            onClose();
          },
        });
      }
    }

    return list.slice(0, 16);
  }, [
    query,
    incidents,
    identities,
    theme,
    t,
    onToggleTheme,
    onRunSimulation,
    onStepSimulation,
    onRequestReset,
    onOpenGuide,
    onNavigate,
    onSelectIncident,
    onSelectIdentity,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length
        );
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].action();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  const grouped: Array<{ groupKey: CommandItem['groupKey']; rows: Array<{ item: CommandItem; index: number }> }> = [];
  items.forEach((item, index) => {
    let bucket = grouped.find((g) => g.groupKey === item.groupKey);
    if (!bucket) {
      bucket = { groupKey: item.groupKey, rows: [] };
      grouped.push(bucket);
    }
    bucket.rows.push({ item, index });
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('commandPalette.ariaLabel')}
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        aria-hidden="true"
        onClick={onClose}
      />
      <div className="sx-palette relative w-full max-w-lg rounded-xl bg-[var(--sx-surface)] border border-[var(--sx-border-strong)] overflow-hidden shadow-2xl">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--sx-border)]">
          <Search className="w-4 h-4 text-[var(--sx-text-muted)] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('commandPalette.placeholder')}
            className="w-full bg-transparent text-sm text-[var(--sx-text)] placeholder:text-[var(--sx-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-mono text-[var(--sx-text-muted)] hover:text-[var(--sx-text)] px-1.5 py-0.5 rounded border border-[var(--sx-border)] shrink-0"
          >
            Esc
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--sx-text-muted)]">
              {t('commandPalette.noResults')}
            </p>
          ) : (
            grouped.map((section) => (
              <div key={section.groupKey} className="mb-2 last:mb-0">
                <p className="px-3 py-1.5 text-[11px] font-medium text-[var(--sx-text-muted)]">
                  {t(`commandPalette.groups.${section.groupKey}`)}
                </p>
                {section.rows.map(({ item, index }) => {
                  const Icon = item.icon;
                  const active = index === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={item.action}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left text-xs transition-colors ${
                        active
                          ? 'bg-[var(--sx-elevated)] text-[var(--sx-text)]'
                          : 'text-[var(--sx-text-secondary)] hover:bg-[var(--sx-hover)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-[var(--sx-accent)]' : 'text-[var(--sx-text-muted)]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            item.metaClass ?? 'text-[var(--sx-text-muted)]'
                          }`}
                        >
                          {item.meta}
                        </span>
                        {active && (
                          <CornerDownLeft
                            className="w-3 h-3 text-[var(--sx-text-muted)]"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--sx-border)] flex items-center justify-between text-[11px] text-[var(--sx-text-muted)]">
          <span>{t('commandPalette.footerHint')}</span>
          <span className="font-mono">Ctrl K</span>
        </div>
      </div>
    </div>
  );
}
