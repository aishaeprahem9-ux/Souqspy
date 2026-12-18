import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Globe, Search } from 'lucide-react';
import { LANGUAGE_OPTIONS, getLanguageMeta } from '../utils/i18n';
import { t } from '../utils/translations';
import type { Language } from '../types';

interface LanguageSwitcherProps {
  lang: Language;
  onChange: (next: Language) => void;
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  lang,
  onChange,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement | null>(null);
  const current = useMemo(() => getLanguageMeta(lang), [lang]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return LANGUAGE_OPTIONS;
    return LANGUAGE_OPTIONS.filter(
      (opt) =>
        opt.code.toLowerCase().includes(q) ||
        opt.nativeName.toLowerCase().includes(q) ||
        opt.englishName.toLowerCase().includes(q) ||
        opt.label.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <div ref={ref} dir="ltr" className="relative" data-testid="language-switcher">
      <button
        type="button"
        data-testid="language-switcher-trigger"
        aria-label={t(lang, 'lang.selectLanguage')}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <span className="text-sm leading-none">{current.flag}</span>
        <span>{current.label}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          data-testid="language-switcher-menu"
          className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'lang.switcherPlaceholder', { count: LANGUAGE_OPTIONS.length })}
              className="w-full text-xs bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
              autoFocus
            />
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-50">
            {filtered.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-500 flex items-center justify-center gap-1">
                <Globe className="w-3.5 h-3.5" /> {t(lang, 'lang.noMatch')}
              </div>
            ) : (
              filtered.map((opt) => {
                const active = opt.code === lang;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    data-testid={`lang-btn-${opt.code}`}
                    onClick={() => {
                      onChange(opt.code);
                      setOpen(false);
                      setSearch('');
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      active
                        ? 'bg-emerald-50 text-emerald-900 font-bold'
                        : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-base leading-none shrink-0">{opt.flag}</span>
                      <span className="truncate">{opt.nativeName}</span>
                    </span>
                    <span className="text-[10px] font-mono uppercase text-slate-500 shrink-0">
                      {opt.code}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
