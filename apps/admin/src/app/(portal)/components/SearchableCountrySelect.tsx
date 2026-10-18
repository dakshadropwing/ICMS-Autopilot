'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, Check, X, Globe, Plus } from 'lucide-react';
import {
  CANONICAL_COUNTRIES,
  CountryItem,
  resolveCanonicalCountry,
  getCountryFlag,
  getCountryIsoCode,
} from '@/lib/countries';

export interface SearchableCountrySelectProps {
  value: string;
  onChange: (countryName: string, countryItem?: CountryItem | null) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  label?: string;
  error?: string;
  allowCustom?: boolean;
  showPopularShortcuts?: boolean;
  autoFocus?: boolean;
}

export default function SearchableCountrySelect({
  value,
  onChange,
  placeholder = 'Search & select country...',
  className = '',
  disabled = false,
  required = false,
  id,
  label,
  error,
  allowCustom = true,
  showPopularShortcuts = false,
  autoFocus = false,
}: SearchableCountrySelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const canonical = useMemo(() => resolveCanonicalCountry(value), [value]);

  // Filter countries
  const filteredCountries = useMemo(() => {
    if (!search.trim()) return CANONICAL_COUNTRIES;
    const q = search.trim().toLowerCase();
    return CANONICAL_COUNTRIES.filter(
      c =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.aliases.some(a => a.toLowerCase().includes(q))
    );
  }, [search]);

  // Outside click listener
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Auto focus search input when opened
  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setHighlightIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // Scroll active item into view
  useEffect(() => {
    if (isOpen && listRef.current) {
      const activeEl = listRef.current.children[highlightIndex] as HTMLElement;
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [highlightIndex, isOpen]);

  const selectCountry = (country: CountryItem) => {
    onChange(country.name, country);
    setIsOpen(false);
    setSearch('');
  };

  const selectCustom = (customName: string) => {
    const matched = resolveCanonicalCountry(customName);
    if (matched) {
      onChange(matched.name, matched);
    } else {
      onChange(customName.trim(), null);
    }
    setIsOpen(false);
    setSearch('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex(prev => (prev + 1) % Math.max(1, filteredCountries.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex(prev => (prev - 1 + filteredCountries.length) % Math.max(1, filteredCountries.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCountries.length > 0 && highlightIndex >= 0 && highlightIndex < filteredCountries.length) {
        selectCountry(filteredCountries[highlightIndex]);
      } else if (allowCustom && search.trim()) {
        selectCustom(search.trim());
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && (
        <label htmlFor={id} className="block text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
      )}

      {/* Trigger Button */}
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={handleKeyDown}
        className={`w-full px-3 py-2 bg-[var(--bg-card)] border rounded-xl text-left flex items-center justify-between transition-all duration-150 shadow-2xs cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)] ${
          error
            ? 'border-red-300 bg-red-50/30 dark:bg-red-500/10'
            : isOpen
            ? 'border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/20'
            : 'border-gray-200 dark:border-white/10 hover:border-gray-300'
        } ${disabled ? 'opacity-50 cursor-not-allowed bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5' : ''}`}
      >
        <div className="flex items-center gap-2 truncate min-w-0 pr-2">
          {value ? (
            <>
              <span className="text-base flex-shrink-0 leading-none">{getCountryFlag(value)}</span>
              <span className="text-xs font-bold text-gray-900 dark:text-white truncate">
                {canonical ? canonical.name : value}
              </span>
              {canonical && (
                <span className="px-1.5 py-0.2 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-slate-400 rounded text-[10px] font-mono font-bold flex-shrink-0">
                  {canonical.code}
                </span>
              )}
            </>
          ) : (
            <div className="flex items-center gap-1.5 text-gray-400 dark:text-slate-500 text-xs">
              <Globe size={14} className="text-gray-400 dark:text-slate-500" />
              <span>{placeholder}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 text-gray-400 dark:text-slate-500 flex-shrink-0">
          {value && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('', null);
              }}
              className="p-0.5 rounded hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:text-gray-600 dark:text-slate-400 cursor-pointer"
              title="Clear selection"
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown
            size={15}
            className={`transition-transform duration-200 ${isOpen ? 'rotate-180 text-[var(--brand-primary)]' : ''}`}
          />
        </div>
      </button>

      {/* Floating Search Dropdown */}
      {isOpen && (
        <div className="premium-bezel absolute left-0 right-0 top-full mt-1.5 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
          {/* Search Box */}
          <div className="p-2 border-b border-gray-100 dark:border-white/10 bg-gray-50/80 dark:bg-gray-500/20 dark:bg-white/5">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-gray-400 dark:text-slate-500" />
              <input
                ref={inputRef}
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setHighlightIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Type country name, ISO code, alias..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)] text-gray-900 dark:text-white font-medium placeholder-gray-400"
              />
            </div>
          </div>

          {/* Popular Shortcuts */}
          {showPopularShortcuts && !search && (
            <div className="p-2 bg-emerald-50/40 dark:bg-emerald-500/15 border-b border-gray-100 dark:border-white/10">
              <div className="text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <span>Top Trade Lanes</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {CANONICAL_COUNTRIES.filter(c => c.popular).slice(0, 8).map(c => {
                  const isSelected = value.toLowerCase() === c.name.toLowerCase() || value.toUpperCase() === c.code;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => selectCountry(c)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--brand-primary)] text-white shadow-2xs'
                          : 'bg-[var(--bg-card)] text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10'
                      }`}
                    >
                      <span>{c.flag}</span>
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Country List */}
          <div ref={listRef} className="max-h-60 overflow-y-auto divide-y divide-gray-50 dark:divide-white/10 text-xs">
            {filteredCountries.length > 0 ? (
              filteredCountries.map((c, idx) => {
                const isSelected =
                  value.toLowerCase() === c.name.toLowerCase() ||
                  value.toUpperCase() === c.code;
                const isHighlighted = idx === highlightIndex;

                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => selectCountry(c)}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    className={`w-full px-3.5 py-2 text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 font-bold'
                        : isHighlighted
                        ? 'bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 text-gray-900 dark:text-white'
                        : 'hover:bg-gray-50/80 dark:bg-gray-500/20 dark:bg-white/5 text-gray-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate pr-2">
                      <span className="text-base leading-none">{c.flag}</span>
                      <span className="truncate">{c.name}</span>
                      <span className="text-[10px] text-gray-400 dark:text-slate-500 font-mono flex-shrink-0">
                        ({c.code})
                      </span>
                      {c.popular && (
                        <span className="px-1 py-0.2 bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 rounded text-[9px] font-bold">
                          Popular
                        </span>
                      )}
                    </div>
                    {isSelected && <Check size={14} className="text-[var(--brand-primary)] flex-shrink-0" />}
                  </button>
                );
              })
            ) : (
              <div className="p-4 text-center">
                <p className="text-xs text-gray-500 dark:text-slate-400 mb-2">No predefined countries matching &ldquo;{search}&rdquo;</p>
                {allowCustom && search.trim() && (
                  <button
                    type="button"
                    onClick={() => selectCustom(search.trim())}
                    className="px-3 py-1.5 bg-[var(--brand-primary)] text-white rounded-lg text-xs font-bold hover:bg-[var(--brand-hover)] transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} /> Use custom &ldquo;{search.trim()}&rdquo;
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {error && <p className="text-[11px] text-red-600 font-medium mt-1">{error}</p>}
    </div>
  );
}
