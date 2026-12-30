import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  resolveLanguageCode,
  type SupportedLanguageCode,
} from './languages.ts';

import en from './locales/en/translation.json';
import ta from './locales/ta/translation.json';
import hi from './locales/hi/translation.json';
import ml from './locales/ml/translation.json';
import te from './locales/te/translation.json';
import kn from './locales/kn/translation.json';
import fr from './locales/fr/translation.json';
import es from './locales/es/translation.json';
import de from './locales/de/translation.json';
import ja from './locales/ja/translation.json';

export const resources = {
  en: { translation: en },
  ta: { translation: ta },
  hi: { translation: hi },
  ml: { translation: ml },
  te: { translation: te },
  kn: { translation: kn },
  fr: { translation: fr },
  es: { translation: es },
  de: { translation: de },
  ja: { translation: ja },
} as const;

export function getStoredLanguage(): SupportedLanguageCode {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    return resolveLanguageCode(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function persistLanguage(code: SupportedLanguageCode): void {
  if (typeof window === 'undefined') return;
  try {
    // Store only the UI language preference — never auth tokens or secrets.
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    // Ignore restricted storage environments.
  }
}

export function syncDocumentLanguage(code: SupportedLanguageCode): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = code;
  }
}

const initialLanguage = getStoredLanguage();

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: initialLanguage,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: Object.keys(resources),
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
  });
}

syncDocumentLanguage(initialLanguage);

i18n.on('languageChanged', (lng) => {
  const safe = resolveLanguageCode(lng);
  syncDocumentLanguage(safe);
});

export async function changeAppLanguage(code: string): Promise<SupportedLanguageCode> {
  const safe = resolveLanguageCode(code);
  persistLanguage(safe);
  syncDocumentLanguage(safe);
  await i18n.changeLanguage(safe);
  return safe;
}

export { i18n };
export default i18n;
