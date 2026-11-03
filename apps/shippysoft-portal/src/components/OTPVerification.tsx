'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from 'framer-motion';

/**
 * OTPVerification — a one-field-per-digit code entry with automatic verification.
 *
 *  • first box auto-focused, digits only, auto-advance, Backspace goes back, paste supported
 *  • no submit button: the last digit starts verification (`onVerify(code)` must return a Promise)
 *  • verifying: a coral stroke is drawn around each box (~0.7 s)
 *  • resolves  → boxes slide together and overlap, border turns green and morphs into one rounded
 *                square, a white check draws in, the copy crossfades to the success text and a soft
 *                green glow fades in behind the check
 *  • rejects   → boxes shake with red borders and clear
 *
 * Light-theme card by default (the customer portal is a light theme); pass `theme="dark"` for the
 * dark variant. `length` defaults to 4. `onVerified` runs after the success animation has played, so
 * callers can navigate then instead of cutting the animation short.
 */
export interface OTPVerificationProps {
  length?: number;
  onVerify: (code: string) => Promise<unknown>;
  onVerified?: () => void;
  onResend?: () => void | Promise<unknown>;
  /** Seconds before "Resend" becomes available (counts down); 0 = available now. */
  resendIn?: number;
  title?: string;
  subtitle?: string;
  successTitle?: string;
  successSubtitle?: string;
  /** Shown above the code boxes, e.g. a development-only hint. */
  topSlot?: React.ReactNode;
  theme?: 'light' | 'dark';
  id?: string;
  className?: string;
}

const CORAL = '#FF5A4F';
const GREEN = '#22C55E';
const BOX = 60;
const GAP = 12;
const RADIUS = 16;
const PERIM = 4 * (BOX - 2 * RADIUS) + 2 * Math.PI * RADIUS; // length of a rounded-rect outline

type Phase = 'idle' | 'verifying' | 'success' | 'error';

export default function OTPVerification({
  length = 4,
  onVerify,
  onVerified,
  onResend,
  resendIn = 0,
  title = 'Let’s verify your number',
  subtitle,
  successTitle = 'Verified successfully',
  successSubtitle = 'Your phone number has been verified.',
  topSlot,
  theme = 'light',
  id = 'otp',
  className,
}: OTPVerificationProps) {
  const reduce = useReducedMotion();
  const dark = theme === 'dark';
  const [digits, setDigits] = useState<string[]>(() => Array(length).fill(''));
  const [focus, setFocus] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [errorText, setErrorText] = useState('');
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const busy = useRef(false);
  const shake = useAnimationControls();

  const c = useMemo(() => dark
    ? { card: '#0D0D0F', title: '#fff', sub: 'rgba(255,255,255,.55)', box: '#17171A', border: 'rgba(255,255,255,.10)', digit: '#fff', handle: 'rgba(255,255,255,.18)', link: '#fff', muted: 'rgba(255,255,255,.5)' }
    : { card: '#FFFFFF', title: '#0F1410', sub: '#6B766E', box: '#F4F6F4', border: 'rgba(15,20,16,.12)', digit: '#0F1410', handle: 'rgba(15,20,16,.14)', link: '#0F1410', muted: '#7B857E' }, [dark]);

  const sub = subtitle ?? `We’ve sent a ${length}-digit code to your phone. It’ll auto-verify once entered.`;
  const done = phase === 'success';

  useEffect(() => { refs.current[0]?.focus(); }, []);

  const focusBox = (i: number) => { const t = Math.max(0, Math.min(length - 1, i)); refs.current[t]?.focus(); setFocus(t); };

  const submit = useCallback(async (code: string) => {
    if (busy.current) return;
    busy.current = true;
    setErrorText('');
    setPhase('verifying');
    const minWait = new Promise(r => setTimeout(r, reduce ? 0 : 750)); // let the stroke finish drawing
    try {
      await Promise.all([onVerify(code), minWait]);
      setPhase('success');
      setTimeout(() => onVerified?.(), reduce ? 400 : 1900);
    } catch (e: unknown) {
      await minWait;
      setErrorText(e instanceof Error && e.message ? e.message : 'That code is not right. Please try again.');
      setPhase('error');
      if (!reduce) await shake.start({ x: [0, -12, 11, -8, 6, -3, 0], transition: { duration: 0.5 } });
      setDigits(Array(length).fill(''));
      setPhase('idle');
      busy.current = false;
      setTimeout(() => focusBox(0), 30);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onVerify, onVerified, length, reduce, shake]);

  const setAt = (i: number, value: string) => {
    const next = [...digits];
    next[i] = value;
    setDigits(next);
    return next;
  };

  const handleChange = (i: number, raw: string) => {
    if (busy.current) return;
    const clean = raw.replace(/\D/g, '');
    if (!clean) { setAt(i, ''); return; }
    if (clean.length > 1) { fill(clean, i); return; }  // autofill / multi-char input
    const next = setAt(i, clean);
    if (i < length - 1) focusBox(i + 1);
    else if (next.every(Boolean)) submit(next.join(''));
  };

  const fill = (text: string, start = 0) => {
    const next = [...digits];
    text.replace(/\D/g, '').slice(0, length - start).split('').forEach((d, k) => { next[start + k] = d; });
    setDigits(next);
    if (next.every(Boolean)) { focusBox(length - 1); submit(next.join('')); }
    else focusBox(next.findIndex(d => !d));
  };

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (busy.current) return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) setAt(i, '');
      else if (i > 0) { setAt(i - 1, ''); focusBox(i - 1); }
    } else if (e.key === 'ArrowLeft') { e.preventDefault(); focusBox(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); focusBox(i + 1); }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (busy.current) return;
    fill(e.clipboardData.getData('text'), 0);
  };

  const pitch = BOX + GAP;
  const verifying = phase === 'verifying';
  const failed = phase === 'error';

  return (
    <div
      className={className}
      style={{
        position: 'relative', overflow: 'hidden', width: '100%', maxWidth: 420, margin: '0 auto', boxSizing: 'border-box',
        background: c.card, borderRadius: 32, padding: '14px 24px 28px', textAlign: 'center',
        border: `1px solid ${dark ? 'rgba(255,255,255,.06)' : 'rgba(15,20,16,.07)'}`,
        boxShadow: dark ? '0 30px 80px -20px rgba(0,0,0,.6)' : '0 28px 70px -28px rgba(15,20,16,.28)',
      }}
    >
      {/* soft glow behind the check */}
      <AnimatePresence>
        {done && (
          <motion.div aria-hidden initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, delay: reduce ? 0 : 1.15 }}
            style={{ position: 'absolute', left: '50%', top: 150, width: 300, height: 300, marginLeft: -150, borderRadius: '50%', pointerEvents: 'none',
              background: `radial-gradient(circle, rgba(34,197,94,${dark ? 0.28 : 0.22}) 0%, rgba(34,197,94,0) 68%)` }} />
        )}
      </AnimatePresence>

      <div aria-hidden style={{ width: 40, height: 5, borderRadius: 3, background: c.handle, margin: '0 auto 26px' }} />

      <div style={{ position: 'relative', minHeight: 78 }} aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {!done ? (
            <motion.div key="ask" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
              <h2 id={`${id}-title`} style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-.02em', color: c.title }}>{title}</h2>
              <p style={{ margin: '8px auto 0', maxWidth: 300, fontSize: 13.5, lineHeight: 1.5, color: c.sub }}>{sub}</p>
            </motion.div>
          ) : (
            <motion.div key="ok" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: reduce ? 0 : 1.0 }}>
              <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-.02em', color: c.title }}>{successTitle}</h2>
              <p style={{ margin: '8px auto 0', maxWidth: 300, fontSize: 13.5, lineHeight: 1.5, color: c.sub }}>{successSubtitle}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {topSlot}

      {/* boxes */}
      <motion.div animate={shake} role="group" aria-labelledby={`${id}-title`}
        style={{ position: 'relative', margin: '26px auto 0', height: BOX, width: length * BOX + (length - 1) * GAP, maxWidth: '100%' }}>
        {digits.map((d, i) => {
          const active = focus === i && phase === 'idle';
          const offset = -(i - (length - 1) / 2) * pitch;  // distance to the centre
          return (
            <motion.div key={i}
              animate={done ? { x: offset, opacity: [1, 1, 0], scale: [1, 1, 0.9] } : { x: 0, opacity: 1, scale: 1 }}
              transition={done ? { x: { type: 'spring', stiffness: 170, damping: 15 }, opacity: { duration: 0.9, times: [0, 0.6, 1] }, scale: { duration: 0.9, times: [0, 0.6, 1] } } : { duration: 0.2 }}
              style={{ position: 'absolute', left: i * pitch, top: 0, width: BOX, height: BOX }}>
              <input
                ref={el => { refs.current[i] = el; }}
                id={i === 0 ? id : undefined}
                value={d}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                aria-label={`Digit ${i + 1} of ${length}`}
                maxLength={length}
                disabled={verifying || done}
                onFocus={e => { setFocus(i); e.target.select(); }}
                onChange={e => handleChange(i, e.target.value)}
                onKeyDown={e => onKeyDown(i, e)}
                onPaste={onPaste}
                style={{
                  width: '100%', height: '100%', boxSizing: 'border-box', textAlign: 'center', outline: 'none',
                  fontSize: 28, fontWeight: 800, color: c.digit, caretColor: CORAL, background: c.box,
                  borderRadius: RADIUS, fontFamily: 'inherit',
                  border: `1.5px solid ${failed ? CORAL : done ? GREEN : active ? CORAL : c.border}`,
                  boxShadow: active ? `0 0 0 4px rgba(255,90,79,.14)` : failed ? `0 0 0 3px rgba(255,90,79,.14)` : 'none',
                  opacity: done ? 0 : 1, transition: 'border-color .2s, box-shadow .2s, opacity .6s',
                }}
              />
              {verifying && (
                <svg aria-hidden width={BOX} height={BOX} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                  <rect x="1" y="1" width={BOX - 2} height={BOX - 2} rx={RADIUS - 1} fill="none" stroke={CORAL} strokeWidth="2.5" strokeLinecap="round"
                    strokeDasharray={PERIM} strokeDashoffset={PERIM}
                    style={{ animation: reduce ? undefined : 'otp-draw .7s ease-out forwards', strokeDashoffset: reduce ? 0 : undefined }} />
                </svg>
              )}
            </motion.div>
          );
        })}

        {/* the single rounded square the boxes morph into, with the check drawn in */}
        {done && (
          <motion.div aria-hidden initial={{ opacity: 0, scale: 0.78 }} animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 18, delay: reduce ? 0 : 0.75 }}
            style={{ position: 'absolute', left: '50%', top: 0, width: BOX, height: BOX, marginLeft: -BOX / 2, borderRadius: 20, background: GREEN, border: `2px solid ${GREEN}`,
              boxShadow: '0 12px 30px -8px rgba(34,197,94,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              <motion.path d="M5 12.8l4.4 4.4L19 7.6" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: reduce ? 0 : 1.0, ease: 'easeOut' }} />
            </svg>
          </motion.div>
        )}
      </motion.div>

      <div style={{ minHeight: 22, marginTop: 14 }} aria-live="assertive">
        {errorText && <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: CORAL }}>{errorText}</span>}
      </div>

      {/* resend row stays visible, also after success */}
      <p style={{ margin: '10px 0 0', fontSize: 13, color: c.muted }}>
        Didn’t receive the code?{' '}
        {resendIn > 0 ? (
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>Resend in {resendIn}s</span>
        ) : (
          <button type="button" onClick={() => onResend?.()} disabled={verifying || !onResend}
            style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', fontWeight: 800, color: c.link, cursor: onResend ? 'pointer' : 'default', textDecoration: 'underline', textUnderlineOffset: 3 }}>
            Resend
          </button>
        )}
      </p>

      <style>{`@keyframes otp-draw { to { stroke-dashoffset: 0; } } @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }`}</style>
    </div>
  );
}
