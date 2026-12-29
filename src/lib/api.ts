import type {
  DashboardMetrics,
  DetectionSettings,
  EvaluationMetrics,
  EvidenceObject,
  FindingRecord,
  GraphEdgeRecord,
  GraphNode,
  HoneyIdentityRecord,
  HoneyInteractionEvent,
  IdentityRecord,
  IncidentRecord,
  ResponseActionRecord,
  SecurityEvent,
  SimulationState,
} from '../shared/types';

// Analyst bearer token held strictly in JS memory (never localStorage/sessionStorage)
let sessionToken: string | null = null;
let sessionUser: { name: string; email: string; role: 'admin' | 'analyst' } | null = null;

export async function ensureSession(role: 'admin' | 'analyst' = 'admin') {
  if (sessionToken && sessionUser) return sessionUser;
  const res = await fetch('/api/v1/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    throw new Error('Unable to establish local analyst session');
  }
  const data = (await res.json()) as {
    token: string;
    user: { name: string; email: string; role: 'admin' | 'analyst' };
  };
  sessionToken = data.token;
  sessionUser = data.user;
  return data.user;
}

export function getCurrentUser() {
  return sessionUser;
}

async function apiRequest<T>(path: string, init?: RequestInit, requireAuth = false): Promise<T> {
  if (requireAuth && !sessionToken) {
    await ensureSession('admin');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  const res = await fetch(path, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (body as { message?: string }).message || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return body as T;
}

export interface SimulationScenarioSummary {
  id: string;
  name: string;
  description: string;
  targetIdentityName: string;
  expectedStages: string[];
  stepCount: number;
  steps: Array<{
    stepNumber: number;
    title: string;
    description: string;
    stageLabel: string;
  }>;
}

export interface IdentityDetailResponse {
  identity: IdentityRecord;
  recentEvents: SecurityEvent[];
  findings: FindingRecord[];
  incidents: IncidentRecord[];
}

export interface IncidentDetailResponse {
  incident: IncidentRecord;
  events: SecurityEvent[];
  findings: FindingRecord[];
  responses: ResponseActionRecord[];
  honeyEvents: HoneyInteractionEvent[];
}

export interface IncidentGraphResponse {
  incidentId: string;
  incidentTitle: string;
  severity: IncidentRecord['severity'];
  riskScore: number;
  nodes: GraphNode[];
  edges: GraphEdgeRecord[];
  attackStages: string[];
  rootCauseHypothesis: string;
}

export interface SettingsResponse {
  settings: DetectionSettings;
  environment: {
    runtime: string;
    awsConfigured: boolean;
    bedrockConfigured: boolean;
    cognitoConfigured: boolean;
    storage: {
      schemaVersion: number;
      storageMode: string;
      evidenceBucket: string;
      lastUpdatedAt: string;
      counts: Record<string, number>;
    };
  };
}

export const api = {
  getMetrics: () => apiRequest<DashboardMetrics>('/api/v1/metrics'),
  getEvaluation: () => apiRequest<{ metrics: EvaluationMetrics }>('/api/v1/evaluation'),
  getIdentities: () => apiRequest<{ items: IdentityRecord[] }>('/api/v1/identities'),
  getIdentity: (id: string) => apiRequest<IdentityDetailResponse>(`/api/v1/identities/${id}`),
  recalculateBaseline: (id: string, note?: string, approveCurrentPermissions = false) =>
    apiRequest<{ identity: IdentityRecord }>(
      `/api/v1/identities/${id}/baseline/recalculate`,
      { method: 'POST', body: JSON.stringify({ note, approveCurrentPermissions }) },
      true
    ),
  getFindings: (params?: { severity?: string; category?: string; identityId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.severity) qs.set('severity', params.severity);
    if (params?.category) qs.set('category', params.category);
    if (params?.identityId) qs.set('identityId', params.identityId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: FindingRecord[]; total: number }>(`/api/v1/findings${suffix}`);
  },
  getEvents: (pageSize = 40) =>
    apiRequest<{ items: SecurityEvent[]; total: number }>(`/api/v1/events?pageSize=${pageSize}`),
  getEvidence: (eventId: string) =>
    apiRequest<{ evidence: EvidenceObject }>(`/api/v1/evidence/${encodeURIComponent(eventId)}`),
  getIncidents: () => apiRequest<{ items: IncidentRecord[] }>('/api/v1/incidents'),
  getIncident: (id: string) => apiRequest<IncidentDetailResponse>(`/api/v1/incidents/${id}`),
  getIncidentGraph: (id: string) => apiRequest<IncidentGraphResponse>(`/api/v1/incidents/${id}/graph`),
  getHoneyIdentities: () => apiRequest<{ items: HoneyIdentityRecord[] }>('/api/v1/honey-identities'),
  createHoneyIdentity: (input: {
    name: string;
    decoyType: HoneyIdentityRecord['decoyType'];
    placement: string;
    description: string;
  }) =>
    apiRequest<{ honeyIdentity: HoneyIdentityRecord }>(
      '/api/v1/honey-identities',
      { method: 'POST', body: JSON.stringify(input) },
      true
    ),
  getHoneyEvents: () => apiRequest<{ items: HoneyInteractionEvent[] }>('/api/v1/honey-identities/events'),
  getResponses: () => apiRequest<{ items: ResponseActionRecord[] }>('/api/v1/responses'),
  approveResponse: (id: string, note?: string) =>
    apiRequest<{ response: ResponseActionRecord }>(
      `/api/v1/responses/${id}/approve`,
      { method: 'POST', body: JSON.stringify({ note }) },
      true
    ),
  rejectResponse: (id: string, note?: string) =>
    apiRequest<{ response: ResponseActionRecord }>(
      `/api/v1/responses/${id}/reject`,
      { method: 'POST', body: JSON.stringify({ note }) },
      true
    ),
  getSettings: () => apiRequest<SettingsResponse>('/api/v1/settings'),
  updateSettings: (patch: Partial<DetectionSettings>) =>
    apiRequest<{ settings: DetectionSettings }>(
      '/api/v1/settings',
      { method: 'PUT', body: JSON.stringify(patch) },
      true
    ),
  getScenarios: () =>
    apiRequest<{ scenarios: SimulationScenarioSummary[]; state: SimulationState }>(
      '/api/v1/simulation/scenarios'
    ),
  runSimulation: (scenarioId: string, mode: 'full' | 'step' = 'full') =>
    apiRequest<{ simulation: SimulationState; step?: { title: string; stageLabel: string } }>(
      '/api/v1/simulation/start',
      { method: 'POST', body: JSON.stringify({ scenarioId, mode }) },
      true
    ),
  resetSimulation: () =>
    apiRequest<{ status: string }>(
      '/api/v1/simulation/reset',
      { method: 'POST' },
      true
    ),
};
