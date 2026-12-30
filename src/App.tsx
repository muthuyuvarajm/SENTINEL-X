/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Layout, type PageId, type ThemeMode } from './components/Layout';
import { CommandPalette } from './components/CommandPalette';
import { HowToUseModal } from './components/HowToUseModal';
import { OverviewPage } from './components/pages/OverviewPage';
import { IdentityPage } from './components/pages/IdentityPage';
import { GraphExplorerPage } from './components/pages/GraphExplorerPage';
import { InvestigationPage } from './components/pages/InvestigationPage';
import { DeceptionPage } from './components/pages/DeceptionPage';
import { ResponsePage } from './components/pages/ResponsePage';
import { SettingsPage } from './components/pages/SettingsPage';
import { api, ensureSession, type SimulationScenarioSummary } from './lib/api';
import type {
  DashboardMetrics,
  EvaluationMetrics,
  HoneyIdentityRecord,
  HoneyInteractionEvent,
  IdentityRecord,
  IncidentRecord,
  ResponseActionRecord,
  SeverityLevel,
  SimulationState,
} from './shared/types';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

const VALID_PAGES: PageId[] = [
  'overview',
  'identities',
  'graph',
  'investigation',
  'deception',
  'responses',
  'settings',
];

function parseHashRoute(): { page: PageId; entityId: string | null } {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { page: 'overview', entityId: null };
  const [segment, id] = raw.split('/');
  if (VALID_PAGES.includes(segment as PageId)) {
    return { page: segment as PageId, entityId: id ? decodeURIComponent(id) : null };
  }
  return { page: 'overview', entityId: null };
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('sentinelx-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

export default function App() {
  const { t } = useTranslation();
  const initialRoute = parseHashRoute();
  const [activePage, setActivePage] = useState<PageId>(initialRoute.page);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [selectedSeverities, setSelectedSeverities] = useState<SeverityLevel[]>([]);

  const [userName, setUserName] = useState('Arjun Menon');
  const [userRole, setUserRole] = useState('admin');

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluationMetrics | null>(null);
  const [identities, setIdentities] = useState<IdentityRecord[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [honeyIdentities, setHoneyIdentities] = useState<HoneyIdentityRecord[]>([]);
  const [honeyEvents, setHoneyEvents] = useState<HoneyInteractionEvent[]>([]);
  const [responses, setResponses] = useState<ResponseActionRecord[]>([]);
  const [scenarios, setScenarios] = useState<SimulationScenarioSummary[]>([]);
  const [simulationState, setSimulationState] = useState<SimulationState | null>(null);

  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(
    initialRoute.page === 'investigation' || initialRoute.page === 'graph'
      ? initialRoute.entityId
      : null
  );
  const [selectedIdentityId, setSelectedIdentityId] = useState<string | null>(
    initialRoute.page === 'identities' ? initialRoute.entityId : null
  );
  const [loading, setLoading] = useState(true);
  const [isSimulating, setIsSimulating] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Sync URL hash for refresh persistence and browser Back/Forward
  const navigateTo = useCallback((page: PageId, entityId?: string | null) => {
    setActivePage(page);
    const nextHash = entityId ? `#${page}/${encodeURIComponent(entityId)}` : `#${page}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, []);

  useEffect(() => {
    const onHashOrPop = () => {
      const route = parseHashRoute();
      setActivePage(route.page);
      if (route.entityId) {
        if (route.page === 'identities') setSelectedIdentityId(route.entityId);
        if (route.page === 'investigation' || route.page === 'graph') {
          setSelectedIncidentId(route.entityId);
        }
      }
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('sentinelx-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [mRes, idRes, incRes, hRes, hEvRes, rRes, scRes, evRes] = await Promise.all([
        api.getMetrics(),
        api.getIdentities(),
        api.getIncidents(),
        api.getHoneyIdentities(),
        api.getHoneyEvents(),
        api.getResponses(),
        api.getScenarios(),
        api.getEvaluation(),
      ]);

      setMetrics(mRes);
      setIdentities(idRes.items);
      setIncidents(incRes.items);
      setHoneyIdentities(hRes.items);
      setHoneyEvents(hEvRes.items);
      setResponses(rRes.items);
      setScenarios(scRes.scenarios);
      setSimulationState(scRes.state);
      setEvaluation(evRes.metrics);
      setGlobalError(null);

      setSelectedIncidentId((prev) => {
        if (prev && incRes.items.some((i) => i.id === prev)) return prev;
        return incRes.items[0]?.id ?? null;
      });
      setSelectedIdentityId((prev) => {
        if (prev && idRes.items.some((i) => i.id === prev)) return prev;
        return idRes.items[0]?.id ?? null;
      });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : t('errors.apiUnreachable')
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    ensureSession('admin')
      .then((user) => {
        setUserName(user.name);
        setUserRole(user.role);
      })
      .catch(() => {
        // Read routes still work while offline session retries on mutations
      })
      .finally(() => {
        void refreshAll();
      });
  }, [refreshAll]);

  const handleRunScenario = async (scenarioId: string, mode: 'full' | 'step') => {
    setIsSimulating(true);
    setGlobalError(null);
    try {
      const res = await api.runSimulation(scenarioId, mode);
      await refreshAll();
      if (mode === 'step' && res.step) {
        showToast(t('toasts.stepIngested', { title: res.step.title, stage: res.step.stageLabel }), 'info');
      } else {
        showToast(
          t('toasts.scenarioCompleted', { name: res.simulation.lastScenarioName ?? scenarioId }),
          'success'
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t('toasts.simulationFailed');
      setGlobalError(message);
      showToast(message, 'error');
    } finally {
      setIsSimulating(false);
    }
  };

  const handleReset = async () => {
    setResetConfirmOpen(false);
    setIsSimulating(true);
    setGlobalError(null);
    try {
      await api.resetSimulation();
      setSelectedIncidentId(null);
      await refreshAll();
      showToast(t('toasts.labReset'), 'info');
    } catch (err) {
      const message = err instanceof Error ? err.message : t('toasts.resetFailed');
      setGlobalError(message);
      showToast(message, 'error');
    } finally {
      setIsSimulating(false);
    }
  };

  const handleInspectIncident = (incidentId: string) => {
    setSelectedIncidentId(incidentId);
    navigateTo('investigation', incidentId);
  };

  const handleInspectIdentity = (identityId: string) => {
    setSelectedIdentityId(identityId);
    navigateTo('identities', identityId);
  };

  const handleInspectIdentityByName = (identityName: string) => {
    const match = identities.find((item) => item.name === identityName);
    if (match) {
      handleInspectIdentity(match.id);
    } else {
      navigateTo('identities');
    }
  };

  const activeIncidentCount = metrics?.activeIncidents ?? 0;
  const pendingResponseCount = metrics?.pendingResponses ?? 0;
  const honeyAlertCount = metrics?.honeyInteractions ?? 0;

  return (
    <Layout
      activePage={activePage}
      onNavigate={(page) => navigateTo(page)}
      activeIncidentCount={activeIncidentCount}
      pendingResponseCount={pendingResponseCount}
      honeyAlertCount={honeyAlertCount}
      userName={userName}
      userRole={userRole}
      isSimulating={isSimulating}
      theme={theme}
      resetConfirmOpen={resetConfirmOpen}
      onRequestReset={() => setResetConfirmOpen(true)}
      onCancelReset={() => setResetConfirmOpen(false)}
      onConfirmReset={() => void handleReset()}
      onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      onOpenCommandPalette={() => setPaletteOpen(true)}
      onOpenGuide={() => setGuideOpen(true)}
      onQuickSimulate={() =>
        void handleRunScenario(scenarios[0]?.id ?? 'scn-payment-escalation', 'full')
      }
      onLanguageChanged={(lang) => {
        showToast(t('toasts.languageChanged', { language: lang.nativeName, lng: lang.code }), 'info');
      }}
    >
      {globalError && (
        <div
          role="alert"
          className="mb-6 px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5] flex items-center justify-between gap-4"
        >
          <span>{globalError}</span>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="underline font-medium shrink-0"
          >
            {t('common.retry')}
          </button>
        </div>
      )}

      {loading && !metrics ? (
        <div className="space-y-6 animate-pulse">
          <div className="h-24 sx-panel" />
          <div className="h-28 sx-panel" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 h-72 sx-panel" />
            <div className="lg:col-span-7 h-72 sx-panel" />
          </div>
        </div>
      ) : (
        <>
          {activePage === 'overview' && metrics && (
            <OverviewPage
              metrics={metrics}
              incidents={incidents}
              identities={identities}
              selectedSeverities={selectedSeverities}
              onChangeSeverities={setSelectedSeverities}
              evaluation={evaluation}
              scenarios={scenarios}
              simulationState={simulationState}
              isSimulating={isSimulating}
              theme={theme}
              onRunScenario={(id, mode) => void handleRunScenario(id, mode)}
              onRequestReset={() => setResetConfirmOpen(true)}
              onInspectIncident={handleInspectIncident}
              onInspectIdentityByName={handleInspectIdentityByName}
              onNavigate={(page) => navigateTo(page)}
              onNotify={showToast}
            />
          )}

          {activePage === 'identities' && (
            <IdentityPage
              identities={identities}
              selectedIdentityId={selectedIdentityId}
              onSelectIdentity={(id) => {
                setSelectedIdentityId(id);
                window.history.replaceState(null, '', `#identities/${encodeURIComponent(id)}`);
              }}
              onInspectIncident={handleInspectIncident}
              theme={theme}
              onIdentityUpdated={() => {
                void refreshAll();
                showToast(t('toasts.baselineUpdated'), 'success');
              }}
            />
          )}

          {activePage === 'graph' && (
            <GraphExplorerPage
              incidents={incidents}
              selectedIncidentId={selectedIncidentId}
              onSelectIncident={(id) => {
                setSelectedIncidentId(id);
                window.history.replaceState(null, '', `#graph/${encodeURIComponent(id)}`);
              }}
              onOpenInvestigation={handleInspectIncident}
              onInspectIdentityByName={handleInspectIdentityByName}
              theme={theme}
            />
          )}

          {activePage === 'investigation' && (
            <InvestigationPage
              incidents={incidents}
              identities={identities}
              selectedSeverities={selectedSeverities}
              onChangeSeverities={setSelectedSeverities}
              selectedIncidentId={selectedIncidentId}
              onSelectIncident={(id) => {
                setSelectedIncidentId(id);
                window.history.replaceState(null, '', `#investigation/${encodeURIComponent(id)}`);
              }}
              onInspectIdentityByName={handleInspectIdentityByName}
              onNavigate={(page) => navigateTo(page)}
              onNotify={showToast}
              theme={theme}
            />
          )}

          {activePage === 'deception' && (
            <DeceptionPage
              honeyIdentities={honeyIdentities}
              honeyEvents={honeyEvents}
              onRefresh={() => void refreshAll()}
              onInspectIncident={handleInspectIncident}
              onInspectIdentityByName={handleInspectIdentityByName}
              onNotify={showToast}
            />
          )}

          {activePage === 'responses' && (
            <ResponsePage
              responses={responses}
              onRefresh={() => void refreshAll()}
              onInspectIncident={handleInspectIncident}
              onNotify={showToast}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              evaluation={evaluation}
              theme={theme}
              onChangeTheme={setTheme}
              onSettingsUpdated={() => {
                void refreshAll();
                showToast(t('toasts.thresholdsSaved'), 'success');
              }}
              onReset={() => void handleReset()}
            />
          )}
        </>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        identities={identities}
        incidents={incidents}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onRunSimulation={() =>
          void handleRunScenario(scenarios[0]?.id ?? 'scn-payment-escalation', 'full')
        }
        onStepSimulation={() =>
          void handleRunScenario(scenarios[0]?.id ?? 'scn-payment-escalation', 'step')
        }
        onRequestReset={() => setResetConfirmOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
        onNavigate={(page) => navigateTo(page)}
        onSelectIncident={handleInspectIncident}
        onSelectIdentity={handleInspectIdentity}
      />

      <HowToUseModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onNavigate={(page) => navigateTo(page)}
        onRunDemo={() =>
          void handleRunScenario(scenarios[0]?.id ?? 'scn-payment-escalation', 'full')
        }
        isSimulating={isSimulating}
      />

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`sx-toast fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-lg border text-xs font-medium flex items-center gap-3 backdrop-blur-md shadow-lg ${
            toast.tone === 'success'
              ? 'bg-[var(--sx-surface)] border-[#22C55E]/40 text-[#15803D] dark:text-[#86EFAC]'
              : toast.tone === 'error'
                ? 'bg-[var(--sx-surface)] border-[#EF4444]/40 text-[#DC2626] dark:text-[#FCA5A5]'
                : 'bg-[var(--sx-surface)] border-[var(--sx-accent)]/40 text-[var(--sx-text)]'
          }`}
        >
          <span className="leading-snug">{toast.text}</span>
          <button
            type="button"
            aria-label={t('common.dismissNotification')}
            onClick={() => setToast(null)}
            className="text-[var(--sx-text-muted)] hover:text-[var(--sx-text)] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </Layout>
  );
}
