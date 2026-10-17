'use client';

import React, { useState, useEffect } from 'react';
import { Clock, Plus, X, MapPin, Loader2, AlertCircle } from 'lucide-react';

// Helper to convert HH:mm (24-hour) to 'hh:mm AM/PM'
export function format24To12(time24: string): string {
  if (!time24) return '';
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const m = mStr || '00';
  if (isNaN(h)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  const padH = h.toString().padStart(2, '0');
  return `${padH}:${m} ${ampm}`;
}

// Helper to parse '08:00 AM - 08:00 PM' to 24h { start: '08:00', end: '20:00' }
export function parseHoursTo24(hoursStr: string): { start: string; end: string; is24h: boolean } {
  if (!hoursStr) return { start: '08:00', end: '20:00', is24h: false };
  const raw = hoursStr.trim().toLowerCase();
  if (raw.includes('24 hours') || raw.includes('24x7') || raw.includes('24/7') || raw.includes('round the clock')) {
    return { start: '00:00', end: '23:59', is24h: true };
  }
  const parts = hoursStr.split('-');
  if (parts.length === 2) {
    const parsePart = (p: string) => {
      const match = p.trim().match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
      if (!match) return '';
      let h = parseInt(match[1], 10);
      const m = match[2];
      const ampm = (match[3] || '').toUpperCase();
      if (ampm === 'PM' && h < 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
      return `${h.toString().padStart(2, '0')}:${m}`;
    };
    const s = parsePart(parts[0]);
    const e = parsePart(parts[1]);
    if (s && e) {
      return { start: s, end: e, is24h: false };
    }
  }
  return { start: '08:00', end: '20:00', is24h: false };
}

/**
 * Operating Hours Picker Component
 * Provides a structured clock/time selector with Start Time, End Time, AM/PM,
 * Quick Presets, and time constraint validation.
 */
export function OperatingHoursPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  const parsed = parseHoursTo24(value);
  const [startTime, setStartTime] = useState<string>(parsed.start);
  const [endTime, setEndTime] = useState<string>(parsed.end);
  const [is24h, setIs24h] = useState<boolean>(parsed.is24h);
  const [timeError, setTimeError] = useState<string>('');

  useEffect(() => {
    const p = parseHoursTo24(value);
    setStartTime(p.start);
    setEndTime(p.end);
    setIs24h(p.is24h);
  }, [value]);

  const updateRange = (newStart: string, newEnd: string, isRoundTheClock = false) => {
    if (isRoundTheClock) {
      setIs24h(true);
      setTimeError('');
      onChange('24 Hours (Round the Clock)');
      return;
    }
    setIs24h(false);
    setStartTime(newStart);
    setEndTime(newEnd);

    if (newStart === newEnd) {
      setTimeError('Opening time and closing time cannot be identical.');
    } else {
      setTimeError('');
    }

    const formatted = `${format24To12(newStart)} - ${format24To12(newEnd)}`;
    onChange(formatted);
  };

  const presets = [
    { label: '08:00 AM – 08:00 PM (Standard)', start: '08:00', end: '20:00' },
    { label: '09:00 AM – 09:00 PM (Commercial)', start: '09:00', end: '21:00' },
    { label: '06:00 AM – 10:00 PM (Extended)', start: '06:00', end: '22:00' },
    { label: '24 Hours Open', is24: true },
  ];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wide flex items-center gap-1.5">
          <Clock size={13} className="text-emerald-600" /> Operating Hours
        </label>
        {value && (
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-0.5 rounded-md border border-emerald-100 dark:border-emerald-500/20">
            {value}
          </span>
        )}
      </div>

      <div className="p-3 bg-slate-50/80 dark:bg-slate-500/20 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 space-y-3">
        {!is24h ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                Opening Time (Start)
              </label>
              <div className="relative">
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => updateRange(e.target.value, endTime, false)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)] text-xs font-mono font-medium focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none cursor-pointer"
                />
              </div>
              <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                {format24To12(startTime)}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">
                Closing Time (End)
              </label>
              <div className="relative">
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => updateRange(startTime, e.target.value, false)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)] text-xs font-mono font-medium focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none cursor-pointer"
                />
              </div>
              <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                {format24To12(endTime)}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between p-2.5 bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-lg text-xs font-medium text-emerald-900 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <Clock size={15} className="text-emerald-700 dark:text-emerald-400" />
              <span>Hub operating continuously (24 hours / 7 days a week)</span>
            </div>
            <button
              type="button"
              onClick={() => updateRange('08:00', '20:00', false)}
              className="text-emerald-700 font-bold hover:underline cursor-pointer text-[11px]"
            >
              Set specific hours
            </button>
          </div>
        )}

        {/* Quick presets */}
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
            Quick Shift Presets
          </div>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset, idx) => {
              const active = preset.is24
                ? is24h
                : !is24h && startTime === preset.start && endTime === preset.end;
              return (
                <button
                  type="button"
                  key={idx}
                  onClick={() => {
                    if (preset.is24) {
                      updateRange('00:00', '23:59', true);
                    } else if (preset.start && preset.end) {
                      updateRange(preset.start, preset.end, false);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-white dark:bg-[var(--bg-card)] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:bg-slate-500/15 dark:hover:bg-white/10'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {timeError && (
          <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 p-2 rounded-lg border border-amber-200 dark:border-amber-500/30">
            <AlertCircle size={13} /> {timeError}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Serviceable Pincodes Interactive Component
 * Allows adding pincodes one by one with validation or pasting comma separated lists,
 * shows validated chip badges with individual removal.
 */
export function PincodeChipsInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  const [inputVal, setInputVal] = useState('');
  const [inputError, setInputError] = useState('');
  const [validating, setValidating] = useState(false);

  // Parse comma-separated list of pincodes into an array
  const chips: string[] = React.useMemo(() => {
    if (!value) return [];
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [value]);

  const addPincode = async (codeToAdd?: string) => {
    const raw = (codeToAdd !== undefined ? codeToAdd : inputVal).trim();
    if (!raw) return;
    setInputError('');

    // If user pasted multiple comma or space-separated codes
    const candidates = raw
      .split(/[,;\s]+/)
      .map((c) => c.replace(/\D/g, ''))
      .filter(Boolean);

    if (candidates.length === 0) {
      setInputError('Please enter a valid 6-digit postal pincode.');
      return;
    }

    const newCodes: string[] = [];
    const invalidCodes: string[] = [];
    const duplicates: string[] = [];

    for (const code of candidates) {
      if (!/^[1-9][0-9]{5}$/.test(code)) {
        invalidCodes.push(code);
        continue;
      }
      if (chips.includes(code) || newCodes.includes(code)) {
        duplicates.push(code);
        continue;
      }
      newCodes.push(code);
    }

    if (invalidCodes.length > 0) {
      setInputError(
        `Invalid pincode${invalidCodes.length > 1 ? 's' : ''}: ${invalidCodes.join(', ')}. Must be 6 numeric digits starting with 1-9.`
      );
      return;
    }

    if (newCodes.length === 0 && duplicates.length > 0) {
      setInputError('Pincode(s) already in the serviceable list.');
      return;
    }

    const updated = [...chips, ...newCodes];
    onChange(updated.join(', '));
    setInputVal('');
  };

  const removePincode = (indexToRemove: number) => {
    const updated = chips.filter((_, idx) => idx !== indexToRemove);
    onChange(updated.join(', '));
  };

  const clearAll = () => {
    onChange('');
    setInputError('');
    setInputVal('');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wide flex items-center gap-1.5">
          <MapPin size={13} className="text-emerald-600" /> Serviceable Pincodes ({chips.length})
        </label>
        {chips.length > 2 && (
          <button
            type="button"
            onClick={clearAll}
            className="text-[11px] font-semibold text-red-600 hover:text-red-700 cursor-pointer"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Input row with Add button */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={inputVal}
            maxLength={100}
            onChange={(e) => {
              setInputVal(e.target.value);
              if (inputError) setInputError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addPincode();
              }
            }}
            placeholder="Enter 6-digit pincode (e.g. 600001)"
            className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-sm font-sans focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none text-slate-800 placeholder:text-slate-400 dark:text-slate-500"
          />
        </div>
        <button
          type="button"
          onClick={() => addPincode()}
          disabled={!inputVal.trim() || validating}
          className="btn-primary !py-2 !px-4 !text-sm whitespace-nowrap cursor-pointer flex items-center gap-1.5"
        >
          {validating ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Plus size={15} />
          )}
          Add Pincode
        </button>
      </div>

      {inputError && (
        <div className="flex items-center gap-1.5 text-xs text-red-600 bg-red-50 dark:bg-red-500/15 p-2.5 rounded-lg border border-red-200 font-medium">
          <AlertCircle size={14} /> {inputError}
        </div>
      )}

      {/* Chips display */}
      {chips.length > 0 ? (
        <div className="p-3 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 max-h-40 overflow-y-auto flex flex-wrap gap-2">
          {chips.map((pin, idx) => (
            <span
              key={pin + idx}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white dark:bg-[var(--bg-card)] border border-emerald-200 text-emerald-950 text-xs font-semibold shadow-2xs hover:border-emerald-300 transition-colors"
            >
              <span>{pin}</span>
              <button
                type="button"
                onClick={() => removePincode(idx)}
                title={`Remove ${pin}`}
                className="text-slate-400 dark:text-slate-500 hover:text-red-600 rounded-full p-0.5 transition-colors cursor-pointer"
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <div className="text-xs text-slate-400 dark:text-slate-500 italic bg-slate-50/70 dark:bg-slate-500/20 dark:bg-white/5 p-2.5 rounded-lg border border-dashed border-slate-200 dark:border-white/10 text-center font-normal">
          No specific serviceable pincodes added. Hub will serve its default city district.
        </div>
      )}
    </div>
  );
}
