import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Target } from 'lucide-react';
import api from '../services/api';
import { useScope } from '../context/ScopeContext';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisMoney, useChartTheme, WEEKDAYS } from './charts/chartTheme';

interface Pace { plan: number; fact: number; percent: number | null; forecast: number; perDay: number }
interface Report extends Partial<Pace> {
  empty: boolean;
  scoped?: boolean;
  loaded?: boolean;
  daily?: Array<{ date: string; workday: boolean; fact: number | null; plan: number }>;
  days: { total: number; done: number; left: number };
  regions?: Array<Pace & { name: string }>;
  directions: Array<Pace & { name: string; region?: string; supervisors: Array<Pace & { name: string; people: Array<Pace & { name: string }> }> }>;
}

const money = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(2)} млн` : `${Math.round(v / 1000).toLocaleString('ru-RU')} тыс.`);
const currentMonth = () => {
  const d = new Date(Date.now() + 5 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** The month's plan on the dashboard: overall, by direction, and the agents furthest behind */
export default function PlanSummary({ month = currentMonth() }: { month?: string }) {
  const [r, setR] = useState<Report | null>(null);
  const navigate = useNavigate();
  const t = useChartTheme();
  const { selectedBranchId, selectedBrandId, selectedZone } = useScope();
  useEffect(() => {
    const params: Record<string, string> = { month };
    if (selectedBranchId) params.branchId = selectedBranchId;
    if (selectedBrandId) params.brandId = selectedBrandId;
    if (selectedZone) params.sectorId = selectedZone;
    api.get('/plans/report', { params }).then((res) => setR(res.data)).catch(() => setR(null));
  }, [month, selectedBranchId, selectedBrandId, selectedZone]);
  if (r?.empty && r.scoped && r.loaded) {
    return (
      <div className="bg-white border border-dashed border-[#c4c7c5] p-4 rounded-2xl text-xs text-[#86868b] flex items-center gap-2">
        <Target className="w-4 h-4" /> В плане на этот месяц нет людей и брендов выбранного среза.
      </div>
    );
  }
  if (!r || r.empty) return null;
  const expected = r.days.total ? (r.days.done / r.days.total) * 100 : 0;
  const color = (p: number | null) => (p === null ? 'bg-[#c4c7c5]' : p >= expected * 0.95 ? 'bg-emerald-500' : p >= expected * 0.8 ? 'bg-amber-400' : 'bg-rose-500');
  const text = (p: number | null) => (p === null ? 'text-[#6a6a65]' : p >= expected * 0.95 ? 'text-emerald-700' : p >= expected * 0.8 ? 'text-amber-700' : 'text-rose-700');
  // A person planned in two directions is one person: their plan and fact added up
  const people = new Map<string, { name: string; plan: number; fact: number; perDay: number }>();
  for (const p of r.directions.flatMap((d) => d.supervisors.flatMap((s) => s.people))) {
    const x = people.get(p.name) ?? { name: p.name, plan: 0, fact: 0, perDay: 0 };
    x.plan += p.plan;
    x.fact += p.fact;
    x.perDay += p.perDay;
    people.set(p.name, x);
  }
  const behind = [...people.values()]
    .filter((p) => p.plan > 0)
    .map((p) => ({ ...p, percent: (p.fact / p.plan) * 100 }))
    .sort((a, b) => a.percent - b.percent)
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
      {r.daily && r.daily.length > 0 && (
        <div className="h-40 mb-4" role="img" aria-label="Факт с начала месяца против темпа плана">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={r.daily.map((d) => ({ ...d, day: Number(d.date.slice(8)) }))} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="planFact" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={t.current} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={t.current} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 4" />
              <XAxis dataKey="day" tick={{ fontSize: 10, fill: t.muted }} tickLine={false} axisLine={{ stroke: t.grid }} interval="preserveStartEnd" minTickGap={12} />
              <YAxis tick={{ fontSize: 10, fill: t.muted }} tickLine={false} axisLine={false} tickFormatter={axisMoney} width={62} />
              <Tooltip
                cursor={{ stroke: t.muted, strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d: any = payload[0].payload;
                  const gap = d.fact !== null ? d.fact - d.plan : null;
                  return (
                    <div className="bg-white border border-[#e3e3e8] rounded-xl shadow-lg px-3 py-2 text-[11px] min-w-[170px]">
                      <p className="font-bold text-[#1d1d1f] mb-1">{d.date.split('-').reverse().slice(0, 2).join('.')}, {WEEKDAYS[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}</p>
                      {d.fact !== null && <p className="flex justify-between gap-4"><span className="text-[#6a6a65]">Факт</span><b className="font-mono">{Math.round(d.fact).toLocaleString('ru-RU')}</b></p>}
                      <p className="flex justify-between gap-4"><span className="text-[#6a6a65]">По плану к этому дню</span><span className="font-mono">{Math.round(d.plan).toLocaleString('ru-RU')}</span></p>
                      {gap !== null && <p className={`text-right font-bold font-mono ${gap >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{gap >= 0 ? '+' : ''}{Math.round(gap).toLocaleString('ru-RU')}</p>}
                    </div>
                  );
                }}
              />
              <Line type="linear" dataKey="plan" stroke={t.plan} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={{ r: 3 }} isAnimationActive={t.animate} animationDuration={800} />
              <Area type="monotone" dataKey="fact" stroke={t.current} strokeWidth={2} fill="url(#planFact)" connectNulls={false} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: t.surface }} isAnimationActive={t.animate} animationDuration={900} animationEasing="ease-out" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="flex items-center gap-4 text-[10px] text-[#86868b] -mt-2 mb-3">
        <span className="flex items-center gap-1.5"><span className="w-3.5 h-[3px] rounded-full inline-block" style={{ background: t.current }} />Факт с начала месяца</span>
        <span className="flex items-center gap-1.5"><span className="w-3.5 inline-block border-t-2 border-dashed" style={{ borderColor: t.plan }} />План к этому дню (по рабочим дням)</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2">
          {r.directions.map((d) => (
            <div key={`${d.region}|${d.name}`} className="text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="truncate text-[#1d1d1f]">{(r.regions?.length ?? 0) > 1 && <span className="text-[#86868b]">{d.region} · </span>}{d.name}</span>
                <span className="font-mono whitespace-nowrap"><b className={text(d.percent)}>{d.percent?.toFixed(0) ?? '—'}%</b> · {money(d.fact)} / {money(d.plan)}</span>
              </div>
              <div className="relative h-1.5 bg-[#eef0f3] rounded-full overflow-hidden mt-0.5">
                <div className={`absolute inset-y-0 left-0 ${color(d.percent)}`} style={{ width: `${Math.min(100, Math.max(0, d.percent ?? 0))}%`, transition: t.animate ? 'width 700ms cubic-bezier(.2,.8,.2,1)' : undefined }} />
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
                <span className="font-mono whitespace-nowrap"><b className={text(p.percent)}>{p.fact < 0 ? 'возвратов больше' : `${Math.max(0, p.percent).toFixed(0)}%`}</b> · нужно {money(p.perDay)}/день</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
