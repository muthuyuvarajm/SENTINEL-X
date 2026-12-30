import { useEffect } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileSearch,
  Filter,
  Fingerprint,
  GitBranch,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PageId } from './Layout';

interface HowToUseModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: PageId) => void;
  onRunDemo: () => void;
  isSimulating: boolean;
}

const STEP_META: Array<{
  num: string;
  titleKey: string;
  descKey: string;
  pageId: PageId;
  icon: typeof Play;
}> = [
  { num: '01', titleKey: 'howToUse.steps.s1Title', descKey: 'howToUse.steps.s1Desc', pageId: 'overview', icon: Play },
  { num: '02', titleKey: 'howToUse.steps.s2Title', descKey: 'howToUse.steps.s2Desc', pageId: 'investigation', icon: Filter },
  { num: '03', titleKey: 'howToUse.steps.s3Title', descKey: 'howToUse.steps.s3Desc', pageId: 'identities', icon: Fingerprint },
  { num: '04', titleKey: 'howToUse.steps.s4Title', descKey: 'howToUse.steps.s4Desc', pageId: 'graph', icon: GitBranch },
  { num: '05', titleKey: 'howToUse.steps.s5Title', descKey: 'howToUse.steps.s5Desc', pageId: 'investigation', icon: FileSearch },
  { num: '06', titleKey: 'howToUse.steps.s6Title', descKey: 'howToUse.steps.s6Desc', pageId: 'responses', icon: ShieldCheck },
];

export function HowToUseModal({
  open,
  onClose,
  onNavigate,
  onRunDemo,
  isSimulating,
}: HowToUseModalProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-use-title"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        aria-hidden="true"
        onClick={onClose}
      />
      <div className="sx-palette relative w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl bg-[var(--sx-surface)] border border-[var(--sx-border-strong)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--sx-border)] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--sx-elevated)] border border-[var(--sx-border)] text-[var(--sx-accent)] flex items-center justify-center shrink-0 mt-0.5">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="how-to-use-title" className="text-base font-bold text-[var(--sx-text)]">
                {t('howToUse.title')}
              </h2>
              <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
                {t('howToUse.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t('howToUse.closeAria')}
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--sx-text-muted)] hover:text-[var(--sx-text)] hover:bg-[var(--sx-hover)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <ol className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {STEP_META.map((step) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.num}
                  className="p-3.5 rounded-lg border border-[var(--sx-border)] bg-[var(--sx-elevated)]/35 flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-[var(--sx-accent)] bg-[var(--sx-surface)] border border-[var(--sx-border)] rounded-md px-1.5 py-0.5 tabular-nums shrink-0 mt-0.5">
                      {step.num}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-[var(--sx-text)] flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-[var(--sx-text-muted)] shrink-0" aria-hidden="true" />
                        <span>{t(step.titleKey)}</span>
                      </p>
                      <p className="text-xs text-[var(--sx-text-secondary)] leading-relaxed">
                        {t(step.descKey)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(step.pageId);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sx-accent)] hover:opacity-80 whitespace-nowrap self-end transition-opacity"
                  >
                    <span>{t(`nav.pages.${step.pageId}`)}</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ol>

          {/* Shortcuts & Safety */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3.5 rounded-lg border border-[var(--sx-border)] bg-[var(--sx-code-bg)] space-y-2 text-xs">
              <p className="font-semibold text-[var(--sx-text)]">{t('howToUse.shortcutsTitle')}</p>
              <ul className="space-y-1.5 text-[var(--sx-text-secondary)]">
                <li className="flex items-center justify-between gap-2">
                  <span>{t('howToUse.shortcutPalette')}</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--sx-border-strong)] text-[var(--sx-text)]">
                    Ctrl K
                  </kbd>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>{t('howToUse.shortcutClose')}</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--sx-border-strong)] text-[var(--sx-text)]">
                    Esc
                  </kbd>
                </li>
                <li className="text-[11px] text-[var(--sx-text-muted)] pt-0.5">
                  {t('howToUse.historyHint')}
                </li>
              </ul>
            </div>

            <div className="p-3.5 rounded-lg border border-[var(--sx-border)] bg-[var(--sx-code-bg)] space-y-2 text-xs">
              <p className="font-semibold text-[var(--sx-text)]">{t('howToUse.safetyTitle')}</p>
              <p className="text-[11px] text-[var(--sx-text-secondary)] leading-relaxed">
                {t('howToUse.safetyDescription')}
              </p>
              <p className="text-[11px] text-[var(--sx-text-muted)]">
                {t('howToUse.safetyResetPrefix')} <strong>{t('common.reset')}</strong> {t('howToUse.safetyResetSuffix')}
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--sx-border)] flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="sx-btn-secondary px-4 py-2 text-xs min-h-[36px]"
          >
            {t('howToUse.gotIt')}
          </button>
          <button
            type="button"
            disabled={isSimulating}
            onClick={() => {
              onClose();
              onRunDemo();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 sx-btn-primary text-xs min-h-[36px] disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isSimulating ? t('common.running') : t('howToUse.runDemo')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
