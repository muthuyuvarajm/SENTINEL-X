import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Moon, RotateCcw, Save, Sun } from 'lucide-react';
import type { DetectionSettings, EvaluationMetrics } from '../../shared/types';
import { api, type SettingsResponse } from '../../lib/api';
import type { ThemeMode } from '../Layout';

interface SettingsPageProps {
  evaluation: EvaluationMetrics | null;
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  onSettingsUpdated: () => void;
  onReset: () => void;
}

export function SettingsPage({
  evaluation,
  theme,
  onChangeTheme,
  onSettingsUpdated,
  onReset,
}: SettingsPageProps) {
  const { t } = useTranslation();
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [form, setForm] = useState<DetectionSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showOpenApi, setShowOpenApi] = useState(false);
  const [openApiJson, setOpenApiJson] = useState<string | null>(null);
  const [copiedSpec, setCopiedSpec] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => {
        setData(res);
        setForm(res.settings);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : t('settings.errors.loadFailed'));
      });
  }, [t]);

  const handleToggleOpenApi = async () => {
    if (showOpenApi) {
      setShowOpenApi(false);
      return;
    }
    setShowOpenApi(true);
    if (!openApiJson) {
      try {
        const res = await fetch('/api/v1/openapi.json');
        const json = await res.json();
        setOpenApiJson(JSON.stringify(json, null, 2));
      } catch {
        setOpenApiJson(t('settings.runtime.specError'));
      }
    }
  };

  const handleCopySpec = () => {
    if (!openApiJson) return;
    navigator.clipboard?.writeText(openApiJson).catch(() => {
      // Clipboard unavailable in restricted contexts
    });
    setCopiedSpec(true);
    window.setTimeout(() => setCopiedSpec(false), 1800);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setError(null);
    setFeedback(null);

    if (form.highSeverityThreshold >= form.criticalSeverityThreshold) {
      setError(t('settings.errors.thresholdOrder'));
      return;
    }

    setSaving(true);
    try {
      const updated = await api.updateSettings(form);
      setForm(updated.settings);
      setFeedback(t('settings.feedback.saved'));
      onSettingsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 5000);
      return;
    }
    setConfirmReset(false);
    onReset();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">{t('settings.title')}</h1>
        <p className="text-sm text-[var(--sx-text-muted)] mt-1">
          {t('settings.subtitle')}
        </p>
      </div>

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

      {/* Appearance Switcher */}
      <section className="sx-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('settings.appearance.title')}</h2>
          <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
            {t('settings.appearance.subtitle')}
          </p>
        </div>
        <div className="sx-segmented flex items-center gap-1 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              theme === 'dark'
                ? 'sx-segmented-active'
                : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('settings.appearance.dark')}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              theme === 'light'
                ? 'sx-segmented-active'
                : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('settings.appearance.light')}</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Detection Thresholds Form */}
        <form onSubmit={handleSave} noValidate className="xl:col-span-6 sx-panel p-6 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('settings.thresholds.title')}</h2>
            <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
              {t('settings.thresholds.subtitle')}
            </p>
          </div>

          {!form ? (
            <p className="text-xs text-[var(--sx-text-muted)]">{t('settings.thresholds.loading')}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-3 border-t border-[var(--sx-border)]">
              <div className="space-y-1.5">
                <label htmlFor="set-z" className="block text-[var(--sx-text-secondary)] font-medium">
                  {t('settings.thresholds.zScore')}
                </label>
                <input
                  id="set-z"
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="10"
                  value={form.zScoreThreshold}
                  onChange={(e) => setForm({ ...form, zScoreThreshold: Number(e.target.value) })}
                  className="sx-input w-full px-3 py-2 font-mono min-h-[38px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="set-window" className="block text-[var(--sx-text-secondary)] font-medium">
                  {t('settings.thresholds.window')}
                </label>
                <input
                  id="set-window"
                  type="number"
                  min="5"
                  max="1440"
                  value={form.correlationWindowMinutes}
                  onChange={(e) => setForm({ ...form, correlationWindowMinutes: Number(e.target.value) })}
                  className="sx-input w-full px-3 py-2 font-mono min-h-[38px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="set-offhours" className="block text-[var(--sx-text-secondary)] font-medium">
                  {t('settings.thresholds.offHours')}
                </label>
                <input
                  id="set-offhours"
                  type="number"
                  min="0"
                  max="40"
                  value={form.offHoursRiskBonus}
                  onChange={(e) => setForm({ ...form, offHoursRiskBonus: Number(e.target.value) })}
                  className="sx-input w-full px-3 py-2 font-mono min-h-[38px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="set-decoy" className="block text-[var(--sx-text-secondary)] font-medium">
                  {t('settings.thresholds.decoyFloor')}
                </label>
                <input
                  id="set-decoy"
                  type="number"
                  min="50"
                  max="95"
                  value={form.decoyAutoEscalateMinScore}
                  onChange={(e) => setForm({ ...form, decoyAutoEscalateMinScore: Number(e.target.value) })}
                  className="sx-input w-full px-3 py-2 font-mono min-h-[38px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="set-high" className="block text-[var(--sx-text-secondary)] font-medium">
                  {t('settings.thresholds.high')}
                </label>
                <input
                  id="set-high"
                  type="number"
                  min="30"
                  max="74"
                  value={form.highSeverityThreshold}
                  onChange={(e) => setForm({ ...form, highSeverityThreshold: Number(e.target.value) })}
                  className="sx-input w-full px-3 py-2 font-mono min-h-[38px]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="set-critical" className="block text-[var(--sx-text-secondary)] font-medium">
                  {t('settings.thresholds.critical')}
                </label>
                <input
                  id="set-critical"
                  type="number"
                  min="50"
                  max="99"
                  value={form.criticalSeverityThreshold}
                  onChange={(e) => setForm({ ...form, criticalSeverityThreshold: Number(e.target.value) })}
                  className="sx-input w-full px-3 py-2 font-mono min-h-[38px]"
                />
              </div>

              <label
                htmlFor="set-autorec"
                className="sm:col-span-2 flex items-start gap-2.5 pt-2 text-[var(--sx-text-secondary)] cursor-pointer select-none"
              >
                <input
                  id="set-autorec"
                  type="checkbox"
                  checked={form.autoRecommendContainment}
                  onChange={(e) => setForm({ ...form, autoRecommendContainment: e.target.checked })}
                  className="w-4 h-4 mt-0.5 accent-[var(--sx-accent)] shrink-0"
                />
                <span>
                  {t('settings.thresholds.autoRecommend')}
                </span>
              </label>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--sx-border)] flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={saving || !form}
              className="sx-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60 min-h-[38px]"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? t('settings.thresholds.saving') : t('settings.thresholds.save')}</span>
            </button>
            <button
              type="button"
              onClick={handleConfirmReset}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors min-h-[38px] ${
                confirmReset
                  ? 'bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#DC2626] dark:text-[#FCA5A5]'
                  : 'sx-btn-secondary'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{confirmReset ? t('settings.thresholds.confirmReset') : t('settings.thresholds.resetDb')}</span>
            </button>
          </div>
        </form>

        {/* Environment & Storage Architecture Status */}
        <div className="xl:col-span-6 space-y-6">
          <section className="sx-panel p-6 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('settings.runtime.title')}</h2>
              <div className="flex items-center gap-3">
                {showOpenApi && openApiJson && (
                  <button
                    type="button"
                    onClick={handleCopySpec}
                    className="inline-flex items-center gap-1 text-xs text-[var(--sx-text-secondary)] hover:text-[var(--sx-text)] font-medium whitespace-nowrap"
                  >
                    {copiedSpec ? (
                      <>
                        <Check className="w-3 h-3 text-[#15803D] dark:text-[#4ADE80]" aria-hidden="true" />
                        <span>{t('common.copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>{t('settings.runtime.copySpec')}</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleToggleOpenApi()}
                  className="text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
                >
                  {showOpenApi ? t('settings.runtime.hideSpec') : t('settings.runtime.previewSpec')}
                </button>
              </div>
            </div>
            <dl className="divide-y divide-[var(--sx-border)] text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--sx-text-muted)]">{t('settings.runtime.modeLabel')}</dt>
                <dd className="font-mono text-[var(--sx-text)] text-right">{t('settings.runtime.modeValue')}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--sx-text-muted)]">{t('settings.runtime.authLabel')}</dt>
                <dd className="font-mono text-[var(--sx-text-secondary)] text-right">
                  {data?.environment.cognitoConfigured ? t('settings.runtime.authCognito') : t('settings.runtime.authLocal')}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--sx-text-muted)]">{t('settings.runtime.aiLabel')}</dt>
                <dd className="font-mono text-[var(--sx-text-secondary)] text-right">
                  {data?.environment.bedrockConfigured ? t('settings.runtime.aiBedrock') : t('settings.runtime.aiFallback')}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[var(--sx-text-muted)]">{t('settings.runtime.bucketLabel')}</dt>
                <dd className="font-mono text-[var(--sx-text-secondary)] text-right">
                  {data?.environment.storage.evidenceBucket ?? 'sentinel-x-evidence-sim'}
                </dd>
              </div>
            </dl>
            {showOpenApi && (
              <pre className="p-3.5 rounded-lg bg-[var(--sx-code-bg)] border border-[var(--sx-border)] font-mono text-[10px] text-[var(--sx-text-secondary)] overflow-x-auto whitespace-pre-wrap break-words max-h-56 leading-relaxed">
                {openApiJson ?? t('settings.runtime.loadingSpec')}
              </pre>
            )}
          </section>

          <section className="sx-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--sx-border)]">
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('settings.tables.title')}</h2>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-3 divide-x divide-y divide-[var(--sx-border)] text-xs">
              {data
                ? Object.entries(data.environment.storage.counts).map(([table, count]) => (
                    <div key={table} className="px-5 py-3.5">
                      <dt className="text-[var(--sx-text-muted)] capitalize truncate">
                        {table.replace(/([A-Z])/g, ' $1')}
                      </dt>
                      <dd className="font-mono text-lg font-semibold tabular-nums text-[var(--sx-text)] mt-0.5">
                        {count}
                      </dd>
                    </div>
                  ))
                : null}
            </dl>
          </section>
        </div>
      </div>

      {/* Measured Evaluation Report */}
      {evaluation && (
        <section className="sx-panel overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--sx-border)] flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('settings.evaluation.title')}</h2>
              <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">{evaluation.note}</p>
            </div>
            <span className="font-mono text-[11px] text-[var(--sx-text-muted)] tabular-nums shrink-0">
              {t('settings.evaluation.sampleMeta', {
                total: evaluation.datasetSize,
                malicious: evaluation.maliciousSamples,
                benign: evaluation.benignSamples,
              })}
            </span>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-[var(--sx-border)] text-xs">
            {[
              [t('settings.evaluation.precision'), `${evaluation.precision}%`],
              [t('settings.evaluation.recall'), `${evaluation.recall}%`],
              [t('settings.evaluation.f1Score'), `${evaluation.f1Score}%`],
              [t('settings.evaluation.falsePositiveRate'), `${evaluation.falsePositiveRate}%`],
              [t('settings.evaluation.correlationAccuracy'), `${evaluation.correlationAccuracy}%`],
              [t('settings.evaluation.avgLatency'), `${evaluation.avgDetectionLatencyMs} ms`],
            ].map(([label, val]) => (
              <div key={label} className="px-5 py-4">
                <dt className="text-[var(--sx-text-muted)]">{label}</dt>
                <dd className="font-mono text-xl font-semibold tabular-nums text-[var(--sx-accent)] mt-1">
                  {val}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
