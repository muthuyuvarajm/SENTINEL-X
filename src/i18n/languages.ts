export type SupportedLanguageCode =
  | 'en'
  | 'ta'
  | 'hi'
  | 'ml'
  | 'te'
  | 'kn'
  | 'fr'
  | 'es'
  | 'de'
  | 'ja';

export interface LanguageOption {
  code: SupportedLanguageCode;
  /** English name for searchability and accessibility */
  name: string;
  /** Native-script display name */
  nativeName: string;
  /** BCP 47 tag for Intl formatting and html[lang] */
  intlLocale: string;
  /** Short code displayed on compact triggers */
  shortCode: string;
}

export const LANGUAGE_STORAGE_KEY = 'sentinelx-lang';
export const DEFAULT_LANGUAGE: SupportedLanguageCode = 'en';

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', intlLocale: 'en-US', shortCode: 'EN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', intlLocale: 'ta-IN', shortCode: 'TA' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', intlLocale: 'hi-IN', shortCode: 'HI' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', intlLocale: 'ml-IN', shortCode: 'ML' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', intlLocale: 'te-IN', shortCode: 'TE' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', intlLocale: 'kn-IN', shortCode: 'KN' },
  { code: 'fr', name: 'French', nativeName: 'Français', intlLocale: 'fr-FR', shortCode: 'FR' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', intlLocale: 'es-ES', shortCode: 'ES' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', intlLocale: 'de-DE', shortCode: 'DE' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', intlLocale: 'ja-JP', shortCode: 'JA' },
] as const;

const SUPPORTED_CODE_SET = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

/**
 * Safely maps any stored or user-supplied language code to a supported locale.
 * Unsupported, empty, or malformed values fall back to English ('en').
 */
export function resolveLanguageCode(raw?: string | null): SupportedLanguageCode {
  if (!raw || typeof raw !== 'string') return DEFAULT_LANGUAGE;
  const normalized = raw.trim().toLowerCase().replace(/_/g, '-');
  if (SUPPORTED_CODE_SET.has(normalized)) {
    return normalized as SupportedLanguageCode;
  }
  const base = normalized.split('-')[0];
  if (SUPPORTED_CODE_SET.has(base)) {
    return base as SupportedLanguageCode;
  }
  return DEFAULT_LANGUAGE;
}

export function getLanguageOption(code?: string | null): LanguageOption {
  const resolved = resolveLanguageCode(code);
  return SUPPORTED_LANGUAGES.find((l) => l.code === resolved) ?? SUPPORTED_LANGUAGES[0];
}
