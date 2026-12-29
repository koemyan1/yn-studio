import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import './forge.css';

/** Plays a short displacement-map distortion whenever something animates in or the page changes. */
export function Forge() {
  const path = useLocation().pathname;
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let last = 0;
    const onStart = (e: AnimationEvent) => {
      const el = e.target as HTMLElement, now = performance.now();
      if (!(el instanceof HTMLElement) || now - last < 700 || el.closest('.vr,.vrMini,[class^="xm"]')) return;
      if (el.getAnimations().some(a => a.effect?.getTiming().iterations === Infinity)) return; // loops and spinners stay still
      if (el.offsetWidth < 60 || el.offsetHeight > innerHeight * 1.5) return;
      last = now; warp(el);
    };
    document.addEventListener('animationstart', onStart, true);
    return () => document.removeEventListener('animationstart', onStart, true);
  }, []);
  useEffect(() => { const m = document.querySelector('main'); if (m && !matchMedia('(prefers-reduced-motion: reduce)').matches) warp(m as HTMLElement); }, [path]);
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
    <filter id="ynWarp" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves="1" seed="7" result="n" />
      <feComponentTransfer in="n" result="blocks"><feFuncR type="discrete" tableValues="0 .25 .5 .75 1" /><feFuncG type="discrete" tableValues=".5 .5" /></feComponentTransfer>
      <feDisplacementMap id="ynWarpMap" in="SourceGraphic" in2="blocks" scale="0" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>;
}

export function warp(el: HTMLElement) {
  const map = document.getElementById('ynWarpMap'); if (!map) return;
  const start = performance.now();
  el.classList.add('yn-warp');
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / 420);
    map.setAttribute('scale', String(Math.round(70 * (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step); else el.classList.remove('yn-warp');
  };
  requestAnimationFrame(step);
}
