import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Globe, Search, X } from 'lucide-react';
import {
  REGION_LABELS,
  getGlobalCountriesGrouped,
  getGlobalCountry,
  getLocalizedCountryName,
  type GlobalCountry,
} from '../utils/globalCountries';
import { getLocale } from '../utils/i18n';
import type { Language } from '../types';

interface GlobalCountrySelectProps {
  value: string;
  onChange: (countryCode: string) => void;
  lang: Language;
  className?: string;
}

export const GlobalCountrySelect: React.FC<GlobalCountrySelectProps> = ({
  value,
  onChange,
  lang,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const locale = getLocale(lang);
  const selected = useMemo(() => getGlobalCountry(value), [value]);
  const grouped = useMemo(() => getGlobalCountriesGrouped(), []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onDocClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onDocClick);
    };
  }, [open]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return grouped;
    return grouped
      .map((g) => ({
        region: g.region,
        countries: g.countries.filter(
          (c) =>
            c.code.toLowerCase().includes(q) ||
            c.nameEn.toLowerCase().includes(q) ||
            c.nameAr.includes(search.trim()) ||
            getLocalizedCountryName(c, lang).toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.countries.length > 0);
  }, [grouped, search, lang]);

  const handlePick = (country: GlobalCountry) => {
    onChange(country.code);
    setOpen(false);
    setSearch('');
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        data-testid="global-country-select-btn"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 hover:border-slate-300 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-base leading-none shrink-0">{selected.flag}</span>
          <span className="font-semibold text-slate-900 truncate">
            {getLocalizedCountryName(selected, lang)}
          </span>
          <span className="text-[11px] font-mono text-slate-500 shrink-0">{selected.code}</span>
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          data-testid="global-country-dropdown"
          className="absolute z-40 mt-1.5 w-full min-w-[260px] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
        >
          {/* Search box */}
          <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              data-testid="global-country-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={locale.search.searchCountryPlaceholder}
              className="w-full text-xs bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Grouped countries list */}
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {filteredGroups.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 flex flex-col items-center gap-1.5">
                <Globe className="w-5 h-5 text-slate-300" />
                <span>{locale.search.noCountryMatch}</span>
              </div>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.region}>
                  <div className="sticky top-0 bg-slate-100/95 backdrop-blur px-3 py-1.5 text-[11px] font-extrabold text-slate-600">
                    {REGION_LABELS[group.region][lang] || REGION_LABELS[group.region].en}
                  </div>
                  <div className="py-1">
                    {group.countries.map((c) => {
                      const active = c.code === selected.code;
                      return (
                        <button
                          key={c.code}
                          type="button"
                          data-testid={`country-option-${c.code}`}
                          onClick={() => handlePick(c)}
                          className={`w-full px-3 py-2 text-start text-xs flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-emerald-50 text-emerald-900 font-bold'
                              : 'text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="text-base leading-none shrink-0">{c.flag}</span>
                            <span className="truncate">{getLocalizedCountryName(c, lang)}</span>
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 shrink-0">
                            {c.code}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
