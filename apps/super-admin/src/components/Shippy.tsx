'use client';

import { useEffect, useId, useRef } from 'react';

export type ShippyMood = 'ready' | 'happy' | 'focused' | 'thinking' | 'alert';

interface Props {
  mood?: ShippyMood;
  /** Prop held in the right hand. */
  prop?: 'tablet' | 'none';
  /** Wave the left arm. */
  wave?: boolean;
  /** Eyes follow the pointer. */
  follow?: boolean;
  /** Close the eyes (e.g. while a password is being typed). */
  eyesClosed?: boolean;
  /** Progress 0–1 drawn on the tablet; omit for an endless working animation. */
  progress?: number | null;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}

/**
 * Shippy — the ICMS courier robot, drawn as a live SVG (gloss, float, blink, gaze, antenna sway).
 * Palette follows the character sheet: Electric Blue, Midnight, Porcelain, Titanium, Signal Cyan,
 * Route Orange, Kraft and Ice.
 */
export default function Shippy({ mood = 'ready', prop = 'none', wave = false, follow = true, eyesClosed = false, progress = null, className, style, title = 'Shippy, the ICMS-AUTOPILOT courier robot' }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ref = useRef<SVGSVGElement>(null);
  const id = (n: string) => `${n}${uid}`;

  useEffect(() => {
    if (!follow) return;
    const el = ref.current;
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / Math.max(r.width, 1);
        const dy = (e.clientY - (r.top + r.height * 0.38)) / Math.max(r.height, 1);
        const c = (v: number, m: number) => Math.max(-m, Math.min(m, v * m * 2.2));
        el.style.setProperty('--gx', `${c(dx, 7).toFixed(2)}px`);
        el.style.setProperty('--gy', `${c(dy, 4).toFixed(2)}px`);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
  }, [follow]);

  const eyes = (() => {
    switch (mood) {
      case 'happy':
        return (<g fill="none" stroke="#39E0F2" strokeWidth="6" strokeLinecap="round"><path d="M158 214 q12 -16 24 0" /><path d="M218 214 q12 -16 24 0" /><path d="M188 232 q12 11 24 0" strokeWidth="4.5" /></g>);
      case 'focused':
        return (<g fill="none" stroke="#39E0F2" strokeWidth="6" strokeLinecap="round"><path d="M158 202 l24 7" /><path d="M242 202 l-24 7" /><path d="M158 217 h24 M218 217 h24" strokeWidth="5" opacity=".0" /><path d="M190 234 h20" strokeWidth="4.5" /></g>);
      case 'thinking':
        return (<g fill="#39E0F2"><rect x="163" y="194" width="17" height="30" rx="8.5" /><rect x="224" y="199" width="17" height="21" rx="8.5" /><rect x="190" y="236" width="14" height="4.5" rx="2.2" transform="rotate(-8 197 238)" /></g>);
      case 'alert':
        return (<g fill="#39E0F2"><circle cx="171" cy="208" r="13" /><circle cx="229" cy="208" r="13" /><circle cx="200" cy="236" r="4.5" fill="none" stroke="#39E0F2" strokeWidth="3" /></g>);
      default:
        return (<g fill="#39E0F2"><rect x="162" y="192" width="17" height="32" rx="8.5" /><rect x="221" y="192" width="17" height="32" rx="8.5" /><rect x="192" y="236" width="16" height="4.5" rx="2.2" /></g>);
    }
  })();

  const barW = progress === null || progress === undefined ? null : Math.max(0.05, Math.min(1, progress));

  return (
    <svg ref={ref} className={`shp ${className ?? ''}`} style={{ ['--gx' as string]: '0px', ['--gy' as string]: '0px', ...style }} viewBox="0 0 400 560" role="img" aria-label={title} xmlns="http://www.w3.org/2000/svg">
      <title>{title}</title>
      <style>{`
        .shp { overflow: visible; }
        .shp .bob { animation: shp-bob 4.4s ease-in-out infinite; }
        .shp .shadow { transform-box: fill-box; transform-origin: center; animation: shp-shadow 4.4s ease-in-out infinite; }
        .shp .glow { transform-box: fill-box; transform-origin: center; animation: shp-glow 2.2s ease-in-out infinite; }
        .shp .pin { transform-box: view-box; transform-origin: 200px 112px; animation: shp-pin 3.6s ease-in-out infinite; }
        .shp .gaze { transform: translate(var(--gx), var(--gy)); transition: transform .18s ease-out; }
        .shp .blink { transform-box: fill-box; transform-origin: center; animation: shp-blink 5.2s infinite; }
        .shp .closed .blink { animation: none; }
        .shp .lid { opacity: 0; transition: opacity .18s; }
        .shp .closed .lid { opacity: 1; }
        .shp .closed .eyes { opacity: 0; }
        .shp .eyes { transition: opacity .15s; }
        .shp .armL { transform-box: view-box; transform-origin: 130px 300px; }
        .shp .waving .armL { animation: shp-wave 1.3s ease-in-out infinite; }
        .shp .tablet { animation: shp-tablet 3.2s ease-in-out infinite; transform-box: view-box; transform-origin: 322px 350px; }
        .shp .sweep { animation: shp-sweep 2.4s ease-in-out infinite; }
        .shp .tick { animation: shp-tick 1.6s ease-in-out infinite; }
        @keyframes shp-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-11px); } }
        @keyframes shp-shadow { 0%,100% { transform: scale(1); opacity: .32; } 50% { transform: scale(.86); opacity: .2; } }
        @keyframes shp-glow { 0%,100% { opacity: .75; transform: scale(1); } 50% { opacity: 1; transform: scale(1.12); } }
        @keyframes shp-pin { 0%,100% { transform: rotate(-5deg); } 50% { transform: rotate(5deg); } }
        @keyframes shp-blink { 0%,92%,100% { transform: scaleY(1); } 95% { transform: scaleY(.08); } }
        @keyframes shp-wave { 0%,100% { transform: rotate(0deg); } 50% { transform: rotate(-26deg); } }
        @keyframes shp-tablet { 0%,100% { transform: rotate(-7deg) translateY(0); } 50% { transform: rotate(-4deg) translateY(-5px); } }
        @keyframes shp-sweep { 0% { transform: translateX(-34px); } 100% { transform: translateX(70px); } }
        @keyframes shp-tick { 0%,100% { opacity: .3; } 50% { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .shp *, .shp { animation: none !important; transition: none !important; } }
      `}</style>
      <defs>
        <linearGradient id={id('shell')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#eef3fb" /><stop offset="1" stopColor="#c9d6ea" /></linearGradient>
        <radialGradient id={id('shine')} cx=".3" cy=".25" r=".8"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <linearGradient id={id('cap')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6c97ff" /><stop offset=".5" stopColor="#1E5EFF" /><stop offset="1" stopColor="#1544bd" /></linearGradient>
        <linearGradient id={id('visor')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#16264d" /><stop offset=".5" stopColor="#0A1630" /><stop offset="1" stopColor="#050b1c" /></linearGradient>
        <linearGradient id={id('ti')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e1e8f2" /><stop offset=".5" stopColor="#A7B4C6" /><stop offset="1" stopColor="#74829a" /></linearGradient>
        <radialGradient id={id('org')} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#ffbe8c" /><stop offset=".5" stopColor="#FF6A2B" /><stop offset="1" stopColor="#d2420c" /></radialGradient>
        <radialGradient id={id('cy')} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#39E0F2" stopOpacity=".95" /><stop offset="1" stopColor="#39E0F2" stopOpacity="0" /></radialGradient>
        <linearGradient id={id('beam')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#39E0F2" stopOpacity=".45" /><stop offset="1" stopColor="#39E0F2" stopOpacity="0" /></linearGradient>
        <linearGradient id={id('screen')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#12306b" /><stop offset="1" stopColor="#081633" /></linearGradient>
        <filter id={id('blur')} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6" /></filter>
        <clipPath id={id('scr')}><rect x="283" y="326" width="80" height="54" rx="6" /></clipPath>
      </defs>

      <ellipse className="shadow" cx="200" cy="528" rx="78" ry="11" fill="#000" opacity=".32" filter={`url(#${id('blur')})`} />

      <g className="bob">
        {/* hover beam + pod glow */}
        <path d="M163 492 L142 530 H258 L237 492 Z" fill={`url(#${id('beam')})`} opacity=".55" />
        <ellipse className="glow" cx="200" cy="500" rx="62" ry="10" fill={`url(#${id('cy')})`} />
        {/* hover pod */}
        <path d="M146 456 Q200 474 254 456 L240 488 Q200 504 160 488 Z" fill={`url(#${id('cap')})`} />
        <ellipse cx="200" cy="457" rx="54" ry="8.5" fill="#8fb1ff" opacity=".9" />
        <path d="M168 478 Q200 488 232 478" stroke="#39E0F2" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity=".9" />

        {/* left arm (waves) */}
        <g className={wave ? 'waving' : ''}>
          <g className="armL">
            <path d="M130 304 Q106 340 102 384" stroke={`url(#${id('shell')})`} strokeWidth="22" strokeLinecap="round" fill="none" />
            <path d="M130 304 Q106 340 102 384" stroke="#c9d6ea" strokeWidth="22" strokeLinecap="round" fill="none" opacity=".25" transform="translate(3 3)" />
            <rect x="89" y="360" width="26" height="10" rx="5" fill="#1E5EFF" transform="rotate(-8 102 365)" />
            <circle cx="102" cy="392" r="15" fill={`url(#${id('shell')})`} />
            <circle cx="97" cy="387" r="6" fill="#fff" opacity=".8" />
            <circle cx="130" cy="302" r="13" fill={`url(#${id('ti')})`} />
          </g>
        </g>

        {/* torso */}
        <path d="M120 362 C120 302 150 270 200 270 C250 270 280 302 280 362 C280 424 250 464 200 464 C150 464 120 424 120 362 Z" fill={`url(#${id('shell')})`} />
        <path d="M120 362 C120 302 150 270 200 270 C250 270 280 302 280 362 C280 424 250 464 200 464 C150 464 120 424 120 362 Z" fill={`url(#${id('shine')})`} />
        <path d="M250 300 C272 318 282 352 276 392 C270 428 248 456 212 462 C250 440 262 392 256 352 C253 330 252 314 250 300 Z" fill="#9db0cf" opacity=".28" />
        {/* chest badge */}
        <rect x="172" y="332" width="58" height="42" rx="11" fill={`url(#${id('cap')})`} />
        <rect x="174" y="334" width="54" height="16" rx="8" fill="#fff" opacity=".18" />
        <path d="M184 361 q9 -16 19 -7 t16 -9" stroke="#bfe3ff" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="219" cy="345" r="4.2" fill="#FF6A2B" /><circle cx="184" cy="361" r="3.4" fill="#fff" />
        {/* strap */}
        <path d="M144 292 Q190 360 262 436" stroke="#0A1630" strokeWidth="10" fill="none" strokeLinecap="round" />
        <path d="M143 290 Q189 358 260 433" stroke="#2a3d6b" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity=".8" />
        {/* courier bag */}
        <g transform="rotate(-6 266 436)">
          <rect x="232" y="412" width="68" height="46" rx="10" fill={`url(#${id('cap')})`} />
          <rect x="232" y="444" width="68" height="9" fill="#FF6A2B" />
          <rect x="234" y="414" width="64" height="14" rx="7" fill="#fff" opacity=".2" />
          <rect x="250" y="424" width="32" height="13" rx="3.5" fill="#0A1630" />
          <text x="266" y="434" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif" letterSpacing=".6">ICMS</text>
        </g>

        {/* right arm + prop */}
        <path d="M270 304 Q304 332 318 372" stroke={`url(#${id('shell')})`} strokeWidth="22" strokeLinecap="round" fill="none" />
        <rect x="300" y="352" width="26" height="10" rx="5" fill="#1E5EFF" transform="rotate(32 313 357)" />
        <circle cx="270" cy="302" r="13" fill={`url(#${id('ti')})`} />
        {prop === 'tablet' && (
          <g className="tablet">
            <rect x="274" y="318" width="98" height="70" rx="10" fill="#0A1630" />
            <rect x="274" y="318" width="98" height="70" rx="10" fill="none" stroke="#39E0F2" strokeWidth="1.5" opacity=".7" />
            <rect x="283" y="326" width="80" height="54" rx="6" fill={`url(#${id('screen')})`} />
            <g clipPath={`url(#${id('scr')})`}>
              <rect x="291" y="336" width="34" height="5" rx="2.5" fill="#39E0F2" opacity=".9" />
              <rect x="291" y="346" width="52" height="4" rx="2" fill="#6c97ff" opacity=".5" />
              <rect x="291" y="368" width="64" height="6" rx="3" fill="#ffffff" opacity=".14" />
              {barW === null
                ? <rect className="sweep" x="291" y="368" width="26" height="6" rx="3" fill="#39E0F2" />
                : <rect x="291" y="368" width={64 * barW} height="6" rx="3" fill="#39E0F2" style={{ transition: 'width .8s ease' }} />}
              <circle className="tick" cx="352" cy="338" r="3" fill="#FF6A2B" />
            </g>
          </g>
        )}
        <circle cx="318" cy="378" r="15" fill={`url(#${id('shell')})`} />
        <circle cx="313" cy="373" r="6" fill="#fff" opacity=".8" />

        {/* neck */}
        <rect x="181" y="254" width="38" height="18" rx="9" fill={`url(#${id('ti')})`} />

        {/* head */}
        <g className="pin">
          <rect x="198" y="52" width="4" height="62" rx="2" fill={`url(#${id('ti')})`} />
          <path d="M200 52 C178 40 180 12 200 12 C220 12 222 40 200 52 Z" fill={`url(#${id('org')})`} />
          <circle cx="200" cy="30" r="7" fill="#fff" opacity=".95" /><circle cx="200" cy="30" r="3.2" fill="#FF6A2B" />
          <ellipse cx="192" cy="22" rx="4" ry="2.4" fill="#fff" opacity=".6" transform="rotate(-30 192 22)" />
        </g>
        <rect x="106" y="124" width="188" height="144" rx="56" fill={`url(#${id('shell')})`} />
        <rect x="106" y="124" width="188" height="144" rx="56" fill={`url(#${id('shine')})`} />
        {/* blue cap with peak */}
        <path d="M102 184 C98 132 144 106 200 106 C256 106 302 132 298 184 C270 168 238 162 200 162 C162 162 130 168 102 184 Z" fill={`url(#${id('cap')})`} />
        <path d="M120 140 C140 120 170 114 200 114" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity=".4" />
        <path d="M104 180 q-16 2 -24 12 q16 6 36 2 z" fill={`url(#${id('cap')})`} />
        {/* ear pods */}
        <circle cx="104" cy="214" r="12" fill={`url(#${id('ti')})`} /><circle cx="104" cy="214" r="6" fill="#0A1630" /><circle cx="104" cy="214" r="3.2" fill="#39E0F2" />
        <circle cx="296" cy="214" r="12" fill={`url(#${id('ti')})`} /><circle cx="296" cy="214" r="6" fill="#0A1630" /><circle cx="296" cy="214" r="3.2" fill="#39E0F2" />
        {/* visor */}
        <rect x="122" y="170" width="156" height="86" rx="36" fill={`url(#${id('visor')})`} />
        <rect x="122" y="170" width="156" height="86" rx="36" fill="none" stroke="#39E0F2" strokeWidth="1.6" opacity=".35" />
        <path d="M138 184 Q170 174 214 178" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" opacity=".16" />
        <g className={eyesClosed ? 'closed' : ''}>
          <g className="gaze">
            <g className="blink"><g className="eyes">{eyes}</g></g>
            <g className="lid" fill="none" stroke="#39E0F2" strokeWidth="5.5" strokeLinecap="round">
              <path d="M158 212 q12 9 24 0" /><path d="M218 212 q12 9 24 0" /><path d="M192 234 h16" strokeWidth="4" opacity=".8" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
