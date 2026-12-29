import { useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type NodeProps,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Fingerprint,
  Zap,
  Database,
  ShieldAlert,
  FileWarning,
  AlertOctagon,
  KeyRound,
} from 'lucide-react';
import type { EdgeConfidence, GraphEdgeRecord, GraphNode, GraphNodeData } from '../shared/types';
import { severityHex } from '../lib/format';
import type { ThemeMode } from './Layout';

function entityIcon(type: GraphNodeData['entityType']) {
  switch (type) {
    case 'identity':
      return Fingerprint;
    case 'api_operation':
      return Zap;
    case 'permission_change':
      return KeyRound;
    case 'resource':
      return Database;
    case 'honey_identity':
      return ShieldAlert;
    case 'finding':
      return FileWarning;
    case 'incident':
      return AlertOctagon;
    default:
      return Zap;
  }
}

function entityTypeLabel(type: GraphNodeData['entityType']) {
  switch (type) {
    case 'identity':
      return 'Identity';
    case 'api_operation':
      return 'API Operation';
    case 'permission_change':
      return 'IAM Change';
    case 'resource':
      return 'Resource';
    case 'honey_identity':
      return 'Honey Decoy';
    case 'finding':
      return 'Finding';
    case 'incident':
      return 'Incident';
    default:
      return 'Event';
  }
}

function SentinelCustomNode({ data, selected }: NodeProps<Node<GraphNodeData>>) {
  const Icon = entityIcon(data.entityType);
  const accentColor = data.suspicious
    ? severityHex(data.severity ?? 'high')
    : '#3B82F6';

  return (
    <div
      className={`w-[236px] rounded-xl bg-[var(--sx-node-bg)] border transition-all duration-150 px-3.5 py-3 text-left ${
        selected
          ? 'border-[var(--sx-accent)] shadow-[0_0_0_1px_var(--sx-accent),0_10px_24px_var(--sx-accent-soft)]'
          : data.suspicious
            ? 'border-[var(--sx-border-strong)] hover:border-[var(--sx-accent)]'
            : 'border-[var(--sx-border)] hover:border-[var(--sx-border-strong)]'
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2 !h-2 !bg-[var(--sx-text-muted)] !border-[var(--sx-node-bg)]"
      />
      <div className="flex items-start gap-2.5">
        <div
          className="mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[var(--sx-elevated)]"
          style={{ color: accentColor }}
        >
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-[var(--sx-text-muted)] leading-none mb-1">
            {entityTypeLabel(data.entityType)}
          </div>
          <div className="text-xs font-semibold text-[var(--sx-text)] truncate">{data.label}</div>
          <div className="text-[11px] text-[var(--sx-text-muted)] truncate mt-0.5">
            {data.subtitle}
          </div>
          {typeof data.riskScore === 'number' && data.riskScore > 0 && (
            <div
              className="font-mono text-[11px] tabular-nums mt-1.5 font-medium"
              style={{ color: accentColor }}
            >
              Risk {data.riskScore}/100
            </div>
          )}
        </div>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2 !h-2 !bg-[var(--sx-accent)] !border-[var(--sx-node-bg)]"
      />
    </div>
  );
}

const nodeTypes = {
  sentinelNode: SentinelCustomNode,
};

interface AttackGraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdgeRecord[];
  edgeFilter?: 'all' | EdgeConfidence;
  heightClass?: string;
  onSelectNode?: (node: GraphNode | null) => void;
  showMiniMap?: boolean;
  theme?: ThemeMode;
}

export function AttackGraphCanvas({
  nodes,
  edges,
  edgeFilter = 'all',
  heightClass = 'h-[520px]',
  onSelectNode,
  showMiniMap = true,
  theme = 'dark',
}: AttackGraphCanvasProps) {
  const isDark = theme === 'dark';

  const rfNodes = useMemo<Node<GraphNodeData>[]>(() => {
    return nodes.map((n) => ({
      id: n.id,
      type: 'sentinelNode',
      position: n.position,
      data: n.data,
    }));
  }, [nodes]);

  const rfEdges = useMemo<Edge[]>(() => {
    const filtered =
      edgeFilter === 'all' ? edges : edges.filter((e) => e.confidence === edgeFilter);

    return filtered.map((e) => {
      const isInferred = e.confidence === 'inferred';
      const stroke = e.suspicious
        ? isInferred
          ? '#D97706'
          : isDark
            ? '#22D3EE'
            : '#0E7490'
        : isDark
          ? '#64748B'
          : '#94A3B8';

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        type: 'smoothstep',
        animated: isInferred && e.suspicious,
        style: {
          stroke,
          strokeWidth: e.suspicious ? 1.8 : 1.3,
          strokeDasharray: isInferred ? '6 4' : undefined,
        },
        labelStyle: {
          fill: isDark ? '#CBD5E1' : '#334155',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        labelBgStyle: {
          fill: isDark ? '#0A0E13' : '#F8FAFC',
          fillOpacity: 0.94,
        },
        labelBgPadding: [5, 2] as [number, number],
        labelBgBorderRadius: 4,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: stroke,
          width: 14,
          height: 14,
        },
      };
    });
  }, [edges, edgeFilter, isDark]);

  if (nodes.length === 0) {
    return (
      <div
        className={`${heightClass} sx-panel flex items-center justify-center p-6 text-center`}
      >
        <div>
          <p className="text-sm font-medium text-[var(--sx-text)]">No correlated attack graph yet</p>
          <p className="text-xs text-[var(--sx-text-muted)] mt-1">
            Run a simulation scenario to correlate events into a ShadowTrace attack graph.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="attack-graph-canvas"
      className={`${heightClass} w-full rounded-xl border border-[var(--sx-border)] bg-[var(--sx-graph-bg)] overflow-hidden`}
    >
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.3}
        maxZoom={1.6}
        onNodeClick={(_event, node) => {
          const original = nodes.find((n) => n.id === node.id) ?? null;
          onSelectNode?.(original);
        }}
        onPaneClick={() => onSelectNode?.(null)}
      >
        <Background
          color={isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.12)'}
          gap={26}
          size={1}
        />
        <Controls showInteractive={false} />
        {showMiniMap && (
          <MiniMap
            style={{ width: 128, height: 82 }}
            nodeColor={(n) => {
              const d = n.data as GraphNodeData;
              return d.suspicious ? severityHex(d.severity ?? 'high') : '#3B82F6';
            }}
            maskColor={isDark ? 'rgba(9, 12, 16, 0.72)' : 'rgba(241, 245, 249, 0.75)'}
          />
        )}
      </ReactFlow>
    </div>
  );
}
