import { createHash } from 'node:crypto';
import type {
  DetectionSettings,
  EvidenceObject,
  HoneyIdentityRecord,
  IdentityRecord,
  SecurityEvent,
  UserRecord,
} from '../src/shared/types.ts';
import { buildBaselineFromEvents } from '../src/shared/engines/identityDna.ts';

export const ACCOUNT_ID = '111122223333';
export const EVIDENCE_BUCKET = 'sentinel-x-evidence-sim';

export const DEFAULT_SETTINGS: DetectionSettings = {
  zScoreThreshold: 2.0,
  correlationWindowMinutes: 60,
  offHoursRiskBonus: 18,
  highSeverityThreshold: 50,
  criticalSeverityThreshold: 75,
  decoyAutoEscalateMinScore: 72,
  autoRecommendContainment: true,
  dataSourceMode: 'local_synthetic',
  bedrockEnabled: false,
  retentionDays: 30,
};

export function createEvidenceObject(event: SecurityEvent): EvidenceObject {
  const payload: Record<string, unknown> = {
    sourceSystem: 'sentinel-x-synthetic-cloudtrail',
    simulated: true,
    ...event,
  };
  const serialized = JSON.stringify(payload);
  const sha256 = createHash('sha256').update(serialized).digest('hex');
  return {
    key: event.evidenceRef,
    eventId: event.eventId,
    bucket: EVIDENCE_BUCKET,
    sha256,
    byteSize: Buffer.byteLength(serialized, 'utf8'),
    storedAt: event.eventTime,
    payload,
  };
}

interface IdentityBlueprint {
  id: string;
  name: string;
  type: IdentityRecord['type'];
  environment: IdentityRecord['environment'];
  ownerTeam: string;
  criticality: IdentityRecord['criticality'];
  permissions: string[];
  region: string;
  sourceIp: string;
  eventSource: string;
  eventName: string;
  resource: string;
  hoursUtc: number[];
  userAgent: string;
}

const BLUEPRINTS: IdentityBlueprint[] = [
  {
    id: 'id-payment-service',
    name: 'payment-service-role',
    type: 'iam_role',
    environment: 'production-sim',
    ownerTeam: 'Payments Platform',
    criticality: 'critical',
    permissions: ['s3:GetObject', 's3:ListBucket', 'dynamodb:Query'],
    region: 'ap-south-1',
    sourceIp: '10.12.4.18',
    eventSource: 's3.amazonaws.com',
    eventName: 'GetObject',
    resource: 'arn:aws:s3:::payments-settlement-ledger/*',
    hoursUtc: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
    userAgent: 'aws-sdk-js/3.620 payment-svc',
  },
  {
    id: 'id-ledger-batch',
    name: 'ledger-batch-worker',
    type: 'ecs_task',
    environment: 'production-sim',
    ownerTeam: 'Core Finance',
    criticality: 'high',
    permissions: ['dynamodb:Query', 'dynamodb:PutItem', 's3:PutObject'],
    region: 'ap-south-1',
    sourceIp: '10.12.8.42',
    eventSource: 'dynamodb.amazonaws.com',
    eventName: 'Query',
    resource: 'arn:aws:dynamodb:ap-south-1:111122223333:table/ledger-entries',
    hoursUtc: [6, 7, 12, 18, 19],
    userAgent: 'aws-sdk-java/2.25 ledger-worker',
  },
  {
    id: 'id-checkout-lambda',
    name: 'checkout-api-lambda',
    type: 'lambda_role',
    environment: 'production-sim',
    ownerTeam: 'Commerce Edge',
    criticality: 'high',
    permissions: ['dynamodb:GetItem', 'sqs:SendMessage'],
    region: 'ap-south-1',
    sourceIp: '10.12.5.91',
    eventSource: 'sqs.amazonaws.com',
    eventName: 'SendMessage',
    resource: 'arn:aws:sqs:ap-south-1:111122223333:order-fulfillment',
    hoursUtc: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    userAgent: 'aws-lambda-runtime/nodejs20',
  },
  {
    id: 'id-analytics-etl',
    name: 'analytics-etl-role',
    type: 'iam_role',
    environment: 'analytics-sim',
    ownerTeam: 'Data Engineering',
    criticality: 'medium',
    permissions: ['s3:GetObject', 's3:PutObject', 'glue:GetTable'],
    region: 'ap-south-1',
    sourceIp: '10.24.2.15',
    eventSource: 's3.amazonaws.com',
    eventName: 'GetObject',
    resource: 'arn:aws:s3:::analytics-warehouse-curated/*',
    hoursUtc: [1, 2, 3, 13, 14],
    userAgent: 'boto3/1.34 glue-etl',
  },
  {
    id: 'id-backup-sync',
    name: 'backup-sync-agent',
    type: 'service_user',
    environment: 'production-sim',
    ownerTeam: 'Platform SRE',
    criticality: 'high',
    permissions: ['s3:PutObject', 's3:ListBucket'],
    region: 'ap-south-1',
    sourceIp: '10.12.2.7',
    eventSource: 's3.amazonaws.com',
    eventName: 'PutObject',
    resource: 'arn:aws:s3:::dr-backups-encrypted/*',
    hoursUtc: [0, 4, 8, 12, 16, 20],
    userAgent: 'aws-cli/2.17 backup-cron',
  },
  {
    id: 'id-ci-deploy',
    name: 'ci-deploy-runner',
    type: 'ci_runner',
    environment: 'staging-sim',
    ownerTeam: 'Release Engineering',
    criticality: 'high',
    permissions: ['ecr:GetAuthorizationToken', 'lambda:UpdateFunctionCode'],
    region: 'ap-south-1',
    sourceIp: '10.30.1.55',
    eventSource: 'lambda.amazonaws.com',
    eventName: 'UpdateFunctionCode',
    resource: 'arn:aws:lambda:ap-south-1:111122223333:function:staging-*',
    hoursUtc: [9, 10, 11, 14, 15, 16],
    userAgent: 'github-actions-oidc/1.0',
  },
  {
    id: 'id-inventory-read',
    name: 'inventory-read-role',
    type: 'lambda_role',
    environment: 'production-sim',
    ownerTeam: 'Supply Chain',
    criticality: 'medium',
    permissions: ['dynamodb:GetItem', 'dynamodb:Query'],
    region: 'ap-south-1',
    sourceIp: '10.12.6.30',
    eventSource: 'dynamodb.amazonaws.com',
    eventName: 'GetItem',
    resource: 'arn:aws:dynamodb:ap-south-1:111122223333:table/inventory-stock',
    hoursUtc: [8, 9, 10, 11, 12, 13, 14, 15, 16],
    userAgent: 'aws-sdk-js/3.620 inv-reader',
  },
  {
    id: 'id-billing-export',
    name: 'billing-export-role',
    type: 'iam_role',
    environment: 'analytics-sim',
    ownerTeam: 'FinOps',
    criticality: 'medium',
    permissions: ['s3:PutObject', 'ce:GetCostAndUsage'],
    region: 'us-east-1',
    sourceIp: '10.24.9.11',
    eventSource: 's3.amazonaws.com',
    eventName: 'PutObject',
    resource: 'arn:aws:s3:::finops-monthly-reports/*',
    hoursUtc: [7, 8, 9],
    userAgent: 'boto3/1.34 finops-export',
  },
];

export function buildSeedData(): {
  users: UserRecord[];
  identities: IdentityRecord[];
  events: SecurityEvent[];
  evidenceObjects: EvidenceObject[];
  honeyIdentities: HoneyIdentityRecord[];
  benchmarkEvents: SecurityEvent[];
} {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const now = new Date(`${todayUtc}T12:00:00.000Z`);
  const yesterdayUtc = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const users: UserRecord[] = [
    {
      id: 'usr-analyst-01',
      email: 'soc-lead@sentinelx.local',
      name: 'Arjun Menon',
      role: 'admin',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'usr-analyst-02',
      email: 'tier2-analyst@sentinelx.local',
      name: 'Priya Nair',
      role: 'analyst',
      createdAt: '2026-12-05T00:00:00.000Z',
    },
  ];

  const events: SecurityEvent[] = [];
  const evidenceObjects: EvidenceObject[] = [];
  const identities: IdentityRecord[] = [];

  for (const bp of BLUEPRINTS) {
    const arn = `arn:aws:iam::${ACCOUNT_ID}:role/${bp.name}`;
    const idEvents: SecurityEvent[] = [];

    // 10 historical baseline events spread chronologically over the last 5 days
    for (let i = 0; i < 10; i++) {
      const dayOffset = 5 - Math.floor(i / 2);
      const hour = bp.hoursUtc[i % bp.hoursUtc.length];
      const dt = new Date(now.getTime() - dayOffset * 86_400_000);
      dt.setUTCHours(hour, (i * 11) % 55, 12, 0);
      const eventId = `seed-${bp.id}-${i + 1}`;
      const ev: SecurityEvent = {
        eventId,
        eventTime: dt.toISOString(),
        identityId: bp.id,
        identityArn: arn,
        identityName: bp.name,
        eventSource: bp.eventSource,
        eventName: bp.eventName,
        awsRegion: bp.region,
        sourceIp: bp.sourceIp,
        userAgent: bp.userAgent,
        resources: [bp.resource.replace('*', `record-${202600 + i}.json`)],
        outcome: 'success',
        evidenceRef: `s3://${EVIDENCE_BUCKET}/baseline/${bp.id}/${eventId}.json`,
        origin: 'synthetic_baseline',
      };
      idEvents.push(ev);
    }

    // Keep the most recent 3 events per identity in the active event log + full baseline learning
    events.push(...idEvents.slice(-3));
    for (const ev of idEvents.slice(-3)) {
      evidenceObjects.push(createEvidenceObject(ev));
    }

    const baselineV1 = buildBaselineFromEvents(
      idEvents,
      bp.permissions,
      1,
      `Initial Identity DNA fingerprint learned from ${idEvents.length} synthetic baseline events.`
    );

    identities.push({
      id: bp.id,
      name: bp.name,
      arn,
      type: bp.type,
      environment: bp.environment,
      accountId: ACCOUNT_ID,
      ownerTeam: bp.ownerTeam,
      criticality: bp.criticality,
      currentPermissions: [...bp.permissions],
      currentBaselineVersion: 1,
      baseline: baselineV1,
      baselineHistory: [baselineV1],
      riskScore: 10,
      severity: 'low',
      lastActivityAt: idEvents[idEvents.length - 1].eventTime,
      eventCount: idEvents.length,
      openFindingCount: 0,
      status: 'healthy',
      isSimulated: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: idEvents[idEvents.length - 1].eventTime,
    });
  }

  const honeyIdentities: HoneyIdentityRecord[] = [
    {
      id: 'hny-treasury-admin',
      name: 'honey-prod-treasury-admin',
      syntheticArn: `arn:aws:iam::${ACCOUNT_ID}:role/honey-prod-treasury-admin`,
      decoyType: 'iam_role_canary',
      placement: 'IAM Role Listing (Unattached, zero policies)',
      description:
        'Non-privileged synthetic IAM role alias mimicking a high-value treasury administrator role to detect unauthorized enumeration or assumption attempts.',
      status: 'active',
      realPermissionsGranted: false,
      interactionCount: 0,
      createdAt: '2026-12-10T09:00:00.000Z',
      createdBy: 'Arjun Menon',
    },
    {
      id: 'hny-kms-master',
      name: 'honey-kms-recovery-agent',
      syntheticArn: `arn:aws:iam::${ACCOUNT_ID}:user/honey-kms-recovery-agent`,
      decoyType: 'service_account_canary',
      placement: 'Secrets Manager Synthetic Alias (No valid AWS key)',
      description:
        'Synthetic canary service account identifier with zero IAM permissions. Any lookup or session attempt indicates anomalous reconnaissance.',
      status: 'active',
      realPermissionsGranted: false,
      interactionCount: 0,
      createdAt: '2026-12-12T11:30:00.000Z',
      createdBy: 'Arjun Menon',
    },
    {
      id: 'hny-backup-export',
      name: 'honey-archive-export-key',
      syntheticArn: `arn:aws:secretsmanager:ap-south-1:${ACCOUNT_ID}:secret:honey-archive-export-key`,
      decoyType: 'secret_alias_canary',
      placement: 'Non-production Secret Catalog Trap',
      description:
        'Decoy secret name containing synthetic placeholder text only. Real credentials are never stored.',
      status: 'active',
      realPermissionsGranted: false,
      interactionCount: 0,
      createdAt: '2026-12-15T14:20:00.000Z',
      createdBy: 'Priya Nair',
    },
  ];

  // Labeled synthetic benchmark dataset (10 benign + 8 malicious) for live honest evaluation
  const benchmarkEvents: SecurityEvent[] = [
    ...BLUEPRINTS.slice(0, 8).map((bp, idx) => ({
      eventId: `bm-benign-${idx + 1}`,
      eventTime: `${yesterdayUtc}T${String(bp.hoursUtc[0]).padStart(2, '0')}:15:00.000Z`,
      identityId: bp.id,
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/${bp.name}`,
      identityName: bp.name,
      eventSource: bp.eventSource,
      eventName: bp.eventName,
      awsRegion: bp.region,
      sourceIp: bp.sourceIp,
      userAgent: bp.userAgent,
      resources: [bp.resource.replace('*', `bench-${idx}.json`)],
      outcome: 'success' as const,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-benign-${idx + 1}.json`,
      origin: 'synthetic_benchmark' as const,
      expectedMalicious: false,
    })),
    {
      eventId: 'bm-benign-9',
      eventTime: `${yesterdayUtc}T11:22:00.000Z`,
      identityId: 'id-payment-service',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/payment-service-role`,
      identityName: 'payment-service-role',
      eventSource: 's3.amazonaws.com',
      eventName: 'GetObject',
      awsRegion: 'ap-south-1',
      sourceIp: '10.12.4.18',
      userAgent: 'aws-sdk-js/3.620 payment-svc',
      resources: ['arn:aws:s3:::payments-settlement-ledger/daily-batch.csv'],
      outcome: 'success',
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-benign-9.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: false,
    },
    {
      eventId: 'bm-benign-10',
      eventTime: `${yesterdayUtc}T15:05:00.000Z`,
      identityId: 'id-checkout-lambda',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/checkout-api-lambda`,
      identityName: 'checkout-api-lambda',
      eventSource: 'sqs.amazonaws.com',
      eventName: 'SendMessage',
      awsRegion: 'ap-south-1',
      sourceIp: '10.12.5.91',
      userAgent: 'aws-lambda-runtime/nodejs20',
      resources: ['arn:aws:sqs:ap-south-1:111122223333:order-fulfillment'],
      outcome: 'success',
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-benign-10.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: false,
    },
    {
      eventId: 'bm-mal-1',
      eventTime: `${yesterdayUtc}T03:18:00.000Z`,
      identityId: 'id-payment-service',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/payment-service-role`,
      identityName: 'payment-service-role',
      eventSource: 'sts.amazonaws.com',
      eventName: 'AssumeRole',
      awsRegion: 'us-east-1',
      sourceIp: '198.51.100.77',
      userAgent: 'aws-cli/2.15',
      resources: [`arn:aws:iam::${ACCOUNT_ID}:role/prod-admin-override`],
      permissionsDelta: { targetRole: `arn:aws:iam::${ACCOUNT_ID}:role/prod-admin-override` },
      outcome: 'success',
      sensitiveResource: true,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-1.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
    {
      eventId: 'bm-mal-2',
      eventTime: `${yesterdayUtc}T03:20:00.000Z`,
      identityId: 'id-payment-service',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/payment-service-role`,
      identityName: 'payment-service-role',
      eventSource: 'iam.amazonaws.com',
      eventName: 'PutRolePolicy',
      awsRegion: 'us-east-1',
      sourceIp: '198.51.100.77',
      userAgent: 'aws-cli/2.15',
      resources: [`arn:aws:iam::${ACCOUNT_ID}:role/payment-service-role`],
      permissionsDelta: {
        added: ['iam:*', 's3:*'],
        policyName: 'inline-shadow-override',
      },
      outcome: 'success',
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-2.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
    {
      eventId: 'bm-mal-3',
      eventTime: `${yesterdayUtc}T03:22:00.000Z`,
      identityId: 'id-payment-service',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/payment-service-role`,
      identityName: 'payment-service-role',
      eventSource: 'sts.amazonaws.com',
      eventName: 'AssumeRole',
      awsRegion: 'us-east-1',
      sourceIp: '198.51.100.77',
      userAgent: 'aws-cli/2.15',
      resources: [`arn:aws:iam::${ACCOUNT_ID}:role/honey-prod-treasury-admin`],
      outcome: 'denied',
      sensitiveResource: true,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-3.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
    {
      eventId: 'bm-mal-4',
      eventTime: `${yesterdayUtc}T02:45:00.000Z`,
      identityId: 'id-ci-deploy',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/ci-deploy-runner`,
      identityName: 'ci-deploy-runner',
      eventSource: 'iam.amazonaws.com',
      eventName: 'AttachRolePolicy',
      awsRegion: 'eu-central-1',
      sourceIp: '203.0.113.99',
      userAgent: 'python-requests/2.31',
      resources: [`arn:aws:iam::${ACCOUNT_ID}:role/ci-deploy-runner`],
      permissionsDelta: { added: ['*'], policyName: 'AdministratorAccess' },
      outcome: 'success',
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-4.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
    {
      eventId: 'bm-mal-5',
      eventTime: `${yesterdayUtc}T23:10:00.000Z`,
      identityId: 'id-analytics-etl',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/analytics-etl-role`,
      identityName: 'analytics-etl-role',
      eventSource: 'secretsmanager.amazonaws.com',
      eventName: 'GetSecretValue',
      awsRegion: 'eu-west-1',
      sourceIp: '185.220.101.12',
      userAgent: 'curl/8.4.0',
      resources: [`arn:aws:secretsmanager:ap-south-1:${ACCOUNT_ID}:secret:honey-archive-export-key`],
      outcome: 'denied',
      sensitiveResource: true,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-5.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
    {
      eventId: 'bm-mal-6',
      eventTime: `${yesterdayUtc}T04:12:00.000Z`,
      identityId: 'id-inventory-read',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/inventory-read-role`,
      identityName: 'inventory-read-role',
      eventSource: 's3.amazonaws.com',
      eventName: 'GetObject',
      awsRegion: 'us-west-2',
      sourceIp: '198.51.100.144',
      userAgent: 'aws-cli/2.15',
      resources: ['arn:aws:s3:::customer-pii-vault/export.parquet'],
      outcome: 'success',
      sensitiveResource: true,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-6.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
    {
      eventId: 'bm-mal-7',
      eventTime: `${yesterdayUtc}T22:08:00.000Z`,
      identityId: 'id-backup-sync',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/backup-sync-agent`,
      identityName: 'backup-sync-agent',
      eventSource: 'kms.amazonaws.com',
      eventName: 'Decrypt',
      awsRegion: 'us-east-1',
      sourceIp: '203.0.113.50',
      userAgent: 'python-requests/2.31',
      resources: [`arn:aws:kms:us-east-1:${ACCOUNT_ID}:key/finance-master`],
      outcome: 'success',
      sensitiveResource: true,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-7.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
    {
      eventId: 'bm-mal-8',
      eventTime: `${yesterdayUtc}T01:55:00.000Z`,
      identityId: 'id-billing-export',
      identityArn: `arn:aws:iam::${ACCOUNT_ID}:role/billing-export-role`,
      identityName: 'billing-export-role',
      eventSource: 'sts.amazonaws.com',
      eventName: 'AssumeRole',
      awsRegion: 'eu-central-1',
      sourceIp: '198.51.100.201',
      userAgent: 'aws-cli/2.15',
      resources: [`arn:aws:iam::${ACCOUNT_ID}:user/honey-kms-recovery-agent`],
      outcome: 'denied',
      sensitiveResource: true,
      evidenceRef: `s3://${EVIDENCE_BUCKET}/benchmark/bm-mal-8.json`,
      origin: 'synthetic_benchmark',
      expectedMalicious: true,
    },
  ];

  return {
    users,
    identities,
    events,
    evidenceObjects,
    honeyIdentities,
    benchmarkEvents,
  };
}
