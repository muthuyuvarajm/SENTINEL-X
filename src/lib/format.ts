import type { TFunction } from 'i18next';
import type { SeverityLevel } from '../shared/types';
import { getLanguageOption } from '../i18n/languages';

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

export function formatLocaleNumber(value: number, language?: string): string {
  const { intlLocale } = getLanguageOption(language);
  try {
    return new Intl.NumberFormat(intlLocale).format(value);
  } catch {
    return String(value);
  }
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

export function severityLabel(severity: SeverityLevel, t?: TFunction): string {
  if (t) return t(`severity.${severity}`, { defaultValue: severity.charAt(0).toUpperCase() + severity.slice(1) });
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

export function categoryLabel(category: string, t?: TFunction): string {
  const defaults: Record<string, string> = {
    behavioral_anomaly: 'Behavioral Anomaly',
    permission_drift: 'Permission Drift',
    honey_interaction: 'Honey Interaction',
    attack_path: 'Attack Path',
    'Behavioral Anomaly': 'Behavioral Anomaly',
    'Permission Drift': 'Permission Drift',
    'Honey Interaction': 'Honey Interaction',
    'Attack Path': 'Attack Path',
  };
  const keyMap: Record<string, string> = {
    'Behavioral Anomaly': 'behavioral_anomaly',
    'Permission Drift': 'permission_drift',
    'Honey Interaction': 'honey_interaction',
    'Attack Path': 'attack_path',
  };
  const lookupKey = keyMap[category] ?? category;
  if (t && defaults[category]) {
    return t(`category.${lookupKey}`, { defaultValue: defaults[category] });
  }
  return defaults[category] ?? category;
}

export function decoyTypeLabel(type: string, t?: TFunction): string {
  const defaults: Record<string, string> = {
    iam_role_canary: 'IAM Role Canary',
    service_account_canary: 'Service Account Canary',
    secret_alias_canary: 'Secret Alias Canary',
  };
  if (t && defaults[type]) {
    return t(`decoyType.${type}`, { defaultValue: defaults[type] });
  }
  return defaults[type] ?? type;
}

export function identityTypeLabel(type: string, t?: TFunction): string {
  const defaults: Record<string, string> = {
    iam_role: 'IAM Role',
    lambda_role: 'Lambda Role',
    service_user: 'Service User',
    ci_runner: 'CI Runner',
    ecs_task: 'ECS Task',
  };
  if (t && defaults[type]) {
    return t(`identityType.${type}`, { defaultValue: defaults[type] });
  }
  return defaults[type] ?? type;
}

export function responseActionLabel(type: string, t?: TFunction): string {
  const defaults: Record<string, string> = {
    restrict_identity: 'Restrict Identity',
    review_permissions: 'Review Permissions',
    revoke_session: 'Revoke Session',
    investigate_resource: 'Investigate Resource',
  };
  if (t && defaults[type]) {
    return t(`responseAction.${type}`, { defaultValue: defaults[type] });
  }
  return defaults[type] ?? type;
}

export function statusLabel(status: string, t?: TFunction): string {
  if (!t) return status;
  return t(`status.${status}`, { defaultValue: status });
}
