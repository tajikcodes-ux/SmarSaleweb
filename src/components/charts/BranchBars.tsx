import { useEffect, useState } from 'react';
import { compact, useChartTheme } from './chartTheme';

interface BranchRow {
  branch: string;
  sales: number;
  returns: number;
}

/**
 * Branches by sales, each with its returns. A branch's returns are judged against the company's own share over the
 * same period, not a fixed number: well above it is marked, so the one that stands out is seen at once.
 */
export default function BranchBars({ data, onPick }: { data: BranchRow[]; onPick?: (branch: string) => void }) {
  const t = useChartTheme();
  const [grown, setGrown] = useState(!t.animate);
  useEffect(() => {
    if (!t.animate) return;
    setGrown(false);
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setGrown(true)));
    return () => cancelAnimationFrame(id);
  }, [data, t.animate]);
  if (data.length < 2) return null;

  const max = Math.max(1, ...data.map((d) => Math.max(d.sales, d.returns)));
  const totalSales = data.reduce((s, d) => s + d.sales, 0);
  const totalReturns = data.reduce((s, d) => s + d.returns, 0);
  const norm = totalSales > 0 ? (totalReturns / totalSales) * 100 : 0;
  const judge = (d: BranchRow) => {
    const share = d.sales > 0 ? (d.returns / d.sales) * 100 : d.returns > 0 ? Infinity : 0;
    if (share === Infinity || (share >= 8 && share >= norm * 1.5)) return { share, tone: 'text-rose-700', mark: 'bg-rose-500' };
    if (share >= 8 && share > norm) return { share, tone: 'text-amber-700', mark: 'bg-amber-400' };
    return { share, tone: 'text-[#6a6a65]', mark: '' };
  };

  return (
    <div>
      <div className="flex items-center gap-4 text-[11px] text-[#6a6a65] mb-3">
        <span className="flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm inline-block" style={{ background: t.current }} />Продажи</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-[3px] rounded-full inline-block bg-rose-400" />Возвраты</span>
        <span className="text-[#86868b]">в среднем по компании возвраты {norm.toFixed(1)}%</span>
      </div>
      <div className="space-y-2.5">
        {data.map((d, i) => {
          const j = judge(d);
          return (
            <button
              key={d.branch}
              onClick={() => onPick?.(d.branch)}
              className="block w-full text-left group"
              title={`${d.branch}: продажи ${Math.round(d.sales).toLocaleString('ru-RU')}, возвраты ${Math.round(d.returns).toLocaleString('ru-RU')} TJS`}
            >
              <div className="flex justify-between gap-2 text-[11px] mb-1">
                <span className="truncate text-[#1d1d1f] font-semibold group-hover:text-[#0b57d0] transition-colors">{d.branch}</span>
                <span className="font-mono whitespace-nowrap text-[#1d1d1f]">
                  {compact(d.sales)}
                  <span className={`ml-2 ${j.tone} ${j.mark ? 'font-bold' : ''}`}>
                    {j.mark && <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle ${j.mark}`} />}
                    {d.sales > 0 && d.returns <= d.sales ? `возвр. ${j.share.toFixed(1)}%` : d.returns > 0 ? `возвратов ${compact(d.returns)} — больше продаж` : '—'}
                  </span>
                </span>
              </div>
              <div className="space-y-[3px]">
                <div className="relative h-2 rounded-full bg-[#f1f3f4] overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ width: grown ? `${(d.sales / max) * 100}%` : 0, background: t.current, transition: t.animate ? `width 700ms cubic-bezier(.2,.8,.2,1) ${i * 60}ms` : undefined }}
                  />
                </div>
                {d.returns > 0 && (
                  <div className="relative h-[3px] rounded-full overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-rose-400"
                      style={{ width: grown ? `${Math.max((d.returns / max) * 100, 0.8)}%` : 0, transition: t.animate ? `width 700ms cubic-bezier(.2,.8,.2,1) ${i * 60 + 150}ms` : undefined }}
                    />
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
