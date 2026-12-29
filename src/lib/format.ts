import type { SeverityLevel } from '../shared/types';

export function formatUtcTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function formatShortTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(11, 19) + ' UTC';
}

export function severityColorClass(severity: SeverityLevel): string {
  switch (severity) {
    case 'critical':
      return 'text-[#DC2626] dark:text-[#F87171]';
    case 'high':
      return 'text-[#B45309] dark:text-[#FBBF24]';
    case 'moderate':
      return 'text-[#1D4ED8] dark:text-[#60A5FA]';
    case 'low':
      return 'text-[#15803D] dark:text-[#4ADE80]';
  }
}

export function severityHex(severity: SeverityLevel): string {
  switch (severity) {
    case 'critical':
      return '#EF4444';
    case 'high':
      return '#F59E0B';
    case 'moderate':
      return '#3B82F6';
    case 'low':
      return '#22C55E';
  }
}

export function severityLabel(severity: SeverityLevel): string {
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

export function categoryLabel(category: string): string {
  switch (category) {
    case 'behavioral_anomaly':
      return 'Behavioral Anomaly';
    case 'permission_drift':
      return 'Permission Drift';
    case 'honey_interaction':
      return 'Honey Interaction';
    case 'attack_path':
      return 'Attack Path';
    default:
      return category;
  }
}

export function decoyTypeLabel(type: string): string {
  switch (type) {
    case 'iam_role_canary':
      return 'IAM Role Canary';
    case 'service_account_canary':
      return 'Service Account Canary';
    case 'secret_alias_canary':
      return 'Secret Alias Canary';
    default:
      return type;
  }
}

export function identityTypeLabel(type: string): string {
  switch (type) {
    case 'iam_role':
      return 'IAM Role';
    case 'lambda_role':
      return 'Lambda Role';
    case 'service_user':
      return 'Service User';
    case 'ci_runner':
      return 'CI Runner';
    case 'ecs_task':
      return 'ECS Task';
    default:
      return type;
  }
}

export function responseActionLabel(type: string): string {
  switch (type) {
    case 'restrict_identity':
      return 'Restrict Identity';
    case 'review_permissions':
      return 'Review Permissions';
    case 'revoke_session':
      return 'Revoke Session';
    case 'investigate_resource':
      return 'Investigate Resource';
    default:
      return type;
  }
}
