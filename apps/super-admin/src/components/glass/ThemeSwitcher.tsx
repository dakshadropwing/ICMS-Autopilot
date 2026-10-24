'use client';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sun, Moon, Sparkles, Check } from 'lucide-react';
import type { ThemeName } from './useTheme';

const OPTIONS: { id: ThemeName; label: string; hint: string; Icon: React.ElementType; swatch: string }[] = [
  { id: 'light', label: 'Light', hint: 'Bright, high contrast', Icon: Sun,
    swatch: 'linear-gradient(135deg, #FFFFFF 0 55%, #2C6E35 55% 70%, #EEF0F3 70%)' },
  { id: 'dark', label: 'Dark', hint: 'Easy on the eyes', Icon: Moon,
    swatch: 'linear-gradient(135deg, #181C25 0 55%, #4ADE80 55% 70%, #0F1117 70%)' },
  { id: 'glass', label: 'Glass', hint: 'Translucent, animated', Icon: Sparkles,
    swatch: 'linear-gradient(135deg, #5B5BF0, #8B5CF6 45%, #22D3EE)' },
];

type Props = {
  theme: ThemeName;
  onSelect: (t: ThemeName) => void;
  /** 'side' opens to the right of the button (sidebar); 'below' opens under it, right aligned (headers) */
  placement?: 'side' | 'below';
  boxed?: boolean;
  size?: number;
};

/** Light / Dark / Glass menu with swatches. Keyboard: Enter/Space/ArrowDown opens, arrows move, Esc closes. */
export function ThemeSwitcher({ theme, onSelect, placement = 'side', boxed = true, size = 32 }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const Current = OPTIONS.find(o => o.id === theme)?.Icon ?? Moon;

  const openMenu = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    if (placement === 'side') {
      setPos({ left: Math.min(r.right + 10, window.innerWidth - 230), bottom: Math.max(window.innerHeight - r.bottom, 8) });
    } else {
      setPos({ top: r.bottom + 8, right: Math.max(window.innerWidth - r.right, 8) });
    }
    setOpen(true);
  }, [placement]);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const idx = Math.max(0, OPTIONS.findIndex(o => o.id === theme));
    items()[idx]?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onResize);
    return () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('resize', onResize); };
  }, [open, theme]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const els = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const cur = els.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); els[(i + els.length) % els.length]?.focus(); };
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(cur + 1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(cur - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(els.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Theme: ${theme}. Change theme`}
        title="Change theme"
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={e => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); openMenu(); } }}
        style={boxed ? {
          width: size, height: size, borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--border)',
          cursor: 'pointer', color: 'var(--text-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        } : {
          background: 'none', border: 'none', cursor: 'pointer', color: 'var(--nav-text)', padding: 4, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Current size={boxed ? 14 : 15} style={theme === 'light' ? undefined : theme === 'dark' ? { color: '#FBBF24' } : { color: '#A5A5FF' }} />
      </button>
      {open && createPortal(
        <div
          ref={menuRef} id={menuId} role="menu" aria-label="Theme" onKeyDown={onMenuKey}
          className="glass-menu"
          style={{
            position: 'fixed', zIndex: 10000, width: 214, padding: 6, ...pos,
            background: 'var(--surface-raised)', border: '1px solid var(--border-strong)', borderRadius: 14,
            boxShadow: '0 18px 48px rgba(0,0,0,0.35)', animation: 'fadeIn 120ms both',
          }}
        >
          {OPTIONS.map(o => {
            const selected = o.id === theme;
            return (
              <button
                key={o.id} type="button" role="menuitemradio" aria-checked={selected} tabIndex={-1}
                onClick={() => { onSelect(o.id); close(true); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 10px', borderRadius: 10,
                  border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'var(--text-1)',
                  background: selected ? 'var(--accent-light)' : 'transparent',
                }}
                onMouseEnter={e => { if (!selected) e.currentTarget.style.background = 'var(--surface-subtle)'; }}
                onMouseLeave={e => { if (!selected) e.currentTarget.style.background = 'transparent'; }}
                onFocus={e => { if (!selected) e.currentTarget.style.background = 'var(--surface-subtle)'; }}
                onBlur={e => { if (!selected) e.currentTarget.style.background = 'transparent'; }}
              >
                <span aria-hidden style={{
                  width: 34, height: 24, borderRadius: 7, flexShrink: 0, background: o.swatch,
                  border: '1px solid var(--border-strong)', boxShadow: o.id === 'glass' ? '0 0 12px rgba(91,91,240,0.55)' : undefined,
                }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    <o.Icon size={13} />{o.label}
                  </span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-3)' }}>{o.hint}</span>
                </span>
                {selected && <Check size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
