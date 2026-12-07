import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Target } from 'lucide-react';
import api from '../services/api';

interface Pace { plan: number; fact: number; percent: number | null; forecast: number; perDay: number }
interface Report extends Partial<Pace> {
  empty: boolean;
  days: { total: number; done: number; left: number };
  directions: Array<Pace & { name: string; supervisors: Array<Pace & { name: string; people: Array<Pace & { name: string }> }> }>;
}

const money = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(2)} млн` : `${Math.round(v / 1000).toLocaleString('ru-RU')} тыс.`);
const month = () => {
  const d = new Date(Date.now() + 5 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** The month's plan on the dashboard: overall, by direction, and the agents furthest behind */
export default function PlanSummary() {
  const [r, setR] = useState<Report | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    api.get('/plans/report', { params: { month: month() } }).then((res) => setR(res.data)).catch(() => setR(null));
  }, []);
  if (!r || r.empty) return null;
  const expected = r.days.total ? (r.days.done / r.days.total) * 100 : 0;
  const color = (p: number | null) => (p === null ? 'bg-[#c4c7c5]' : p >= expected * 0.95 ? 'bg-emerald-500' : p >= expected * 0.8 ? 'bg-amber-400' : 'bg-rose-500');
  const text = (p: number | null) => (p === null ? 'text-[#6a6a65]' : p >= expected * 0.95 ? 'text-emerald-700' : p >= expected * 0.8 ? 'text-amber-700' : 'text-rose-700');
  const behind = r.directions
    .flatMap((d) => d.supervisors.flatMap((s) => s.people))
    .filter((p) => p.plan > 0 && p.percent !== null)
    .sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0))
    .slice(0, 5);

  return (
    <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#1d1d1f] flex items-center gap-2"><Target className="w-4 h-4 text-[#0b57d0]" /> План и выполнение</h3>
          <p className="text-[11px] text-[#86868b]">Прошло {r.days.done} из {r.days.total} рабочих дней — к этому дню ожидается {expected.toFixed(0)}% плана</p>
        </div>
        <button onClick={() => navigate('/plans')} className="text-xs font-bold text-[#0b57d0] flex items-center">Подробно <ChevronRight className="w-4 h-4" /></button>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-1 mb-4">
        <div>
          <span className={`text-2xl font-extrabold ${text(r.percent ?? null)}`}>{r.percent?.toFixed(1) ?? '—'}%</span>
          <span className="text-xs text-[#6a6a65] ml-2">{money(r.fact ?? 0)} из {money(r.plan ?? 0)}</span>
        </div>
        <div className="text-xs text-[#6a6a65]">прогноз <b className="text-[#1d1d1f]">{money(r.forecast ?? 0)}</b></div>
        {!!r.perDay && <div className="text-xs text-[#6a6a65]">нужно в день <b className="text-[#1d1d1f]">{money(r.perDay)}</b></div>}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2">
          {r.directions.map((d) => (
            <div key={d.name} className="text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="truncate text-[#1d1d1f]">{d.name}</span>
                <span className="font-mono whitespace-nowrap"><b className={text(d.percent)}>{d.percent?.toFixed(0) ?? '—'}%</b> · {money(d.fact)} / {money(d.plan)}</span>
              </div>
              <div className="relative h-1.5 bg-[#eef0f3] rounded-full overflow-hidden mt-0.5">
                <div className={`absolute inset-y-0 left-0 ${color(d.percent)}`} style={{ width: `${Math.min(100, d.percent ?? 0)}%` }} />
                <div className="absolute inset-y-0 w-0.5 bg-[#1d1d1f]/50" style={{ left: `${Math.min(100, expected)}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#86868b] mb-1.5">Больше всех отстают</p>
          <div className="space-y-1.5">
            {behind.map((p) => (
              <div key={p.name} className="flex justify-between gap-2 text-[11px]">
                <span className="truncate text-[#1d1d1f]">{p.name}</span>
                <span className="font-mono whitespace-nowrap"><b className={text(p.percent)}>{p.percent?.toFixed(0)}%</b> · нужно {money(p.perDay)}/день</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
