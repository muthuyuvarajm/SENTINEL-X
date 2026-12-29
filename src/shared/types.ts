export type SeverityLevel = 'low' | 'moderate' | 'high' | 'critical';

export type IdentityType = 'iam_role' | 'lambda_role' | 'service_user' | 'ci_runner' | 'ecs_task';

export type FindingCategory =
  | 'behavioral_anomaly'
  | 'permission_drift'
  | 'honey_interaction'
  | 'attack_path';

export type IncidentStatus = 'open' | 'investigating' | 'contained' | 'resolved';

export type ResponseActionType =
  | 'restrict_identity'
  | 'review_permissions'
  | 'revoke_session'
  | 'investigate_resource';

export type ResponseStatus = 'pending' | 'approved' | 'rejected';

export type GraphEntityType =
  | 'identity'
  | 'api_operation'
  | 'resource'
  | 'permission_change'
  | 'event'
  | 'finding'
  | 'incident'
  | 'honey_identity';

export type GraphRelationshipType =
  | 'assumed'
  | 'accessed'
  | 'modified'
  | 'created'
  | 'escalated'
  | 'triggered'
  | 'associated_with';

export type EdgeConfidence = 'observed' | 'inferred';

export type EventOrigin = 'synthetic_baseline' | 'synthetic_simulation' | 'synthetic_ingest' | 'synthetic_benchmark';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'analyst' | 'viewer';
  createdAt: string;
}

export interface BaselineVersion {
  version: number;
  createdAt: string;
  sampleCount: number;
  meanDailyEvents: number;
  stdDailyEvents: number;
  meanBurstEvents: number;
  stdBurstEvents: number;
  allowedActions: string[];
  allowedResources: string[];
  allowedRegions: string[];
  allowedSourceIps: string[];
  activeHoursUtc: number[]; // 0-23 typical hours
  hourlyDistribution: number[]; // length 24 counts
  baselinePermissions: string[];
  note: string;
}

export interface IdentityRecord {
  id: string;
  name: string;
  arn: string;
  type: IdentityType;
  environment: 'production-sim' | 'staging-sim' | 'analytics-sim';
  accountId: string;
  ownerTeam: string;
  criticality: 'low' | 'medium' | 'high' | 'critical';
  currentPermissions: string[];
  currentBaselineVersion: number;
  baseline: BaselineVersion;
  baselineHistory: BaselineVersion[];
  riskScore: number;
  severity: SeverityLevel;
  lastActivityAt: string;
  eventCount: number;
  openFindingCount: number;
  status: 'healthy' | 'monitoring' | 'elevated' | 'restricted_sim';
  isSimulated: true;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityEvent {
  eventId: string; // UUID idempotency key
  eventTime: string; // ISO 8601 UTC
  identityId: string;
  identityArn: string;
  identityName: string;
  eventSource: string; // e.g., s3.amazonaws.com, iam.amazonaws.com, sts.amazonaws.com
  eventName: string; // e.g., GetObject, PutRolePolicy, AssumeRole
  awsRegion: string;
  sourceIp: string;
  userAgent: string;
  resources: string[]; // ARNs or resource identifiers
  permissionsDelta?: {
    added?: string[];
    removed?: string[];
    targetRole?: string;
    policyName?: string;
    previousState?: string[];
    currentState?: string[];
  };
  outcome: 'success' | 'denied';
  sensitiveResource?: boolean;
  evidenceRef: string; // simulated S3 key s3://sentinel-x-evidence-sim/...
  origin: EventOrigin;
  scenarioId?: string;
  expectedMalicious?: boolean; // used strictly for benchmark evaluation
  notes?: string;
}

export interface EvidenceObject {
  key: string;
  eventId: string;
  bucket: string;
  sha256: string;
  byteSize: number;
  storedAt: string;
  payload: Record<string, unknown>;
}

export interface FindingRecord {
  id: string;
  category: FindingCategory;
  identityId: string;
  identityName: string;
  eventId: string;
  incidentId?: string;
  title: string;
  description: string;
  severity: SeverityLevel;
  riskScore: number;
  zScore?: number;
  previousState?: string;
  currentState?: string;
  changeDescription?: string;
  evidenceRef: string;
  recommendedSteps: string[];
  confidence: 'high' | 'medium' | 'low';
  dataQualityNote?: string;
  createdAt: string;
  isSimulated: true;
}

export interface RiskFactorBreakdown {
  key: 'B' | 'P' | 'A' | 'D' | 'C';
  label: string;
  weight: number;
  rawScore: number; // 0-100
  weightedScore: number;
  rationale: string;
}

export interface RiskAssessment {
  score: number; // 0-100 integer
  severity: SeverityLevel;
  formula: string;
  decoyOverrideTriggered: boolean;
  factors: RiskFactorBreakdown[];
  evidenceRefs: string[];
  explanation: string;
  confidence: 'high' | 'medium' | 'low';
  limitations: string[];
  recommendedNextAction: string;
}

export interface GraphNodeData extends Record<string, unknown> {
  label: string;
  entityType: GraphEntityType;
  subtitle: string;
  severity?: SeverityLevel;
  riskScore?: number;
  timestamp?: string;
  evidenceRef?: string;
  eventId?: string;
  identityId?: string;
  details: Record<string, string | number | boolean>;
  suspicious: boolean;
}

export interface GraphNode {
  id: string;
  type: 'sentinelNode';
  position: { x: number; y: number };
  data: GraphNodeData;
}

export interface GraphEdgeRecord {
  id: string;
  incidentId: string;
  source: string;
  target: string;
  relationship: GraphRelationshipType;
  confidence: EdgeConfidence;
  suspicious: boolean;
  label: string;
  eventId?: string;
  evidenceRef?: string;
  timestamp: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  summary: string;
  status: IncidentStatus;
  primaryIdentityId: string;
  primaryIdentityName: string;
  involvedIdentityIds: string[];
  involvedResources: string[];
  eventIds: string[];
  findingIds: string[];
  riskScore: number;
  severity: SeverityLevel;
  riskAssessment: RiskAssessment;
  rootCauseHypothesis: string;
  attackStages: string[];
  evidenceRefs: string[];
  explanationSource: 'deterministic_engine' | 'bedrock_optional';
  createdAt: string;
  updatedAt: string;
  isSimulated: true;
}

export interface HoneyIdentityRecord {
  id: string;
  name: string;
  syntheticArn: string;
  decoyType: 'iam_role_canary' | 'service_account_canary' | 'secret_alias_canary';
  placement: string;
  description: string;
  status: 'active' | 'triggered' | 'paused';
  realPermissionsGranted: false; // strictly enforced
  interactionCount: number;
  lastInteractionAt?: string;
  createdAt: string;
  createdBy: string;
}

export interface HoneyInteractionEvent {
  id: string;
  honeyIdentityId: string;
  honeyIdentityName: string;
  eventId: string;
  actorIdentityId: string;
  actorIdentityName: string;
  action: string;
  sourceIp: string;
  awsRegion: string;
  incidentId?: string;
  findingId?: string;
  severity: SeverityLevel;
  evidenceRef: string;
  timestamp: string;
}

export interface ResponseActionRecord {
  id: string;
  incidentId: string;
  incidentTitle: string;
  identityId: string;
  identityName: string;
  actionType: ResponseActionType;
  title: string;
  rationale: string;
  riskScore: number;
  severity: SeverityLevel;
  status: ResponseStatus;
  executionMode: 'simulated_only';
  approvedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  simulatedOutcome?: string;
  createdAt: string;
}

export interface DetectionSettings {
  zScoreThreshold: number;
  correlationWindowMinutes: number;
  offHoursRiskBonus: number;
  highSeverityThreshold: number;
  criticalSeverityThreshold: number;
  decoyAutoEscalateMinScore: number;
  autoRecommendContainment: boolean;
  dataSourceMode: 'local_synthetic' | 'eventbridge_ready';
  bedrockEnabled: boolean;
  retentionDays: number;
}

export interface EvaluationMetrics {
  measuredAt: string;
  datasetSize: number;
  maliciousSamples: number;
  benignSamples: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  precision: number;
  recall: number;
  f1Score: number;
  falsePositiveRate: number;
  avgDetectionLatencyMs: number;
  correlationAccuracy: number;
  note: string;
}

export interface SimulationScenarioStep {
  stepNumber: number;
  title: string;
  description: string;
  stageLabel: string;
  event: Omit<SecurityEvent, 'eventId' | 'eventTime' | 'evidenceRef'>;
}

export interface SimulationScenario {
  id: string;
  name: string;
  description: string;
  targetIdentityName: string;
  expectedStages: string[];
  steps: SimulationScenarioStep[];
}

export interface SimulationState {
  activeScenarioId: string | null;
  status: 'idle' | 'running' | 'completed';
  currentStepIndex: number;
  totalSteps: number;
  lastRunAt: string | null;
  lastScenarioName: string | null;
  completedStepTitles: string[];
}

export interface DashboardMetrics {
  totalIdentities: number;
  highRiskIdentities: number;
  activeIncidents: number;
  openFindings: number;
  criticalFindings: number;
  totalEvents: number;
  honeyInteractions: number;
  pendingResponses: number;
  riskDistribution: Array<{ band: string; count: number; color: string }>;
  findingsByCategory: Array<{ category: string; count: number }>;
  eventTimeline: Array<{ label: string; normal: number; suspicious: number }>;
  recentEvents: SecurityEvent[];
}
