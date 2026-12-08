import { useEffect, useState } from 'react';

/**
 * One look for the dashboard's charts, light and dark: the period in the brand blue, the comparison as a darker gray
 * dashed (a reference, not a rival series), the plan in orange dashed. Motion only for those who have not asked
 * their system for less of it.
 */
const LIGHT = { current: '#0b57d0', previous: '#80868b', plan: '#eb6834', grid: '#e8eaed', muted: '#86868b', hover: 'rgba(11,87,208,0.06)', rest: '#d7dbe0', surface: '#ffffff' };
const DARK = { current: '#3b82f6', previous: '#9aa0a6', plan: '#f07a4a', grid: '#262626', muted: '#a1a1aa', hover: 'rgba(59,130,246,0.12)', rest: '#3a3a3a', surface: '#0a0a0a' };

export function useChartTheme() {
  const read = () => ({
    dark: document.documentElement.classList.contains('dark'),
    reduced: typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  });
  const [state, setState] = useState(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setState(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return { ...(state.dark ? DARK : LIGHT), animate: !state.reduced };
}

/** 1 250 000 -> 1,25 млн; 48 300 -> 48 тыс. */
export const compact = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2).replace('.', ',')} млн`;
  if (a >= 1000) return `${Math.round(v / 1000).toLocaleString('ru-RU')} тыс.`;
  return `${Math.round(v)}`;
};

/** An axis tick, short enough for one line: 1,5 млн; 500 тыс */
export const axisMoney = (v: number) => {
  const a = Math.abs(v);
  // a no-break space: the axis wraps a tick at a space
  if (a >= 1_000_000) return `${Number((v / 1_000_000).toFixed(1)).toLocaleString('ru-RU')} млн`;
  if (a >= 1000) return `${Math.round(v / 1000)} тыс`;
  return `${Math.round(v)}`;
};

export const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** An axis label: 7 (day), 7 дек (week), дек 2026 (month) */
export function dayLabel(ymd: string, g: 'day' | 'week' | 'month') {
  const d = Number(ymd.slice(8, 10));
  const m = MONTHS[Number(ymd.slice(5, 7)) - 1];
  if (g === 'month') return `${m} ${ymd.slice(2, 4)}`;
  if (g === 'week') return `${d} ${m}`;
  return `${d}`;
}
