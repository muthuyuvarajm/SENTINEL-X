import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  Fingerprint,
  GitBranch,
  FileSearch,
  ShieldAlert,
  ShieldCheck,
  Settings,
  Menu,
  X,
  Play,
  RotateCcw,
  Search,
  Sun,
  Moon,
  HelpCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSelector } from './LanguageSelector';
import type { LanguageOption } from '../i18n/languages';

export type PageId =
  | 'overview'
  | 'identities'
  | 'graph'
  | 'investigation'
  | 'deception'
  | 'responses'
  | 'settings';

export type ThemeMode = 'dark' | 'light';

export interface NavItem {
  id: PageId;
  label: string;
  shortLabel: string;
  group: 'Operations' | 'Detection' | 'Investigation' | 'Platform';
  icon: typeof Activity;
  badgeCount?: number;
  badgeTone?: 'cyan' | 'amber' | 'red';
}

interface LayoutProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  activeIncidentCount: number;
  pendingResponseCount: number;
  honeyAlertCount: number;
  userName: string;
  userRole: string;
  isSimulating: boolean;
  theme: ThemeMode;
  resetConfirmOpen: boolean;
  onRequestReset: () => void;
  onCancelReset: () => void;
  onConfirmReset: () => void;
  onToggleTheme: () => void;
  onOpenCommandPalette: () => void;
  onOpenGuide: () => void;
  onQuickSimulate: () => void;
  onLanguageChanged?: (lang: LanguageOption) => void;
  children: ReactNode;
}

const PAGE_TITLES: Record<PageId, { section: string; title: string }> = {
  overview: { section: 'Operations', title: 'Security Overview' },
  identities: { section: 'Detection', title: 'Identity Intelligence' },
  graph: { section: 'Investigation', title: 'Attack Graph Explorer' },
  investigation: { section: 'Investigation', title: 'Incident Investigation' },
  deception: { section: 'Detection', title: 'Deception Center' },
  responses: { section: 'Operations', title: 'Response Center' },
  settings: { section: 'Platform', title: 'System Settings' },
};

const NAV_GROUPS: Array<{
  title: NavItem['group'];
  label: string;
}> = [
  { title: 'Operations', label: 'Operations' },
  { title: 'Detection', label: 'Detection' },
  { title: 'Investigation', label: 'Investigation' },
  { title: 'Platform', label: 'Platform' },
];

export function Layout({
  activePage,
  onNavigate,
  activeIncidentCount,
  pendingResponseCount,
  honeyAlertCount,
  userName,
  userRole,
  isSimulating,
  theme,
  resetConfirmOpen,
  onRequestReset,
  onCancelReset,
  onConfirmReset,
  onToggleTheme,
  onOpenCommandPalette,
  onOpenGuide,
  onQuickSimulate,
  onLanguageChanged,
  children,
}: LayoutProps) {
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    if (!resetConfirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancelReset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [resetConfirmOpen, onCancelReset]);

  const navItems: NavItem[] = [
    { id: 'overview', label: t('nav.pages.overview'), shortLabel: t('nav.short.overview'), group: 'Operations', icon: Activity },
    {
      id: 'responses',
      label: t('nav.pages.responses'),
      shortLabel: t('nav.short.responses'),
      group: 'Operations',
      icon: ShieldCheck,
      badgeCount: pendingResponseCount || undefined,
      badgeTone: 'amber',
    },
    {
      id: 'identities',
      label: t('nav.pages.identities'),
      shortLabel: t('nav.short.identities'),
      group: 'Detection',
      icon: Fingerprint,
    },
    {
      id: 'deception',
      label: t('nav.pages.deception'),
      shortLabel: t('nav.short.deception'),
      group: 'Detection',
      icon: ShieldAlert,
      badgeCount: honeyAlertCount || undefined,
      badgeTone: 'red',
    },
    {
      id: 'graph',
      label: t('nav.pages.graph'),
      shortLabel: t('nav.short.graph'),
      group: 'Investigation',
      icon: GitBranch,
    },
    {
      id: 'investigation',
      label: t('nav.pages.investigation'),
      shortLabel: t('nav.short.investigation'),
      group: 'Investigation',
      icon: FileSearch,
      badgeCount: activeIncidentCount || undefined,
      badgeTone: 'cyan',
    },
    { id: 'settings', label: t('nav.pages.settings'), shortLabel: t('nav.short.settings'), group: 'Platform', icon: Settings },
  ];

  const handleSelect = (page: PageId) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  const currentMeta = {
    section: t(`nav.groups.${PAGE_TITLES[activePage].section}`),
    title: t(`nav.pages.${activePage}`),
  };
  const initials = userName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const badgeToneClass = (tone?: NavItem['badgeTone'], active?: boolean) => {
    if (active) return 'text-[var(--sx-accent)]';
    if (tone === 'red') return 'text-[#DC2626] dark:text-[#F87171]';
    if (tone === 'amber') return 'text-[#B45309] dark:text-[#FBBF24]';
    return 'text-[var(--sx-text-muted)]';
  };

  const renderBrandMark = () => (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M12 2.5L20 6.2V12.4C20 16.9 16.6 20.6 12 22C7.4 20.6 4 16.9 4 12.4V6.2L12 2.5Z"
        stroke="var(--sx-accent)"
        strokeWidth="1.75"
      />
      <path
        d="M8.7 12.2L11 14.5L15.6 9.5"
        stroke="var(--sx-text)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  return (
    <div className="min-h-screen text-[var(--sx-text)] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[var(--sx-border)] bg-[var(--sx-sidebar)] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-[var(--sx-border)]">
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-accent)] rounded-md"
          >
            {renderBrandMark()}
            <span className="font-display text-[17px] font-bold tracking-tight text-[var(--sx-text)] whitespace-nowrap shrink-0">
              Sentinel X
            </span>
          </button>
        </div>

        <div className="px-3 pt-4 pb-2">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--sx-input)] border border-[var(--sx-border)] text-xs text-[var(--sx-text-muted)] hover:border-[var(--sx-border-strong)] hover:text-[var(--sx-text)] transition-colors min-h-[36px]"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('nav.quickJump')}</span>
            </span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--sx-surface)] border border-[var(--sx-border)] shrink-0">
              Ctrl K
            </kbd>
          </button>
        </div>

        <nav aria-label={t('nav.mainNavAria')} className="flex-1 px-3 py-2 space-y-5 overflow-y-auto">
          {NAV_GROUPS.map((group) => {
            const groupItems = navItems.filter((item) => item.group === group.title);
            return (
              <div key={group.title} className="space-y-0.5">
                <p className="px-3 pb-1 text-[11px] font-medium text-[var(--sx-text-muted)]">
                  {t(`nav.groups.${group.title}`)}
                </p>
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full min-h-[38px] flex items-center justify-between px-3 py-2 rounded-lg text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-accent)] ${
                        active
                          ? 'bg-[var(--sx-elevated)] text-[var(--sx-text)] border border-[var(--sx-border)]'
                          : 'border border-transparent text-[var(--sx-text-secondary)] hover:bg-[var(--sx-hover)] hover:text-[var(--sx-text)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[var(--sx-accent)]' : 'text-[var(--sx-text-muted)]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      </span>
                      {item.badgeCount !== undefined && (
                        <span
                          className={`font-mono text-xs tabular-nums ml-2 shrink-0 ${badgeToneClass(item.badgeTone, active)}`}
                        >
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="px-4 py-3.5 border-t border-[var(--sx-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {avatarFailed ? (
              <div className="w-8 h-8 rounded-full bg-[var(--sx-elevated)] text-[var(--sx-accent)] font-display text-xs font-semibold flex items-center justify-center shrink-0">
                {initials}
              </div>
            ) : (
              <img
                src="/src/assets/images/avatar_soc_lead_1798566035233.jpg"
                alt={userName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-[var(--sx-border-strong)]"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--sx-text)] truncate">{userName}</p>
              <p className="text-[11px] text-[var(--sx-text-muted)] truncate">
                {userRole === 'admin' ? t('nav.roleSocLead') : t('nav.roleAnalyst')} · {t('nav.roleLab')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t('nav.switchToLight') : t('nav.switchToDark')}
            title={theme === 'dark' ? t('nav.lightMode') : t('nav.darkMode')}
            className="w-8 h-8 rounded-lg border border-[var(--sx-border)] bg-[var(--sx-input)] text-[var(--sx-text-secondary)] hover:text-[var(--sx-accent)] hover:border-[var(--sx-border-strong)] inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-accent)]"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[var(--sx-sidebar)] border-r border-[var(--sx-border-strong)] flex flex-col h-full z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--sx-border)]">
              <span className="flex items-center gap-2">
                {renderBrandMark()}
                <span className="font-display text-base font-bold text-[var(--sx-text)] whitespace-nowrap">
                  Sentinel X
                </span>
              </span>
              <button
                type="button"
                aria-label={t('nav.closeMenu')}
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[var(--sx-text-secondary)] hover:text-[var(--sx-text)] rounded-lg min-h-[44px] min-w-[44px] inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-accent)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label={t('nav.mobileNavAria')} className="flex-1 p-3 space-y-4 overflow-y-auto">
              {NAV_GROUPS.map((group) => {
                const groupItems = navItems.filter((item) => item.group === group.title);
                return (
                  <div key={group.title} className="space-y-0.5">
                    <p className="px-3 pb-1 text-[11px] font-medium text-[var(--sx-text-muted)]">
                      {t(`nav.groups.${group.title}`)}
                    </p>
                    {groupItems.map((item) => {
                      const Icon = item.icon;
                      const active = activePage === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                            active
                              ? 'bg-[var(--sx-elevated)] text-[var(--sx-text)]'
                              : 'text-[var(--sx-text-secondary)] hover:bg-[var(--sx-hover)] hover:text-[var(--sx-text)]'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? 'text-[var(--sx-accent)]' : 'text-[var(--sx-text-muted)]'
                              }`}
                            />
                            <span className="whitespace-nowrap">{item.label}</span>
                          </span>
                          {item.badgeCount !== undefined && (
                            <span className={`font-mono text-xs tabular-nums ${badgeToneClass(item.badgeTone, active)}`}>
                              {item.badgeCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[var(--sx-border)] space-y-2">
              <LanguageSelector fullWidth onLanguageChanged={onLanguageChanged} />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenGuide();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 sx-btn-secondary text-sm whitespace-nowrap"
              >
                <HelpCircle className="w-4 h-4" />
                <span>{t('nav.howToUse')}</span>
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 sx-btn-secondary text-sm whitespace-nowrap"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? t('nav.switchToLightFull') : t('nav.switchToDarkFull')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onQuickSimulate();
                }}
                disabled={isSimulating}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 sx-btn-primary text-sm disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                <span>{isSimulating ? t('common.running') : t('common.startSimulation')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onRequestReset();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 sx-btn-secondary text-sm whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t('nav.resetLab')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 lg:h-16 sticky top-0 z-30 bg-[var(--sx-header)] backdrop-blur-md border-b border-[var(--sx-border)] px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label={t('nav.openMenu')}
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-[var(--sx-text-secondary)] hover:text-[var(--sx-text)] rounded-lg min-h-[44px] min-w-[44px] inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-accent)]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[var(--sx-text-muted)] whitespace-nowrap shrink-0">
                {currentMeta.section}
              </span>
              <span className="hidden sm:inline text-[var(--sx-border-strong)] shrink-0" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-[var(--sx-text)] truncate whitespace-nowrap">
                {currentMeta.title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <LanguageSelector onLanguageChanged={onLanguageChanged} />
            <button
              type="button"
              onClick={onOpenGuide}
              aria-label={t('nav.howToUseTitle')}
              title={t('nav.howToUseTitle')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 sx-btn-secondary text-xs whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('common.guide')}</span>
            </button>
            <button
              type="button"
              onClick={onRequestReset}
              disabled={isSimulating}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 sx-btn-secondary text-xs disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('common.reset')}</span>
            </button>
            <button
              type="button"
              onClick={onQuickSimulate}
              disabled={isSimulating}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 sx-btn-primary text-xs disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[38px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-text)]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {isSimulating ? t('common.running') : t('common.startSimulation')}
              </span>
              <span className="sm:hidden">
                {isSimulating ? '…' : t('common.runScenario').split(' ')[0]}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 lg:px-8 py-6 lg:py-8">
          {children}
        </main>
      </div>

      {/* Destructive Reset Confirmation Dialog */}
      {resetConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={onCancelReset}
          />
          <div className="sx-palette relative w-full max-w-md rounded-xl bg-[var(--sx-surface)] border border-[var(--sx-border-strong)] p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#EF4444]/12 text-[#DC2626] dark:text-[#F87171] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 id="reset-dialog-title" className="text-sm font-semibold text-[var(--sx-text)]">
                  {t('resetDialog.title')}
                </h2>
                <p className="text-xs text-[var(--sx-text-muted)] leading-relaxed">
                  {t('resetDialog.description')}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--sx-border)]">
              <button
                type="button"
                onClick={onCancelReset}
                className="sx-btn-secondary px-4 py-2 text-xs min-h-[36px]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={onConfirmReset}
                disabled={isSimulating}
                className="px-4 py-2 rounded-lg bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C] transition-colors disabled:opacity-50 min-h-[36px]"
              >
                {t('resetDialog.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
