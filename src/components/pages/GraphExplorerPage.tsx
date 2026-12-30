import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { EdgeConfidence, EvidenceObject, GraphNode, IncidentRecord } from '../../shared/types';
import { api, type IncidentGraphResponse } from '../../lib/api';
import { copyText } from '../../lib/download';
import { AttackGraphCanvas } from '../AttackGraphCanvas';
import { formatUtcTime, severityColorClass, severityLabel } from '../../lib/format';
import type { ThemeMode } from '../Layout';

interface GraphExplorerPageProps {
  incidents: IncidentRecord[];
  selectedIncidentId: string | null;
  onSelectIncident: (id: string) => void;
  onOpenInvestigation: (id: string) => void;
  onInspectIdentityByName?: (identityName: string) => void;
  theme: ThemeMode;
}

export function GraphExplorerPage({
  incidents,
  selectedIncidentId,
  onSelectIncident,
  onOpenInvestigation,
  onInspectIdentityByName,
  theme,
}: GraphExplorerPageProps) {
  const { t } = useTranslation();
  const activeId = selectedIncidentId ?? incidents[0]?.id ?? null;
  const [graph, setGraph] = useState<IncidentGraphResponse | null>(null);
  const [edgeFilter, setEdgeFilter] = useState<'all' | EdgeConfidence>('all');
  const [nodeQuery, setNodeQuery] = useState('');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [evidence, setEvidence] = useState<EvidenceObject | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeId) {
      setGraph(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    setSelectedNode(null);
    setEvidence(null);
    setCopiedHash(false);
    api
      .getIncidentGraph(activeId)
      .then((res) => {
        if (mounted) setGraph(res);
      })
      .catch((err) => {
        if (mounted) setError(err instanceof Error ? err.message : t('graph.errors.loadFailed'));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeId]);

  useEffect(() => {
    const eventId = selectedNode?.data.eventId;
    setCopiedHash(false);
    if (!eventId) {
      setEvidence(null);
      return;
    }
    let mounted = true;
    api
      .getEvidence(eventId)
      .then((res) => {
        if (mounted) setEvidence(res.evidence);
      })
      .catch(() => {
        if (mounted) setEvidence(null);
      });
    return () => {
      mounted = false;
    };
  }, [selectedNode]);

  const handleCopyHash = async () => {
    if (!evidence?.sha256) return;
    await copyText(evidence.sha256);
    setCopiedHash(true);
    window.setTimeout(() => setCopiedHash(false), 1800);
  };

  const handleCopyJson = async () => {
    if (!evidence) return;
    await copyText(JSON.stringify(evidence.payload, null, 2));
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1800);
  };

  const matchingNodes = useMemo(() => {
    const q = nodeQuery.trim().toLowerCase();
    if (!q || !graph) return [];
    return graph.nodes
      .filter(
        (n) =>
          n.data.label.toLowerCase().includes(q) ||
          n.data.subtitle.toLowerCase().includes(q) ||
          n.data.entityType.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [graph, nodeQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">{t('graph.title')}</h1>
          <p className="text-sm text-[var(--sx-text-muted)] mt-1">
            {t('graph.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 shrink-0">
          <label htmlFor="graph-incident-select" className="sr-only">
            {t('graph.selectAria')}
          </label>
          <select
            id="graph-incident-select"
            value={activeId ?? ''}
            onChange={(e) => onSelectIncident(e.target.value)}
            disabled={incidents.length === 0}
            className="sx-input px-3 py-2 text-xs w-full sm:w-auto sm:max-w-[230px] min-h-[38px]"
          >
            {incidents.length === 0 ? (
              <option value="">{t('graph.noIncidents')}</option>
            ) : (
              incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.title} ({inc.riskScore}/100)
                </option>
              ))
            )}
          </select>

          <div className="sx-segmented flex items-center gap-1">
            {(['all', 'observed', 'inferred'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setEdgeFilter(mode)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  edgeFilter === mode
                    ? 'sx-segmented-active'
                    : 'text-[var(--sx-text-muted)] hover:text-[var(--sx-text)]'
                }`}
              >
                {mode === 'all'
                  ? t('graph.edgesAll')
                  : mode === 'observed'
                    ? t('graph.edgesObserved')
                    : t('graph.edgesInferred')}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Edge provenance legend & Node Search */}
      <div className="sx-panel flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-[var(--sx-text-muted)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="w-6 h-0.5 bg-[var(--sx-accent)] inline-block" aria-hidden="true" />
            <span>{t('graph.legendObserved')}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-6 border-t-2 border-dashed border-[#D97706] inline-block" aria-hidden="true" />
            <span>{t('graph.legendInferred')}</span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--sx-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <label htmlFor="graph-node-search" className="sr-only">
              {t('graph.searchAria')}
            </label>
            <input
              id="graph-node-search"
              type="search"
              value={nodeQuery}
              onChange={(e) => setNodeQuery(e.target.value)}
              placeholder={t('graph.searchPlaceholder')}
              className="sx-input pl-8 pr-2.5 py-1 text-xs w-64 max-w-full min-h-[32px]"
            />
          </div>
          {activeId && (
            <button
              type="button"
              onClick={() => onOpenInvestigation(activeId)}
              className="inline-flex items-center gap-1 text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
            >
              <span>{t('graph.openFullInvestigation')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {matchingNodes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--sx-text-muted)]">{t('graph.matches')}</span>
          {matchingNodes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setSelectedNode(n)}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-mono transition-colors ${
                selectedNode?.id === n.id
                  ? 'border-[var(--sx-accent)] bg-[var(--sx-accent-soft)] text-[var(--sx-accent)]'
                  : 'border-[var(--sx-border-strong)] bg-[var(--sx-surface)] text-[var(--sx-text-secondary)] hover:text-[var(--sx-text)]'
              }`}
            >
              {n.data.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8">
          {loading ? (
            <div className="h-[560px] sx-panel flex items-center justify-center text-xs text-[var(--sx-text-muted)]">
              {t('graph.loading')}
            </div>
          ) : (
            <AttackGraphCanvas
              nodes={graph?.nodes ?? []}
              edges={graph?.edges ?? []}
              edgeFilter={edgeFilter}
              heightClass="h-[560px]"
              onSelectNode={setSelectedNode}
              theme={theme}
            />
          )}
        </div>

        {/* Right Inspection Panel */}
        <aside className="xl:col-span-4 sx-panel p-5 space-y-5 min-h-[340px]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">{t('graph.inspector.title')}</h2>
              <p className="text-xs text-[var(--sx-text-muted)] mt-0.5">
                {t('graph.inspector.subtitle')}
              </p>
            </div>
            {selectedNode && (
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                aria-label={t('graph.inspector.clearAria')}
                className="p-1 rounded-md text-[var(--sx-text-muted)] hover:text-[var(--sx-text)] hover:bg-[var(--sx-elevated)] shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {!selectedNode ? (
            <div className="space-y-4 pt-4 border-t border-[var(--sx-border)] text-xs">
              {graph ? (
                <>
                  <div>
                    <p className="text-[var(--sx-text-muted)] font-medium">{t('graph.inspector.rootCause')}</p>
                    <p className="text-[var(--sx-text-secondary)] leading-relaxed mt-1">
                      {graph.rootCauseHypothesis}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-[var(--sx-border)] flex items-center justify-between">
                    <span className="text-[var(--sx-text-muted)]">{t('graph.inspector.topology')}</span>
                    <span className="font-mono text-[var(--sx-text)] tabular-nums">
                      {t('graph.inspector.topologyValue', {
                        nodes: graph.nodes.length,
                        edges: graph.edges.length,
                      })}
                    </span>
                  </div>
                  <div className="pt-3 border-t border-[var(--sx-border)]">
                    <p className="text-[var(--sx-text-muted)] font-medium mb-1.5">{t('graph.inspector.attackStages')}</p>
                    <ol className="space-y-1.5 text-[var(--sx-text-secondary)]">
                      {graph.attackStages.map((stage, i) => (
                        <li key={stage} className="flex items-baseline gap-2">
                          <span className="font-mono text-[11px] text-[var(--sx-accent)] tabular-nums">
                            {i + 1}.
                          </span>
                          <span>{stage}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </>
              ) : (
                <p className="text-[var(--sx-text-muted)]">{t('graph.inspector.noSelection')}</p>
              )}
            </div>
          ) : (
            <div className="space-y-4 pt-4 border-t border-[var(--sx-border)] text-xs">
              <div>
                <p className="text-[var(--sx-text-muted)]">
                  {t(`entityType.${selectedNode.data.entityType}`, {
                    defaultValue: selectedNode.data.entityType.replace('_', ' '),
                  })}
                </p>
                <p className="font-mono text-sm font-semibold text-[var(--sx-text)] mt-0.5 break-all">
                  {selectedNode.data.label}
                </p>
                {selectedNode.data.severity && (
                  <p className={`font-medium mt-1 ${severityColorClass(selectedNode.data.severity)}`}>
                    {severityLabel(selectedNode.data.severity, t)}
                    {selectedNode.data.riskScore
                      ? ` · ${t('graphCanvas.riskValue', { score: selectedNode.data.riskScore })}`
                      : ''}
                  </p>
                )}
                {selectedNode.data.entityType === 'identity' && onInspectIdentityByName && (
                  <button
                    type="button"
                    onClick={() => onInspectIdentityByName(selectedNode.data.label)}
                    className="inline-flex items-center gap-1 text-xs text-[var(--sx-accent)] hover:opacity-80 font-medium mt-2"
                  >
                    <span>{t('graph.inspector.inspectDna')}</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>

              {selectedNode.data.timestamp && (
                <div>
                  <p className="text-[var(--sx-text-muted)]">{t('common.timestamp')}</p>
                  <p className="font-mono text-[var(--sx-text-secondary)] mt-0.5 tabular-nums">
                    {formatUtcTime(selectedNode.data.timestamp)}
                  </p>
                </div>
              )}

              <dl className="space-y-2.5 border-t border-[var(--sx-border)] pt-3">
                {Object.entries(selectedNode.data.details).map(([key, val]) => (
                  <div key={key}>
                    <dt className="text-[var(--sx-text-muted)] capitalize">{key.replace(/([A-Z])/g, ' $1')}</dt>
                    <dd className="font-mono text-[11px] text-[var(--sx-text-secondary)] break-all mt-0.5">
                      {String(val)}
                    </dd>
                  </div>
                ))}
              </dl>

              {evidence && (
                <div className="border-t border-[var(--sx-border)] pt-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-[var(--sx-text)]">{t('graph.inspector.evidenceTitle')}</p>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyHash()}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--sx-accent)] hover:opacity-80 font-medium shrink-0"
                      >
                        {copiedHash ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>{t('common.copied')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>{t('common.copySha256')}</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyJson()}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--sx-text-secondary)] hover:text-[var(--sx-text)] font-medium shrink-0"
                      >
                        {copiedJson ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>{t('common.copied')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>{t('common.copyJson')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <p className="font-mono text-[11px] text-[var(--sx-text-muted)] break-all">
                    {evidence.sha256.slice(0, 32)}…
                  </p>
                  <pre className="p-3 rounded-lg bg-[var(--sx-code-bg)] border border-[var(--sx-border)] font-mono text-[10px] text-[var(--sx-text-secondary)] overflow-x-auto max-h-48 leading-relaxed">
                    {JSON.stringify(evidence.payload, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
