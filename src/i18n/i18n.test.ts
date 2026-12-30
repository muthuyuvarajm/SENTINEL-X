import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createInstance } from 'i18next';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  getLanguageOption,
  resolveLanguageCode,
} from './languages.ts';

const EXPECTED_CODES = ['en', 'ta', 'hi', 'ml', 'te', 'kn', 'fr', 'es', 'de', 'ja'] as const;
const LOCALES_DIR = path.resolve(process.cwd(), 'src/i18n/locales');

type JsonRecord = Record<string, unknown>;

function flattenKeys(obj: JsonRecord, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [childKey, childVal] of flattenKeys(value as JsonRecord, fullKey)) {
        result.set(childKey, childVal);
      }
    } else if (typeof value === 'string') {
      result.set(fullKey, value);
    } else {
      assert.fail(`Expected string or nested object at key "${fullKey}", got ${typeof value}`);
    }
  }
  return result;
}

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g) ?? [];
  return [...new Set(matches.map((m) => m.replace(/\{\{|\}\}/g, '').trim()))].sort();
}

function loadLocale(code: string): JsonRecord {
  const filePath = path.join(LOCALES_DIR, code, 'translation.json');
  assert.ok(fs.existsSync(filePath), `Missing locale file: ${filePath}`);
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as JsonRecord;
}

test('supported languages list covers all 10 required languages with metadata', () => {
  assert.equal(DEFAULT_LANGUAGE, 'en');
  assert.equal(LANGUAGE_STORAGE_KEY, 'sentinelx-lang');
  assert.deepEqual(
    SUPPORTED_LANGUAGES.map((l) => l.code),
    [...EXPECTED_CODES]
  );

  for (const lang of SUPPORTED_LANGUAGES) {
    assert.ok(lang.name.trim().length > 0, `Missing English name for ${lang.code}`);
    assert.ok(lang.nativeName.trim().length > 0, `Missing native name for ${lang.code}`);
    assert.ok(lang.intlLocale.trim().length > 0, `Missing intlLocale for ${lang.code}`);
    assert.ok(lang.shortCode.trim().length > 0, `Missing shortCode for ${lang.code}`);
    assert.equal(getLanguageOption(lang.code).code, lang.code);
  }
});

test('resolveLanguageCode safely defaults to English and normalizes regional tags', () => {
  assert.equal(resolveLanguageCode(null), 'en');
  assert.equal(resolveLanguageCode(undefined), 'en');
  assert.equal(resolveLanguageCode(''), 'en');
  assert.equal(resolveLanguageCode('   '), 'en');
  assert.equal(resolveLanguageCode('xx'), 'en');
  assert.equal(resolveLanguageCode('klingon'), 'en');
  assert.equal(resolveLanguageCode('ta-IN'), 'ta');
  assert.equal(resolveLanguageCode('HI_in'), 'hi');
  assert.equal(resolveLanguageCode('fr-FR'), 'fr');
  assert.equal(resolveLanguageCode('ja-JP'), 'ja');
  assert.equal(getLanguageOption('unknown').code, 'en');
});

test('all 10 translation files have 100% key parity, non-empty strings, no placeholders, and valid interpolation tokens', () => {
  const enMap = flattenKeys(loadLocale('en'));
  assert.ok(enMap.size > 300, `Expected substantial translation catalog, got ${enMap.size} keys`);

  for (const [key, val] of enMap) {
    assert.ok(val.trim().length > 0, `Empty English value for "${key}"`);
    assert.doesNotMatch(
      val,
      /coming soon|translation pending|lorem ipsum/i,
      `Placeholder text in en "${key}": ${val}`
    );
    assert.doesNotMatch(val, /\b(?:TODO|TBD)\b/, `Placeholder marker in en "${key}": ${val}`);
  }

  for (const code of EXPECTED_CODES) {
    if (code === 'en') continue;
    const localeMap = flattenKeys(loadLocale(code));
    const missing = [...enMap.keys()].filter((k) => !localeMap.has(k));
    const extra = [...localeMap.keys()].filter((k) => !enMap.has(k));

    assert.deepEqual(missing, [], `[${code}] Missing keys: ${missing.slice(0, 10).join(', ')}`);
    assert.deepEqual(extra, [], `[${code}] Extra keys: ${extra.slice(0, 10).join(', ')}`);

    let distinctCount = 0;
    for (const [key, enVal] of enMap) {
      const localizedVal = localeMap.get(key) ?? '';
      assert.ok(localizedVal.trim().length > 0, `[${code}] Empty translation for "${key}"`);
      assert.doesNotMatch(
        localizedVal,
        /coming soon|translation pending|lorem ipsum/i,
        `[${code}] Placeholder text at "${key}": ${localizedVal}`
      );
      assert.doesNotMatch(
        localizedVal,
        /\b(?:TODO|TBD)\b/,
        `[${code}] Placeholder marker at "${key}": ${localizedVal}`
      );
      assert.deepEqual(
        extractPlaceholders(localizedVal),
        extractPlaceholders(enVal),
        `[${code}] Interpolation placeholder mismatch for "${key}": "${localizedVal}" vs "${enVal}"`
      );
      if (localizedVal !== enVal) distinctCount += 1;
    }

    const distinctRatio = distinctCount / enMap.size;
    assert.ok(
      distinctRatio > 0.8,
      `[${code}] Expected >80% distinct translations from English, got ${(distinctRatio * 100).toFixed(1)}%`
    );
  }
});

test('i18next switches languages dynamically and interpolates values accurately', async () => {
  const resources = Object.fromEntries(
    EXPECTED_CODES.map((code) => [code, { translation: loadLocale(code) }])
  );

  const instance = createInstance();
  await instance.init({
    resources,
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    interpolation: { escapeValue: false },
  });

  assert.equal(instance.language, 'en');
  assert.equal(instance.t('nav.pages.overview'), 'Security Overview');

  await instance.changeLanguage('ta');
  assert.equal(instance.language, 'ta');
  assert.notEqual(instance.t('nav.pages.overview'), 'Security Overview');
  assert.ok(instance.t('toasts.languageChanged', { language: 'தமிழ்' }).includes('தமிழ்'));

  await instance.changeLanguage('hi');
  assert.equal(instance.language, 'hi');
  assert.notEqual(instance.t('nav.pages.investigation'), 'Incident Investigation');

  await instance.changeLanguage('ja');
  assert.equal(instance.language, 'ja');
  assert.notEqual(instance.t('nav.pages.graph'), 'Attack Graph Explorer');

  const fallback = resolveLanguageCode('invalid-locale');
  await instance.changeLanguage(fallback);
  assert.equal(instance.language, 'en');
  assert.equal(instance.t('nav.pages.overview'), 'Security Overview');
});
