import { useState, type FormEvent } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import type { HoneyIdentityRecord, HoneyInteractionEvent } from '../../shared/types';
import { api } from '../../lib/api';
import { copyText } from '../../lib/download';
import { decoyTypeLabel, formatUtcTime, severityColorClass, severityLabel } from '../../lib/format';

interface DeceptionPageProps {
  honeyIdentities: HoneyIdentityRecord[];
  honeyEvents: HoneyInteractionEvent[];
  onRefresh: () => void;
  onInspectIncident: (incidentId: string) => void;
  onInspectIdentityByName?: (identityName: string) => void;
  onNotify?: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function DeceptionPage({
  honeyIdentities,
  honeyEvents,
  onRefresh,
  onInspectIncident,
  onInspectIdentityByName,
  onNotify,
}: DeceptionPageProps) {
  const [name, setName] = useState('');
  const [decoyType, setDecoyType] = useState<HoneyIdentityRecord['decoyType']>('iam_role_canary');
  const [placement, setPlacement] = useState('');
  const [description, setDescription] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleCopyArn = async (id: string, arn: string) => {
    await copyText(arn);
    setCopiedId(id);
    onNotify?.('Synthetic decoy ARN copied to clipboard.', 'info');
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const armedCount = honeyIdentities.filter((h) => h.status !== 'triggered').length;
  const triggeredCount = honeyIdentities.filter((h) => h.status === 'triggered').length;

  const previewSlug = name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
  const previewName = previewSlug
    ? previewSlug.startsWith('honey-')
      ? previewSlug
      : `honey-${previewSlug}`
    : 'honey-prod-root-billing-canary';
  const previewArn =
    decoyType === 'iam_role_canary'
      ? `arn:aws:iam::111122223333:role/${previewName}`
      : decoyType === 'service_account_canary'
        ? `arn:aws:iam::111122223333:user/${previewName}`
        : `arn:aws:secretsmanager:ap-south-1:111122223333:secret:${previewName}`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (name.trim().length < 3) {
      setError('Decoy name must be at least 3 characters (letters, numbers, hyphens, underscores).');
      return;
    }
    if (placement.trim().length < 3) {
      setError('Specify where the synthetic decoy identifier is placed.');
      return;
    }
    if (description.trim().length < 5) {
      setError('Provide a short description of what this canary monitors.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createHoneyIdentity({
        name: name.trim(),
        decoyType,
        placement: placement.trim(),
        description: description.trim(),
      });
      setSuccess(`Created synthetic decoy '${res.honeyIdentity.name}' with zero real permissions.`);
      setName('');
      setPlacement('');
      setDescription('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create synthetic honey identity.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sx-text)] tracking-tight">Deception Center</h1>
        <p className="text-sm text-[var(--sx-text-muted)] mt-1">
          Non-privileged synthetic honey identities designed strictly for controlled decoy monitoring. Real AWS credentials and IAM permissions are never granted.
        </p>
      </div>

      {/* Hairline Summary Strip */}
      <section className="sx-panel grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--sx-border)]">
        {[
          { label: 'Total Decoys', value: honeyIdentities.length, tone: 'text-[var(--sx-text)]' },
          { label: 'Armed Canaries', value: armedCount, tone: 'text-[#15803D] dark:text-[#4ADE80]' },
          {
            label: 'Triggered Alerts',
            value: triggeredCount,
            tone: triggeredCount > 0 ? 'text-[#DC2626] dark:text-[#F87171]' : 'text-[var(--sx-text)]',
          },
          { label: 'Real Privileges Granted', value: 0, tone: 'text-[var(--sx-accent)]' },
        ].map((item) => (
          <div key={item.label} className="px-5 py-4">
            <p className="text-xs text-[var(--sx-text-muted)]">{item.label}</p>
            <p className={`font-mono text-2xl font-semibold tabular-nums mt-1 ${item.tone}`}>
              {item.value}
            </p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-6 items-start">
        {/* Create Decoy Form */}
        <form onSubmit={handleSubmit} noValidate className="sx-panel p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[var(--sx-text)]">Create Synthetic Honey Identity</h2>
            <p className="text-xs text-[var(--sx-text-muted)]">
              All decoys are locked to zero real privileges (simulated canary ARNs only).
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3 py-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]"
            >
              {error}
            </div>
          )}
          {success && (
            <div
              role="status"
              className="px-3 py-2.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#15803D] dark:text-[#86EFAC]"
            >
              {success}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="honey-name" className="block text-xs font-medium text-[var(--sx-text-secondary)]">
              Decoy Name
            </label>
            <input
              id="honey-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. prod-root-billing-canary"
              className="sx-input w-full px-3 py-2 text-xs min-h-[38px]"
            />
            <p className="text-[11px] text-[var(--sx-text-muted)]">
              Automatically prefixed with <span className="font-mono text-[var(--sx-text-secondary)]">honey-</span>.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="honey-type" className="block text-xs font-medium text-[var(--sx-text-secondary)]">
              Decoy Type
            </label>
            <select
              id="honey-type"
              value={decoyType}
              onChange={(e) => setDecoyType(e.target.value as HoneyIdentityRecord['decoyType'])}
              className="sx-input w-full px-3 py-2 text-xs min-h-[38px]"
            >
              <option value="iam_role_canary">IAM Role Canary</option>
              <option value="service_account_canary">Service Account Canary</option>
              <option value="secret_alias_canary">Secret Alias Canary</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="honey-placement" className="block text-xs font-medium text-[var(--sx-text-secondary)]">
              Placement Context
            </label>
            <input
              id="honey-placement"
              type="text"
              value={placement}
              onChange={(e) => setPlacement(e.target.value)}
              placeholder="e.g. Non-production role catalog"
              className="sx-input w-full px-3 py-2 text-xs min-h-[38px]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="honey-desc" className="block text-xs font-medium text-[var(--sx-text-secondary)]">
              Monitoring Purpose
            </label>
            <textarea
              id="honey-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what suspicious interaction this decoy detects."
              className="sx-input w-full px-3 py-2 text-xs"
            />
          </div>

          <div className="pt-2 border-t border-[var(--sx-border)] space-y-1">
            <p className="text-[11px] text-[var(--sx-text-muted)]">Generated Synthetic ARN Preview</p>
            <p className="font-mono text-[11px] text-[var(--sx-accent)] break-all leading-relaxed">
              {previewArn}
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="sx-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs disabled:opacity-60 min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{submitting ? 'Creating…' : 'Create Honey Identity'}</span>
          </button>
        </form>

        {/* Decoy Inventory + Interaction Alerts */}
        <div className="min-w-0 space-y-6">
          <section className="sx-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sx-border)] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">Synthetic Decoy Inventory</h2>
              <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">
                {honeyIdentities.length} decoys · 0 real permissions
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                    <th className="py-2.5 pl-5 pr-3 font-medium">Decoy Identifier</th>
                    <th className="py-2.5 px-3 font-medium">Type</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Hits</th>
                    <th className="py-2.5 pl-3 pr-5 font-medium">Created By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sx-border)]">
                  {honeyIdentities.map((h) => (
                    <tr key={h.id} className="sx-table-row">
                      <td className="py-3 pl-5 pr-3 max-w-[260px]">
                        <p className="font-mono font-medium text-[var(--sx-text)] truncate" title={h.name}>
                          {h.name}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                          <p
                            className="font-mono text-[11px] text-[var(--sx-text-muted)] truncate"
                            title={h.syntheticArn}
                          >
                            {h.syntheticArn}
                          </p>
                          <button
                            type="button"
                            onClick={() => void handleCopyArn(h.id, h.syntheticArn)}
                            aria-label={`Copy ARN for ${h.name}`}
                            title="Copy synthetic ARN"
                            className="text-[var(--sx-text-muted)] hover:text-[var(--sx-accent)] shrink-0 transition-colors"
                          >
                            {copiedId === h.id ? (
                              <Check className="w-3 h-3 text-[#15803D] dark:text-[#4ADE80]" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3 h-3" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[var(--sx-text-secondary)] whitespace-nowrap">
                        {decoyTypeLabel(h.decoyType)}
                      </td>
                      <td
                        className={`py-3 px-3 font-medium whitespace-nowrap ${
                          h.status === 'triggered'
                            ? 'text-[#DC2626] dark:text-[#F87171]'
                            : 'text-[#15803D] dark:text-[#4ADE80]'
                        }`}
                      >
                        {h.status === 'triggered' ? 'Triggered' : 'Armed'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--sx-text)]">
                        {h.interactionCount}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-[var(--sx-text-muted)] whitespace-nowrap">{h.createdBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="sx-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--sx-border)] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--sx-text)]">High-Priority Decoy Interaction Events</h2>
              <span className="text-xs text-[var(--sx-text-muted)] tabular-nums">{honeyEvents.length} events</span>
            </div>
            {honeyEvents.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-[var(--sx-text)] font-medium">No decoy interactions recorded</p>
                <p className="text-xs text-[var(--sx-text-muted)] mt-1">
                  Run a simulation scenario to trigger controlled interaction alerts against a synthetic canary.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--sx-border)] text-[var(--sx-text-muted)]">
                      <th className="py-2.5 pl-4 pr-2.5 font-medium whitespace-nowrap">Time (UTC)</th>
                      <th className="py-2.5 px-2.5 font-medium">Decoy</th>
                      <th className="py-2.5 px-2.5 font-medium">Actor</th>
                      <th className="py-2.5 px-2.5 font-medium">Action</th>
                      <th className="py-2.5 px-2.5 font-medium">Severity</th>
                      <th className="py-2.5 pl-2.5 pr-4 font-medium text-right whitespace-nowrap">Incident</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sx-border)]">
                    {honeyEvents.map((ev) => (
                      <tr key={ev.id} className="sx-table-row">
                        <td className="py-3 pl-4 pr-2.5 font-mono text-[var(--sx-text-muted)] whitespace-nowrap tabular-nums">
                          {formatUtcTime(ev.timestamp).slice(11, 19)}
                        </td>
                        <td
                          className="py-3 px-2.5 font-mono text-[var(--sx-text)] max-w-[155px] truncate"
                          title={ev.honeyIdentityName}
                        >
                          {ev.honeyIdentityName}
                        </td>
                        <td
                          className="py-3 px-2.5 font-mono max-w-[140px] truncate"
                          title={ev.actorIdentityName}
                        >
                          {onInspectIdentityByName ? (
                            <button
                              type="button"
                              onClick={() => onInspectIdentityByName(ev.actorIdentityName)}
                              className="text-[var(--sx-text-secondary)] hover:text-[var(--sx-accent)] hover:underline truncate max-w-full transition-colors"
                            >
                              {ev.actorIdentityName}
                            </button>
                          ) : (
                            <span className="text-[var(--sx-text-secondary)]">{ev.actorIdentityName}</span>
                          )}
                        </td>
                        <td className="py-3 px-2.5 text-[var(--sx-text-secondary)] whitespace-nowrap">{ev.action}</td>
                        <td className={`py-3 px-2.5 font-medium whitespace-nowrap ${severityColorClass(ev.severity)}`}>
                          {severityLabel(ev.severity)}
                        </td>
                        <td className="py-3 pl-2.5 pr-4 text-right">
                          {ev.incidentId ? (
                            <button
                              type="button"
                              onClick={() => onInspectIncident(ev.incidentId!)}
                              className="text-[var(--sx-accent)] hover:opacity-80 font-medium whitespace-nowrap transition-opacity"
                            >
                              Open Incident
                            </button>
                          ) : (
                            <span className="text-[var(--sx-text-muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
