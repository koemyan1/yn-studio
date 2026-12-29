import { useEffect, useRef } from 'react';
import { warp } from './Forge';
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from './lang';

/* ---------------------------------------------------------------------------------------------
   Animated scenes for the "Payment received" screen. One scene per payment type:
   - order      : the item drops into a box, the flaps close, tape seals it, the box hops.
   - wallet     : a banknote showing the amount (plus coins) flies into a wallet.
   - debt       : coins drop into a jar, then the old amount on a DEBT paper is scratched out and the new amount shows.
   - debtClear  : a paper that says DEBT shakes and is ripped in two, then a big tick.
   - cv         : a CV sheet slides in, its photo pops, the text lines write themselves, then a PAID tick stamps it.
   - cd         : a shiny disc (the customer's own cover, when there is one) drops in and spins up, a ring fills around it,
                  then a flash, sparks, a tick, floating music notes and confetti over the whole screen.
   All motion lives in paymentScenes.css (switched off by prefers-reduced-motion).
   --------------------------------------------------------------------------------------------- */

export type SceneKind = 'order' | 'wallet' | 'debt' | 'debtClear' | 'cv' | 'cd';

const css = (o: Record<string, string | number>) => o as React.CSSProperties;

/** Check mark badge that pops in. (x, y) is its centre, r its radius, delay when it appears. */
function Tick({ x, y, r, delay }: { x: number; y: number; r: number; delay: string }) {
  const d = `M${(-r * 0.45).toFixed(2)} ${(r * 0.02).toFixed(2)}l${(r * 0.33).toFixed(2)} ${(r * 0.33).toFixed(2)} ${(r * 0.6).toFixed(2)} ${(-r * 0.66).toFixed(2)}`;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="pdsTick" style={css({ '--td': delay })}>
        <circle r={r} fill="#16a34a" />
        <path d={d} pathLength={1} strokeWidth={(r * 0.26).toFixed(2)} />
      </g>
    </g>
  );
}

function Sparks({ cx, cy, delay }: { cx: number; cy: number; delay: string }) {
  const pts = [[-46, -26], [-26, -44], [0, -50], [28, -44], [48, -24], [60, -4]];
  return (
    <g aria-hidden="true">
      {pts.map(([dx, dy], i) => (
        <circle key={i} className="pdSpark" cx={cx} cy={cy} r={i % 2 ? 3 : 4.5}
          fill={i % 2 ? '#ffffff' : '#facc15'}
          style={css({ '--dx': dx + 'px', '--dy': dy + 'px', '--sd': `calc(${delay} + ${i * 35}ms)` })} />
      ))}
    </g>
  );
}

/* ---------- 1. order: item goes into a box ---------- */
function OrderScene() {
  return (
    <svg className="pdSvg pdOrder" viewBox="0 0 240 170" aria-hidden="true">
      <defs>
        <linearGradient id="pdBoxF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e7b57c" /><stop offset="1" stopColor="#c68a4d" /></linearGradient>
        <linearGradient id="pdItemG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b5cf6" /><stop offset="1" stopColor="#d946ef" /></linearGradient>
      </defs>
      <ellipse className="pdShadow" cx="120" cy="154" rx="66" ry="7" />
      <g className="pdBoxIn"><g className="pdHop">
        <rect x="60" y="88" width="120" height="14" rx="3" fill="#6b4220" />
        <g className="pdItemFall"><g className="pdItemTilt">
          <rect x="97" y="100" width="46" height="46" rx="11" fill="url(#pdItemG)" />
          <rect x="104" y="107" width="32" height="32" rx="16" fill="#fff" />
          <image href="/yn-logo.png" x="108" y="111" width="24" height="24" preserveAspectRatio="xMidYMid meet" />
        </g></g>
        <rect x="60" y="94" width="120" height="56" rx="5" fill="url(#pdBoxF)" />
        <rect x="60" y="94" width="120" height="7" fill="#000" opacity=".1" />
        <rect x="60" y="143" width="120" height="7" rx="3" fill="#000" opacity=".08" />
        <rect className="pdFlap l" x="60" y="86" width="60" height="10" rx="2" fill="#f0c58c" />
        <rect className="pdFlap r" x="120" y="86" width="60" height="10" rx="2" fill="#e8b878" />
        <rect className="pdTape" x="114" y="86" width="12" height="36" rx="2" fill="#fde68a" />
      </g></g>
      <Sparks cx={120} cy={88} delay="2.1s" />
      <Tick x={196} y={80} r={15} delay="2.3s" />
    </svg>
  );
}

/* ---------- 2. wallet top-up: money with the amount flies into the wallet ---------- */
function WalletScene({ amountText }: { amountText: string }) {
  const fs = amountText.length <= 6 ? 15 : amountText.length <= 9 ? 12 : 10;
  const coins = [
    { x: 104, sx: '-70px', sy: '-80px', mx: '-14px', d: '.6s' },
    { x: 120, sx: '-110px', sy: '-60px', mx: '0px', d: '.78s' },
    { x: 136, sx: '-40px', sy: '-100px', mx: '14px', d: '.96s' },
  ];
  return (
    <svg className="pdSvg pdWallet" viewBox="0 0 240 170" aria-hidden="true">
      <defs>
        <linearGradient id="pdWalG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b5cf6" /><stop offset="1" stopColor="#6d28d9" /></linearGradient>
        <linearGradient id="pdBillG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4ade80" /><stop offset="1" stopColor="#16a34a" /></linearGradient>
        <radialGradient id="pdCoinG" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#fde68a" /><stop offset="1" stopColor="#f59e0b" /></radialGradient>
      </defs>
      <ellipse className="pdShadow" cx="120" cy="154" rx="68" ry="7" />
      <circle className="pdPulse" cx="120" cy="108" r="44" />
      <g className="pdWalIn"><g className="pdWalJig">
        <rect x="58" y="76" width="124" height="74" rx="16" fill="#4c1d95" />
        {coins.map((c, i) => (
          <g key={i} className="pdCoin" style={css({ '--sx': c.sx, '--sy': c.sy, '--mx': c.mx, animationDelay: c.d })}>
            <circle cx={c.x} cy={118} r={9} fill="url(#pdCoinG)" stroke="#d97706" strokeWidth="1.5" />
            <circle cx={c.x} cy={118} r={5} fill="none" stroke="#d97706" strokeWidth="1" opacity=".7" />
          </g>
        ))}
        <g className="pdBill">
          <rect x="82" y="94" width="76" height="38" rx="6" fill="url(#pdBillG)" stroke="#15803d" strokeWidth="1.5" />
          <rect x="86" y="98" width="68" height="30" rx="4" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx="92" cy="113" r="3" fill="#fff" fillOpacity=".7" />
          <circle cx="148" cy="113" r="3" fill="#fff" fillOpacity=".7" />
          <text x="120" y={113 + fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight="900" fill="#fff">{amountText}</text>
        </g>
        <rect x="58" y="88" width="124" height="62" rx="16" fill="url(#pdWalG)" />
        <path d="M72 101H168" stroke="#fff" strokeOpacity=".28" strokeWidth="2" strokeDasharray="4 5" fill="none" />
        <rect x="146" y="108" width="44" height="26" rx="13" fill="#5b21b6" />
        <circle cx="162" cy="121" r="6" fill="#fbbf24" />
      </g></g>
      <Sparks cx={120} cy={84} delay="1.95s" />
      <Tick x={196} y={74} r={15} delay="2.3s" />
    </svg>
  );
}

/* ---------- 3. debt paid in part: money drops into a jar, the DEBT paper's old amount is scratched out, the new amount appears ---------- */
const JAR = 'M98 40 H142 V54 C162 60 168 74 168 92 V128 C168 140 160 148 148 148 H92 C80 148 72 140 72 128 V92 C72 74 78 60 98 54 Z';

function DebtScene({ oldText, newText }: { oldText: string; newText: string }) {
  const fs = (t: string, base: number) => (t.length <= 6 ? base : t.length <= 8 ? base * 0.84 : base * 0.7);
  const coins = [{ ox: '-10px', d: '.55s' }, { ox: '8px', d: '.85s' }, { ox: '-2px', d: '1.15s' }];
  return (
    <svg className="pdSvg pdDebt" viewBox="0 0 240 170" aria-hidden="true">
      <defs>
        <clipPath id="pdDbJarClip"><path d={JAR} /></clipPath>
        <radialGradient id="pdDbCoin" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#fde68a" /><stop offset="1" stopColor="#f59e0b" /></radialGradient>
        <linearGradient id="pdDbGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fcd34d" /><stop offset="1" stopColor="#f59e0b" /></linearGradient>
      </defs>
      <ellipse className="pdShadow" cx="54" cy="156" rx="40" ry="5" />
      <g transform="translate(-54 8) scale(.88)">
        <g className="pdDbJar">
          <g className="pdDbJig">
            <g clipPath="url(#pdDbJarClip)"><rect className="pdDbGold" x="60" y="54" width="120" height="120" fill="url(#pdDbGold)" /></g>
            <path d={JAR} fill="#fff" fillOpacity=".16" stroke="#c4b5fd" strokeWidth="4" strokeLinejoin="round" />
            <path d="M84 72C80 92 80 110 84 128" stroke="#fff" strokeOpacity=".6" strokeWidth="4" strokeLinecap="round" fill="none" />
            <rect x="94" y="26" width="52" height="15" rx="5" fill="#a78bfa" />
          </g>
        </g>
      </g>
      {coins.map((c, i) => (
        <g key={i} className="pdDbCoin" style={css({ '--ox': c.ox, animationDelay: c.d })}>
          <circle cx="54" cy="-6" r="9" fill="url(#pdDbCoin)" stroke="#d97706" strokeWidth="1.5" />
          <circle cx="54" cy="-6" r="5" fill="none" stroke="#d97706" strokeWidth="1" opacity=".7" />
        </g>
      ))}
      <g className="pdDbPaper">
        <rect x="112" y="16" width="118" height="134" rx="8" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5" />
        <path d="M112 44V24a8 8 0 0 1 8-8H222a8 8 0 0 1 8 8V44Z" fill="#ef4444" />
        <text x="171" y="37" textAnchor="middle" fontSize="18" fontWeight="900" fill="#fff" letterSpacing="2">{tr('DEBT', '\u1794\u17c6\u178e\u17bb\u179b')}</text>
        <text className="pdDbOld" x="171" y="80" textAnchor="middle" fontSize={fs(oldText, 22)} fontWeight="900" fill="#6b7280">{oldText}</text>
        <path className="pdDbScratch" d="M122 72L220 66L124 78L220 74L124 85L220 81" pathLength={1} />
        <text x="171" y="108" textAnchor="middle" fontSize="10" fontWeight="800" fill="#9ca3af" letterSpacing="1">{tr('NOW OWE', '\u1793\u17c5\u1787\u17c6\u1796\u17b6\u1780\u17cb')}</text>
        <text className="pdDbNew" x="171" y="134" textAnchor="middle" fontSize={fs(newText, 25)} fontWeight="900" fill="#16a34a">{newText}</text>
      </g>
      <Sparks cx={171} cy={120} delay="3s" />
    </svg>
  );
}

/* ---------- 4. debt fully paid: a paper that says DEBT is ripped in two ---------- */
const ZY = [20, 32.8, 45.6, 58.4, 71.2, 84, 96.8, 109.6, 122.4, 135.2, 148];
const ZX = [120, 115, 125, 116, 126, 115, 125, 117, 124, 116, 120];
const ZIG = ZY.map((y, i) => `${ZX[i]},${y}`).join(' ');
const SCRAPS = [
  [-34, 70, -140], [28, 90, 160], [-16, 110, -90], [44, 60, 200], [-48, 50, -200], [10, 120, 120],
  [-26, 96, 80], [38, 104, -170], [-6, 80, 240], [54, 84, -60],
];

function RipScene() {
  return (
    <svg className="pdSvg pdRip" viewBox="0 0 240 170" aria-hidden="true">
      <defs>
        <clipPath id="pdClipL"><polygon points={`0,0 120,0 ${ZIG} 120,170 0,170`} /></clipPath>
        <clipPath id="pdClipR"><polygon points={`240,0 120,0 ${ZIG} 120,170 240,170`} /></clipPath>
        <g id="pdPaperG">
          <rect x="72" y="20" width="96" height="128" rx="6" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5" />
          <path d="M72 54V26a6 6 0 0 1 6-6H162a6 6 0 0 1 6 6V54Z" fill="#ef4444" />
          <text x="120" y="44" textAnchor="middle" fontSize="21" fontWeight="900" fill="#fff" letterSpacing="2">{tr('DEBT', '\u1794\u17c6\u178e\u17bb\u179b')}</text>
          <rect x="84" y="70" width="72" height="5" rx="2.5" fill="#d1d5db" />
          <rect x="84" y="83" width="72" height="5" rx="2.5" fill="#d1d5db" />
          <rect x="84" y="96" width="72" height="5" rx="2.5" fill="#d1d5db" />
          <rect x="84" y="109" width="44" height="5" rx="2.5" fill="#d1d5db" />
          <path d="M84 134q8-10 14-2t12-2 10 4" stroke="#9ca3af" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      </defs>
      <ellipse className="pdShadow" cx="120" cy="158" rx="50" ry="6" />
      <g className="pdPaperIn">
        <g className="pdHalf l"><use href="#pdPaperG" clipPath="url(#pdClipL)" /></g>
        <g className="pdHalf r"><use href="#pdPaperG" clipPath="url(#pdClipR)" /></g>
        <polyline className="pdCrack" points={ZIG} pathLength={1} />
      </g>
      {SCRAPS.map(([dx, dy, r], i) => (
        <rect key={i} className="pdScrap" x={116 + (i % 3) * 3} y={34 + i * 11} width="7" height="4" rx="1" fill="#fff" stroke="#d1d5db" strokeWidth=".8"
          style={css({ '--dx': dx + 'px', '--dy': dy + 'px', '--r': r + 'deg' })} />
      ))}
      <circle className="pdPulse" cx="120" cy="84" r="40" style={css({ animationDelay: '2.1s' })} />
      <Tick x={120} y={84} r={34} delay="2.05s" />
    </svg>
  );
}

/* ---------- 5. CV paid: the CV sheet writes itself, then a PAID tick stamps it ---------- */
function CvScene() {
  const lines = [[88, 54, 56], [88, 64, 64], [88, 74, 44], [88, 90, 64], [88, 100, 58], [88, 110, 36]];
  return (
    <svg className="pdSvg pdCv" viewBox="0 0 240 170" aria-hidden="true">
      <defs>
        <linearGradient id="pdCvHead" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b5cf6" /><stop offset="1" stopColor="#d946ef" /></linearGradient>
      </defs>
      <ellipse className="pdShadow" cx="120" cy="156" rx="54" ry="6" />
      <g className="pdCvHop"><g className="pdCvSheet">
        <rect x="74" y="14" width="92" height="132" rx="7" fill="#fff" stroke="#e5e7eb" strokeWidth="1.5" />
        <path d="M74 44V21a7 7 0 0 1 7-7h78a7 7 0 0 1 7 7v23Z" fill="url(#pdCvHead)" />
        <circle className="pdCvPhoto" cx="94" cy="29" r="9.5" fill="#fff" />
        <circle className="pdCvPhoto" cx="94" cy="26.6" r="3.2" fill="#c4b5fd" />
        <path className="pdCvPhoto" d="M87.6 35.4c.8-3.6 3.2-5 6.4-5s5.6 1.4 6.4 5Z" fill="#c4b5fd" />
        <rect className="pdCvLine" x="110" y="23" width="44" height="5" rx="2.5" fill="#fff" style={css({ '--i': 0 })} />
        <rect className="pdCvLine" x="110" y="32" width="30" height="4" rx="2" fill="#fff" fillOpacity=".7" style={css({ '--i': 1 })} />
        {lines.map(([x, y, w], i) => (
          <rect key={i} className="pdCvLine" x={x} y={y} width={w} height="5" rx="2.5" fill={i < 3 ? '#d1d5db' : '#e5e7eb'} style={css({ '--i': i + 2 })} />
        ))}
        <rect className="pdCvLine" x="88" y="126" width="20" height="5" rx="2.5" fill="#a78bfa" style={css({ '--i': 8 })} />
      </g></g>
      <Sparks cx={120} cy={80} delay="1.95s" />
      <Tick x={172} y={124} r={19} delay="2.05s" />
    </svg>
  );
}

/* ---------- 6. CD paid: the disc drops in and spins up, a ring fills around it, flash + sparks + tick, notes and confetti ---------- */
const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2 + (i % 2 ? 0.12 : 0), r = 74 + (i % 3) * 16;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r * 0.82), c: ['#12a594', '#e5007d', '#facc15', '#7c3aed', '#38bdf8'][i % 5] };
});
const NOTES = [
  { g: '♪', x: '24%', s: 22, c: '#0b7f72', d: 2.5 }, { g: '♫', x: '70%', s: 26, c: '#e5007d', d: 3.1 },
  { g: '♬', x: '44%', s: 20, c: '#7c3aed', d: 3.7 }, { g: '♪', x: '58%', s: 24, c: '#f59e0b', d: 4.3 },
];

/** Only an address a browser can show as a picture; the characters that could break out of url("...") are removed. */
const safeImage = (u?: string) => (u && /^(https?:|blob:|data:image\/)/i.test(u) ? u.replace(/["\\\n\r]/g, '') : '');

function CdScene({ image }: { image?: string }) {
  const pic = safeImage(image);
  return (
    <div className="pdCd" aria-hidden="true">
      <div className="pdCdLayer"><i className="pdCdGlow" /></div>
      <div className="pdCdLayer"><i className="pdCdPulse" /><i className="pdCdPulse p2" /></div>
      <div className="pdCdLayer">
        <div className="pdCdDrop">
          <div className="pdCdSpin">
            <div className={'pdCdDisc' + (pic ? ' pic' : '')} style={pic ? { backgroundImage: `url("${pic}")` } : undefined}><i /></div>
          </div>
          <span className="pdCdGlare" />
        </div>
      </div>
      <div className="pdCdLayer">
        <svg className="pdCdRing" viewBox="0 0 120 120">
          <defs><linearGradient id="pdCdRg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#12a594" /><stop offset=".6" stopColor="#34d399" /><stop offset="1" stopColor="#16a34a" /></linearGradient></defs>
          <circle className="bg" cx="60" cy="60" r="56" />
          <circle className="fg" cx="60" cy="60" r="56" pathLength={1} stroke="url(#pdCdRg)" />
        </svg>
        <span className="pdCdLaser" />
      </div>
      <div className="pdCdLayer"><i className="pdCdFlash" /></div>
      {SPARKS.map((s, i) => (
        <i key={i} className="pdCdSpark" style={{ ['--dx' as any]: s.dx + 'px', ['--dy' as any]: s.dy + 'px', ['--sd' as any]: `${2.3 + i * 0.022}s`, background: s.c }} />
      ))}
      {NOTES.map((n, i) => (
        <b key={i} className="pdCdNote" style={{ ['--nx' as any]: n.x, ['--ns' as any]: n.s + 'px', ['--nc' as any]: n.c, ['--nd' as any]: n.d + 's' }}>{n.g}</b>
      ))}
      <svg className="pdCdTick" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#16a34a" /><path d="M11 20.5l6.5 6.5L29.5 13" pathLength={1} /></svg>
      <CdConfetti />
    </div>
  );
}

/* Confetti over the whole screen. The pieces are worked out once (a fixed "random" sequence), so every payment looks the same and nothing
   has to be measured. They start when the ring completes, fall for a few seconds and fade out. */
const CONFETTI = (() => {
  let s = 20260607;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const colors = ['#12a594', '#0b7f72', '#e5007d', '#7c3aed', '#facc15', '#fb923c', '#38bdf8', '#34d399'];
  return Array.from({ length: 72 }, (_, i) => ({
    x: Math.round(r() * 1000) / 10, w: 6 + Math.round(r() * 6), h: 9 + Math.round(r() * 9), c: colors[i % colors.length],
    d: Math.round((2.3 + r() * 1) * 100) / 100, t: Math.round((2.8 + r() * 1.8) * 100) / 100,
    dx: Math.round((r() - 0.5) * 220), rot: Math.round((r() < 0.5 ? -1 : 1) * (360 + r() * 720)),
    k: i % 9 === 0 ? 'note' : i % 3 === 0 ? 'dot' : 'bar',
  }));
})();

function CdConfetti() {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="cdConfetti" aria-hidden="true">
      {CONFETTI.map((p, i) => (
        <i key={i} className={'cdcf ' + p.k} style={{ ['--x' as any]: p.x + '%', ['--w' as any]: p.w + 'px', ['--h' as any]: p.h + 'px', ['--c' as any]: p.c, ['--d' as any]: p.d + 's', ['--t' as any]: p.t + 's', ['--dx' as any]: p.dx + 'px', ['--r' as any]: p.rot + 'deg' }}>{p.k === 'note' ? '♪' : ''}</i>
      ))}
    </div>,
    document.body,
  );
}

export default function PaymentScene(props: Parameters<typeof Scene>[0]) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) warp(ref.current); }, []);
  return <div className="pdForge" ref={ref}><Scene {...props} /><i className="pdDoor" /><i className="pdDoor r" /><i className="pdScan" /></div>;
}

function Scene({ kind, amountText, oldText, newText, image }: { kind: SceneKind; amountText: string; frac?: number; oldText?: string; newText?: string; image?: string }) {
  if (kind === 'cd') return <CdScene image={image} />;
  if (kind === 'order') return <OrderScene />;
  if (kind === 'wallet') return <WalletScene amountText={amountText} />;
  if (kind === 'debtClear') return <RipScene />;
  if (kind === 'cv') return <CvScene />;
  return <DebtScene oldText={oldText || amountText} newText={newText || amountText} />;
}
