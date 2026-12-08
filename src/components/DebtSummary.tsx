import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Wallet } from 'lucide-react';
import api from '../services/api';
import { compact, useChartTheme } from './charts/chartTheme';

export interface DebtOverview {
  limit: number;
  companyLimit: number;
  total: number;
  debtors: number;
  overLimit: number;
  overLimitShare: number;
  overLimitDebtors: number;
  overLimitChange: number | null;
  averageAgeDays: number;
  salesDays: number | null;
  bands: Array<{ from: number; to: number | null; amount: number; share: number }>;
  byAgent: Array<{ agentId: string | null; agent: string; amount: number; clients: number }>;
  byBranch: Array<{ branch: string; amount: number; clients: number; total: number }>;
  notLoaded: string[];
}

/** The age bands from fresh to past the limit: green to red, the last one the one to bring down */
export const BAND_COLORS = ['bg-emerald-500', 'bg-amber-400', 'bg-orange-500', 'bg-rose-600'];
/** Days overdue, counted from the due date: the first band holds what is not due yet too */
export const bandLabel = (b: { from: number; to: number | null }) => (b.to === null ? `${b.from - 1}+ дн.` : b.from === 0 ? `до ${b.to} дн.` : `${b.from}–${b.to} дн.`);

/**
 * Receivables on the dashboard, at a glance: how much is past the company's limit on a debt's age (the number to
 * bring down), how it moved in a week, the age bands, and the three agents who hold most of it. The debtors one by
 * one are on the receivables page.
 */
export default function DebtSummary({ data, branchId, sectorId }: { data?: DebtOverview | null; branchId?: string | null; sectorId?: string | null }) {
  const [own, setD] = useState<DebtOverview | null>(null);
  const d = data !== undefined ? data : own;
  const navigate = useNavigate();
  const t = useChartTheme();
  const [grown, setGrown] = useState(!t.animate);
  useEffect(() => {
    if (data !== undefined) return;
    const params: Record<string, string> = { list: '0' };
    if (branchId) params.branchId = branchId;
    if (sectorId) params.sectorId = sectorId;
    api.get('/clients/debt-overview', { params }).then((res) => setD(res.data)).catch(() => setD(null));
  }, [branchId, sectorId, data !== undefined]);
  useEffect(() => {
    if (!d || !t.animate) return;
    setGrown(false);
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setGrown(true)));
    return () => cancelAnimationFrame(id);
  }, [d, t.animate]);
  if (!d) return null;

  const change = d.overLimitChange;
  return (
    <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm space-y-4 h-full">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-2"><Wallet className="w-4 h-4 text-[#0b57d0]" /> Дебиторка</h3>
        <Link to="/debts" className="text-xs font-bold text-[#0b57d0] flex items-center">Подробно <ChevronRight className="w-4 h-4" /></Link>
      </div>

      {d.total <= 0 ? (
        <p className="text-xs text-[#86868b] italic py-4">Долгов в выбранном срезе нет.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#86868b]">Просрочено больше {d.limit} дней — цель снизить</div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-extrabold text-rose-700">{compact(d.overLimit)}</span>
                <span className="text-xs text-[#6a6a65]">{d.overLimitShare}% долга · {d.overLimitDebtors} клиентов</span>
              </div>
              <div className="text-[11px] mt-0.5">
                {change === null ? (
                  <span className="text-[#86868b]">изменение за неделю появится через неделю наблюдений</span>
                ) : (
                  <span className={`font-bold ${change > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {change > 0 ? '▲ вырос' : change < 0 ? '▼ снизился' : '= не изменился'} {change !== 0 ? `на ${compact(Math.abs(change))}` : ''} за неделю
                  </span>
                )}
              </div>
            </div>
            <div className="text-xs text-[#6a6a65] space-y-0.5">
              <div>Весь долг <b className="text-[#1d1d1f] font-mono">{compact(d.total)}</b> · {d.debtors.toLocaleString('ru-RU')} клиентов</div>
              <div>
                Средний возраст <b className="text-[#1d1d1f]">{d.averageAgeDays} дн.</b>
                {d.salesDays !== null && <> · долг = <b className="text-[#1d1d1f]">{d.salesDays} дн.</b> продаж</>}
              </div>
            </div>
          </div>

          <div>
            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#f1f3f4] gap-[2px]">
              {d.bands.map((b, i) => (
                <div
                  key={i}
                  className={`${BAND_COLORS[i]} first:rounded-l-full last:rounded-r-full`}
                  style={{ width: grown ? `${b.share}%` : 0, transition: t.animate ? `width 700ms cubic-bezier(.2,.8,.2,1) ${i * 80}ms` : undefined }}
                  title={`${bandLabel(b)}: ${Math.round(b.amount).toLocaleString('ru-RU')} TJS`}
                />
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2 mt-1.5 text-[10px]">
              {d.bands.map((b, i) => (
                <div key={i} className={i === 3 ? 'text-rose-700 font-bold' : 'text-[#6a6a65]'}>
                  <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle ${BAND_COLORS[i]}`} />
                  {bandLabel(b)} <span className="font-mono">{b.share}%</span>
                </div>
              ))}
            </div>
          </div>

          {d.byAgent.length > 0 && (
            <div className="pt-3 border-t border-[#e3e3e8]/60">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#86868b] mb-1.5">У кого больше всего просрочки больше {d.limit} дней</p>
              <div className="space-y-1.5">
                {d.byAgent.slice(0, 3).map((a) => (
                  <button
                    key={a.agent}
                    onClick={() => navigate(`/debts${a.agentId ? `?agentId=${a.agentId}` : ''}`)}
                    className="w-full flex justify-between gap-2 text-[11px] hover:text-[#0b57d0] text-left"
                  >
                    <span className="truncate text-[#1d1d1f]">{a.agent}</span>
                    <span className="font-mono whitespace-nowrap"><b className="text-rose-700">{compact(a.amount)}</b> · {a.clients} кл.</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {d.notLoaded.length > 0 && (
            <p className="text-[10px] text-amber-700">Без {d.notLoaded.join(', ')}: Smartup не даёт доступ к их долгам.</p>
          )}
        </>
      )}
    </div>
  );
}
