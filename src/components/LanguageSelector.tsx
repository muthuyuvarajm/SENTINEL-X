import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { changeAppLanguage } from '../i18n';
import { getLanguageOption, SUPPORTED_LANGUAGES, type LanguageOption } from '../i18n/languages';

interface LanguageSelectorProps {
  /** Compact mode fits mobile drawer width or tighter headers cleanly */
  fullWidth?: boolean;
  /** Optional callback after language switch completes */
  onLanguageChanged?: (lang: LanguageOption) => void;
}

export function LanguageSelector({
  fullWidth = false,
  onLanguageChanged,
}: LanguageSelectorProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const currentLang = getLanguageOption(i18n.resolvedLanguage ?? i18n.language);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const currentIdx = SUPPORTED_LANGUAGES.findIndex((l) => l.code === currentLang.code);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
    const id = window.setTimeout(() => searchRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open, currentLang.code]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleSelect = async (lang: LanguageOption) => {
    setOpen(false);
    await changeAppLanguage(lang.code);
    onLanguageChanged?.(lang);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) =>
        filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
      );
    } else if (event.key === 'Enter' && filtered[activeIndex]) {
      event.preventDefault();
      void handleSelect(filtered[activeIndex]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End' && filtered.length > 0) {
      event.preventDefault();
      setActiveIndex(filtered.length - 1);
    }
  };

  useEffect(() => {
    if (!open || !listRef.current) return;
    const item = listRef.current.querySelector<HTMLElement>(`[data-lang-idx="${activeIndex}"]`);
    item?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  return (
    <div ref={rootRef} className={`relative ${fullWidth ? 'w-full' : 'shrink-0'}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t('language.selectAria')}: ${currentLang.name} (${currentLang.nativeName})`}
        title={`${t('language.label')}: ${currentLang.name}`}
        className={`inline-flex items-center justify-between gap-1.5 px-2.5 sm:px-3 py-2 sx-btn-secondary text-xs whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sx-accent)] ${
          fullWidth ? 'w-full min-h-[44px]' : 'min-h-[38px]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Globe className="w-3.5 h-3.5 text-[var(--sx-accent)] shrink-0" aria-hidden="true" />
          <span className={fullWidth ? 'inline text-sm' : 'hidden md:inline truncate max-w-[96px]'}>
            {currentLang.nativeName}
          </span>
          {!fullWidth && (
            <span className="md:hidden font-mono text-[11px] font-medium">
              {currentLang.shortCode}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--sx-text-muted)] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className={`sx-palette z-50 rounded-xl border border-[var(--sx-border-strong)] bg-[var(--sx-surface)] shadow-2xl overflow-hidden ${
            fullWidth
              ? 'absolute left-0 right-0 bottom-full mb-2'
              : 'fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[264px]'
          }`}
        >
          {/* Search field */}
          <div className="p-2 border-b border-[var(--sx-border)]">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[var(--sx-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t('language.searchPlaceholder')}
                aria-label={t('language.searchPlaceholder')}
                className="sx-input w-full pl-8 pr-2.5 py-1.5 text-xs min-h-[34px]"
              />
            </div>
          </div>

          {/* Language list */}
          <ul
            ref={listRef}
            role="listbox"
            aria-label={t('language.menuAria')}
            className="max-h-72 overflow-y-auto p-1.5 space-y-0.5"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-xs text-[var(--sx-text-muted)]">
                {t('language.noResults')}
              </li>
            ) : (
              filtered.map((lang, idx) => {
                const isSelected = lang.code === currentLang.code;
                const isFocused = idx === activeIndex;
                return (
                  <li key={lang.code} role="presentation">
                    <button
                      type="button"
                      role="option"
                      data-lang-idx={idx}
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => void handleSelect(lang)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                        isSelected
                          ? 'bg-[var(--sx-accent-soft)] text-[var(--sx-accent)]'
                          : isFocused
                            ? 'bg-[var(--sx-elevated)] text-[var(--sx-text)]'
                            : 'text-[var(--sx-text-secondary)] hover:bg-[var(--sx-hover)] hover:text-[var(--sx-text)]'
                      }`}
                    >
                      <span className="min-w-0 flex flex-col">
                        <span className="text-xs font-semibold leading-snug truncate">
                          {lang.nativeName}
                        </span>
                        <span
                          className={`text-[11px] leading-snug truncate ${
                            isSelected ? 'text-[var(--sx-accent)]/85' : 'text-[var(--sx-text-muted)]'
                          }`}
                        >
                          {lang.name}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[10px] uppercase opacity-70">
                          {lang.code}
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>

          <div className="px-3 py-2 border-t border-[var(--sx-border)] text-[10px] text-[var(--sx-text-muted)]">
            {t('language.hint')}
          </div>
        </div>
      )}
    </div>
  );
}
