import { useMemo, useState } from 'react';
import { Area, Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useChartTheme, compact, axisMoney, dayLabel, WEEKDAYS } from './chartTheme';

export interface TrendPoint {
  date: string;
  sales: number;
  previous: number | null;
  workdays: number;
  partial: boolean;
}

type Mode = 'cumulative' | 'bars';

/**
 * Sales over the period against the comparison: running totals (the default: where we stand) or each day/week/month
 * as a bar. The comparison faces the same working days, so a Sunday is never set against a working day; days whose
 * figures are not final yet (the day under way, or a sync behind) are drawn dashed and pale.
 */
export default function SalesTrend({
  data,
  granularity,
  totals,
}: {
  data: TrendPoint[];
  granularity: 'day' | 'week' | 'month';
  /** the compared totals (complete days) and their dates, for the legend */
  totals: { current: number; previous: number; currentTo: string; previousFrom: string; previousTo: string };
}) {
  const [mode, setMode] = useState<Mode>('cumulative');
  const t = useChartTheme();

  const rows = useMemo(() => {
    let cur = 0;
    let prev = 0;
    const lastFull = data.reduce((i, d, k) => (d.partial ? i : k), -1);
    return data.map((d, k) => {
      cur += d.sales;
      if (d.previous !== null) prev += d.previous;
      return {
        ...d,
        label: dayLabel(d.date, granularity),
        // running totals: the final days solid, the rest dashed from the last final one
        cumFinal: k <= lastFull ? cur : null,
        cumPartial: k >= lastFull && lastFull >= 0 ? cur : lastFull < 0 ? cur : null,
        // the comparison only over final days: a day still under way is not set against a whole one
        cumPrevious: (lastFull < 0 || k <= lastFull) && data.slice(0, k + 1).some((x) => x.previous !== null) ? prev : null,
        rest: granularity === 'day' && d.workdays === 0,
      };
    });
  }, [data, granularity]);

  if (!rows.length) return null;
  const delta = totals.previous > 0 ? ((totals.current - totals.previous) / totals.previous) * 100 : null;
  const ru = (ymd: string) => ymd.split('-').reverse().slice(0, 2).join('.');

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-[#6a6a65]">
          <span className="flex items-center gap-1.5">
            <span className="w-3.5 h-[3px] rounded-full inline-block" style={{ background: t.current }} />
            Этот период · <b className="text-[#1d1d1f] font-mono">{compact(totals.current)}</b>
            <span className="text-[#86868b]">по {ru(totals.currentTo)}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3.5 inline-block border-t-2 border-dashed" style={{ borderColor: t.previous }} />
            Сравнение · <b className="text-[#1d1d1f] font-mono">{compact(totals.previous)}</b>
            <span className="text-[#86868b]">{ru(totals.previousFrom)}–{ru(totals.previousTo)}</span>
          </span>
          {delta !== null && (
            <span className={`font-bold font-mono ${delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1)}%
            </span>
          )}
        </div>
        <div className="flex bg-[#f4f6fa] rounded-xl p-0.5 text-[11px] font-bold" role="tablist">
          {(['cumulative', 'bars'] as Mode[]).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`px-2.5 py-1 rounded-lg transition-all ${mode === m ? 'bg-white shadow-sm text-[#0b57d0]' : 'text-[#6a6a65] hover:text-[#1d1d1f]'}`}
            >
              {m === 'cumulative' ? 'Нарастающим итогом' : granularity === 'day' ? 'По дням' : granularity === 'week' ? 'По неделям' : 'По месяцам'}
            </button>
          ))}
        </div>
      </div>

      <div className="h-64" role="img" aria-label="Продажи за период и сравнение">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={t.current} stopOpacity={0.22} />
                <stop offset="100%" stopColor={t.current} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 4" />
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: t.muted }} tickLine={false} axisLine={{ stroke: t.grid }} interval="preserveStartEnd" minTickGap={14} />
            <YAxis tick={{ fontSize: 10, fill: t.muted }} tickLine={false} axisLine={false} tickFormatter={axisMoney} width={62} />
            <Tooltip
              cursor={mode === 'bars' ? { fill: t.hover } : { stroke: t.muted, strokeDasharray: '3 3' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r: any = payload[0].payload;
                const now = mode === 'cumulative' ? r.cumFinal ?? r.cumPartial : r.sales;
                const before = mode === 'cumulative' ? r.cumPrevious : r.previous;
                const d = before ? ((now - before) / before) * 100 : null;
                return (
                  <div className="bg-white border border-[#e3e3e8] rounded-xl shadow-lg px-3 py-2 text-[11px] min-w-[170px]">
                    <p className="font-bold text-[#1d1d1f] mb-1">
                      {granularity === 'day' ? `${ru(r.date)}, ${WEEKDAYS[new Date(`${r.date}T00:00:00Z`).getUTCDay()]}` : r.label}
                      {r.partial && <span className="ml-1.5 font-normal text-amber-700">· не закрыт</span>}
                    </p>
                    <p className="flex justify-between gap-4"><span className="text-[#6a6a65]">{mode === 'cumulative' ? 'С начала периода' : 'Продажи'}</span><b className="font-mono">{Math.round(now ?? 0).toLocaleString('ru-RU')}</b></p>
                    {before !== null && before !== undefined && (
                      <p className="flex justify-between gap-4"><span className="text-[#6a6a65]">Сравнение</span><span className="font-mono">{Math.round(before).toLocaleString('ru-RU')}</span></p>
                    )}
                    {d !== null && !r.partial && (
                      <p className={`text-right font-bold font-mono ${d >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{d >= 0 ? '+' : ''}{d.toFixed(1)}%</p>
                    )}
                    {r.rest && <p className="text-[#86868b] mt-0.5">Воскресенье — выходной</p>}
                  </div>
                );
              }}
            />
            {mode === 'cumulative' ? (
              <>
                <Area type="monotone" dataKey="cumFinal" stroke={t.current} strokeWidth={2} fill="url(#trendFill)" connectNulls={false} isAnimationActive={t.animate} animationDuration={800} animationEasing="ease-out" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: t.surface }} />
                <Line type="monotone" dataKey="cumPartial" stroke={t.current} strokeWidth={2} strokeDasharray="4 4" strokeOpacity={0.55} dot={false} activeDot={false} isAnimationActive={t.animate} animationDuration={800} />
                <Line type="monotone" dataKey="cumPrevious" stroke={t.previous} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 3 }} isAnimationActive={t.animate} animationDuration={800} />
              </>
            ) : (
              <>
                <Bar dataKey="sales" radius={[4, 4, 0, 0]} isAnimationActive={t.animate} animationDuration={700} animationEasing="ease-out">
                  {rows.map((r) => (
                    <Cell key={r.date} fill={r.rest ? t.rest : t.current} fillOpacity={r.partial ? 0.4 : 1} />
                  ))}
                </Bar>
                <Line type="monotone" dataKey="previous" stroke={t.previous} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2.5, fill: t.previous, strokeWidth: 0 }} connectNulls isAnimationActive={t.animate} animationDuration={700} />
              </>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-[10px] text-[#86868b]">
        Сравнение — те же по счёту рабочие дни (1-й рабочий день месяца с 1-м, неделя — день в день), воскресенья не сравниваются. Бледным и пунктиром — дни, где данные ещё не окончательные.
      </p>
    </div>
  );
}
