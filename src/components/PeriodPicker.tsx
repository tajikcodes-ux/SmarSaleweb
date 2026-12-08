import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';

export type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'prev-month' | 'quarter' | 'custom';
export interface Period {
  preset: Preset;
  from: string;
  to: string;
}

const DAY = 86_400_000;
/** Today in Dushanbe, YYYY-MM-DD */
export const todayYmd = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
const shiftDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const ru = (ymd: string) => ymd.split('-').reverse().slice(0, 2).join('.');

export const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: 'today', label: 'Сегодня' },
  { id: 'yesterday', label: 'Вчера' },
  { id: 'week', label: 'Эта неделя' },
  { id: 'month', label: 'Этот месяц' },
  { id: 'prev-month', label: 'Прошлый месяц' },
  { id: 'quarter', label: 'Квартал' },
];

/** The dates of a preset, in Dushanbe time */
export function presetRange(preset: Preset): { from: string; to: string } {
  const t = todayYmd();
  const [y, m] = t.split('-').map(Number);
  switch (preset) {
    case 'today':
      return { from: t, to: t };
    case 'yesterday':
      return { from: shiftDays(t, -1), to: shiftDays(t, -1) };
    case 'week': {
      const dow = new Date(`${t}T00:00:00Z`).getUTCDay();
      return { from: shiftDays(t, -((dow + 6) % 7)), to: t };
    }
    case 'prev-month': {
      const first = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
      const last = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
      return { from: first, to: last };
    }
    case 'quarter':
      return { from: new Date(Date.UTC(y, Math.floor((m - 1) / 3) * 3, 1)).toISOString().slice(0, 10), to: t };
    default:
      return { from: `${t.slice(0, 7)}-01`, to: t };
  }
}

export function periodLabel(p: Period) {
  const preset = PRESETS.find((x) => x.id === p.preset);
  if (preset) return preset.label;
  return p.from === p.to ? ru(p.from) : `${ru(p.from)} – ${ru(p.to)}`;
}

/** Quick periods and a range of dates: what the dashboard shows and compares */
export default function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setFrom(value.from);
    setTo(value.to);
  }, [value.from, value.to]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const pick = (preset: Preset) => {
    onChange({ preset, ...presetRange(preset) });
    setOpen(false);
  };
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-3 py-2 bg-white border border-[#e3e3e8] hover:border-[#0b57d0] rounded-xl text-xs font-bold text-[#1d1d1f] transition-colors"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <CalendarDays className="w-4 h-4 text-[#0b57d0]" />
        {periodLabel(value)}
        {value.preset !== 'custom' && <span className="font-normal text-[#86868b]">{value.from === value.to ? ru(value.from) : `${ru(value.from)}–${ru(value.to)}`}</span>}
        <ChevronDown className={`w-3.5 h-3.5 text-[#86868b] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-72 bg-white border border-[#e3e3e8] rounded-2xl shadow-xl p-3 space-y-3 animate-fadeIn">
          <div className="grid grid-cols-2 gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => pick(p.id)}
                className={`px-2.5 py-2 rounded-xl text-xs font-bold text-left transition-colors ${value.preset === p.id ? 'bg-[#e8f0fe] text-[#0b57d0]' : 'hover:bg-[#f4f6fa] text-[#1d1d1f]'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="border-t border-[#e3e3e8] pt-3 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#86868b]">Свой период</p>
            <div className="flex items-center gap-2">
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="flex-1 min-w-0 bg-[#f8f9fa] border border-[#e3e3e8] rounded-lg p-1.5 text-xs" />
              <span className="text-[#86868b]">—</span>
              <input type="date" value={to} min={from} max={todayYmd()} onChange={(e) => setTo(e.target.value)} className="flex-1 min-w-0 bg-[#f8f9fa] border border-[#e3e3e8] rounded-lg p-1.5 text-xs" />
            </div>
            <button
              disabled={!from || !to || from > to}
              onClick={() => {
                onChange({ preset: 'custom', from, to });
                setOpen(false);
              }}
              className="w-full py-2 bg-[#0b57d0] hover:bg-[#0a4bb3] disabled:opacity-50 text-white rounded-xl text-xs font-bold"
            >
              Показать
            </button>
            <p className="text-[10px] text-[#86868b] leading-snug">Сравнение — с таким же числом рабочих дней до этого периода (для месяца — с прошлым месяцем).</p>
          </div>
        </div>
      )}
    </div>
  );
}
