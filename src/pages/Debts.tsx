import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Download, Loader2, Search, Wallet, X } from 'lucide-react';
import api from '../services/api';
import { can } from '../utils/permissions';
import { useScope } from '../context/ScopeContext';
import { BAND_COLORS, bandLabel, DebtOverview } from '../components/DebtSummary';
import { compact } from '../components/charts/chartTheme';

interface Debtor {
  id: string;
  name: string;
  phone: string | null;
  branch: string | null;
  agentId: string | null;
  agent: string | null;
  debt: number;
  overLimit: number;
  ageDays: number;
  overdueDays: number;
  lastPaymentAt: string | null;
  lastPaymentAmount: number | null;
  lastOrderAt: string | null;
  dormant: boolean;
  risk: number;
}
type Sort = 'risk' | 'overLimit' | 'debt' | 'overdue';

const money = (v: number) => Math.round(v).toLocaleString('ru-RU');
const daysAgo = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)) : null);
const when = (iso: string | null) => {
  const d = daysAgo(iso);
  if (d === null) return '—';
  return d === 0 ? 'сегодня' : d === 1 ? 'вчера' : `${d} дн. назад`;
};

/**
 * Receivables one by one: who owes past the limit, who holds it, and who has stopped both paying and buying. The
 * limit is the company's (set in its settings) unless another is typed in here to look at.
 */
export default function Debts() {
  const { selectedBranchId, selectedZone } = useScope();
  const [search, setSearch] = useSearchParams();
  const [data, setData] = useState<(DebtOverview & { clients: Debtor[] }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [limitInput, setLimitInput] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('risk');
  const [onlyOver, setOnlyOver] = useState(true);
  const [onlyDormant, setOnlyDormant] = useState(false);
  const [shown, setShown] = useState(100);
  const limit = search.get('limit') ?? '';
  const agentId = search.get('agentId') ?? '';

  const params = useMemo(() => {
    const p: Record<string, string> = {};
    if (limit) p.limit = limit;
    if (agentId) p.agentId = agentId;
    if (selectedBranchId) p.branchId = selectedBranchId;
    if (selectedZone) p.sectorId = selectedZone;
    return p;
  }, [limit, agentId, selectedBranchId, selectedZone]);

  useEffect(() => {
    setLoading(true);
    api.get('/clients/debt-overview', { params })
      .then((res) => {
        setData(res.data);
        setLimitInput(String(res.data.limit));
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
    setShown(100);
  }, [params]);

  const setParam = (k: string, v: string | null) => {
    const q = new URLSearchParams(search);
    if (v) q.set(k, v);
    else q.delete(k);
    setSearch(q, { replace: true });
  };

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = data.clients.filter((c) => (!onlyOver || c.overLimit > 0) && (!onlyDormant || c.dormant) && (!q || `${c.name} ${c.agent ?? ''} ${c.phone ?? ''}`.toLowerCase().includes(q)));
    const key: Record<Sort, (c: Debtor) => number> = { risk: (c) => c.risk, overLimit: (c) => c.overLimit, debt: (c) => c.debt, overdue: (c) => c.overdueDays };
    return [...list].sort((a, b) => key[sort](b) - key[sort](a));
  }, [data, query, sort, onlyOver, onlyDormant]);

  const exportXlsx = async () => {
    const res = await api.get('/clients/debt-overview.xlsx', { params, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Должники старше ${data?.limit ?? ''} дней.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const agentName = agentId ? data?.byAgent.find((a) => a.agentId === agentId)?.agent ?? data?.clients.find((c) => c.agentId === agentId)?.agent : null;

  return (
    <div className="space-y-5 animate-fadeIn">
      <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#1d1d1f] flex items-center gap-2"><Wallet className="w-5 h-5 text-[#0b57d0]" /> Дебиторка</h1>
          <p className="text-xs text-[#86868b] mt-1 max-w-2xl">
            Долг — как в Smartup, по каждому неоплаченному заказу. Просрочка считается от срока оплаты заказа (для заказов без отсрочки — от дня заказа).
            Цель компании — не допускать просрочки больше {data?.companyLimit ?? '…'} дней (меняется в «Настройках компании»). Здесь можно посмотреть и по другому сроку.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(limitInput);
              setParam('limit', Number.isInteger(n) && n >= 1 && n <= 365 && n !== data?.companyLimit ? String(n) : null);
            }}
            className="flex items-center gap-2 text-xs"
          >
            <span className="text-[#6a6a65]">Просрочка больше</span>
            <input value={limitInput} onChange={(e) => setLimitInput(e.target.value.replace(/\D/g, ''))} className="w-14 bg-[#f8f9fa] border border-[#e3e3e8] rounded-lg p-1.5 text-center font-bold" inputMode="numeric" />
            <span className="text-[#6a6a65]">дней</span>
            <button className="px-3 py-1.5 bg-[#0b57d0] text-white rounded-lg font-bold">Показать</button>
            {limit && <button type="button" onClick={() => setParam('limit', null)} className="text-[#0b57d0] font-bold">как в настройках</button>}
          </form>
          {can('clients', 'export') && (
            <button onClick={exportXlsx} className="px-3 py-2 border border-[#e3e3e8] hover:bg-[#f8f9fa] rounded-xl text-xs font-bold flex items-center gap-1.5"><Download className="w-4 h-4" /> Excel</button>
          )}
        </div>
      </div>

      {loading && !data && <div className="flex justify-center p-10"><Loader2 className="w-6 h-6 animate-spin text-[#0b57d0]" /></div>}

      {data && (
        <>
          {agentName && (
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-[#e8f0fe] text-[#0b57d0] font-bold flex items-center gap-1.5">
                Агент: {agentName}
                <button onClick={() => setParam('agentId', null)}><X className="w-3.5 h-3.5" /></button>
              </span>
            </div>
          )}
          {data.notLoaded.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl border text-xs bg-amber-50 border-amber-200 text-amber-800">
              <AlertTriangle className="w-4 h-4" /> Без филиалов {data.notLoaded.join(', ')}: Smartup не даёт доступ к их долгам.
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              [`Просрочено > ${data.limit} дней`, compact(data.overLimit), `${data.overLimitShare}% долга · ${data.overLimitDebtors} кл.`, 'text-rose-700'],
              ['За неделю', data.overLimitChange === null ? '—' : `${data.overLimitChange > 0 ? '+' : ''}${compact(data.overLimitChange)}`, data.overLimitChange === null ? 'появится через неделю' : 'просрочка больше срока', data.overLimitChange && data.overLimitChange > 0 ? 'text-rose-700' : 'text-emerald-700'],
              ['Весь долг', compact(data.total), `${data.debtors.toLocaleString('ru-RU')} клиентов`, 'text-[#1d1d1f]'],
              ['Средняя просрочка', `${data.averageAgeDays} дн.`, 'по сумме долга', 'text-[#1d1d1f]'],
              ['Долг в днях продаж', data.salesDays === null ? '—' : `${data.salesDays} дн.`, 'весь долг / продажи в день за 30 дн.', 'text-[#1d1d1f]'],
            ].map(([label, value, sub, tone]) => (
              <div key={label} className="bg-white border border-[#e3e3e8] p-4 rounded-2xl shadow-sm">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#86868b]">{label}</div>
                <div className={`text-xl font-extrabold mt-1 ${tone}`}>{value}</div>
                <div className="text-[10px] text-[#86868b] mt-0.5">{sub}</div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm">
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#f1f3f4] gap-[2px]">
              {data.bands.map((b, i) => <div key={i} className={BAND_COLORS[i]} style={{ width: `${b.share}%` }} title={`${bandLabel(b)}: ${money(b.amount)} TJS`} />)}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
              {data.bands.map((b, i) => (
                <div key={i} className="text-xs">
                  <div className={`font-bold ${i === 3 ? 'text-rose-700' : 'text-[#6a6a65]'}`}><span className={`inline-block w-2 h-2 rounded-full mr-1.5 ${BAND_COLORS[i]}`} />{bandLabel(b)}</div>
                  <div className="font-mono text-[#1d1d1f] mt-0.5">{money(b.amount)} <span className="text-[#86868b]">· {b.share}%</span></div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[
              { title: `Агенты: просрочка больше ${data.limit} дней`, rows: data.byAgent.map((a) => ({ key: a.agent, name: a.agent, amount: a.amount, clients: a.clients, onClick: a.agentId ? () => setParam('agentId', a.agentId) : undefined })) },
              { title: `Филиалы: просрочка больше ${data.limit} дней`, rows: data.byBranch.filter((b) => b.amount > 0).map((b) => ({ key: b.branch, name: `${b.branch} · из ${compact(b.total)}`, amount: b.amount, clients: b.clients, onClick: undefined })) },
            ].map((block) => {
              const max = Math.max(1, ...block.rows.map((r) => r.amount));
              return (
                <div key={block.title} className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm">
                  <h3 className="text-sm font-bold text-[#1d1d1f] mb-3">{block.title}</h3>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {block.rows.map((r) => (
                      <button key={r.key} onClick={r.onClick} disabled={!r.onClick} className="block w-full text-left group disabled:cursor-default">
                        <div className="flex justify-between gap-2 text-[11px]">
                          <span className="truncate text-[#1d1d1f] group-enabled:group-hover:text-[#0b57d0]">{r.name}</span>
                          <span className="font-mono whitespace-nowrap"><b className="text-rose-700">{compact(r.amount)}</b> · {r.clients} кл.</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#f1f3f4] mt-1 overflow-hidden"><div className="h-full rounded-full bg-rose-500" style={{ width: `${(r.amount / max) * 100}%` }} /></div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-[#e3e3e8] rounded-2xl shadow-sm">
            <div className="p-4 flex flex-wrap items-center gap-3 border-b border-[#e3e3e8]">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#86868b] absolute left-2.5 top-2" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Клиент, агент, телефон" className="w-full bg-[#f8f9fa] border border-[#e3e3e8] rounded-xl pl-8 p-1.5 text-xs" />
              </div>
              <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={onlyOver} onChange={(e) => setOnlyOver(e.target.checked)} />Только с просрочкой больше {data.limit} дней</label>
              <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={onlyDormant} onChange={(e) => setOnlyDormant(e.target.checked)} />Не платят и не берут товар</label>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="bg-[#f8f9fa] border border-[#e3e3e8] rounded-xl p-1.5 text-xs">
                <option value="risk">Сначала самые рискованные</option>
                <option value="overLimit">По просроченной сумме</option>
                <option value="debt">По всему долгу</option>
                <option value="overdue">По дням просрочки</option>
              </select>
              <span className="text-xs text-[#86868b]">{rows.length.toLocaleString('ru-RU')} клиентов</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[900px]">
                <thead className="text-[10px] uppercase tracking-wider text-[#86868b]">
                  <tr>
                    <th className="text-left p-2 pl-4">Клиент</th>
                    <th className="text-left p-2">Агент</th>
                    <th className="text-right p-2">Долг</th>
                    <th className="text-right p-2">Просрочено &gt; {data.limit} дн.</th>
                    <th className="text-right p-2" title="Дней с момента, когда самая старая неоплаченная часть должна была быть оплачена">Просрочка</th>
                    <th className="text-left p-2">Последняя оплата</th>
                    <th className="text-left p-2 pr-4">Последняя покупка</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f2f3f5]">
                  {rows.slice(0, shown).map((c) => (
                    <tr key={c.id} className="hover:bg-[#fafbfc]">
                      <td className="p-2 pl-4">
                        <div className="font-semibold text-[#1d1d1f]">{c.name}</div>
                        <div className="text-[10px] text-[#86868b]">
                          {c.branch ?? '—'}{c.phone ? ` · ${c.phone}` : ''}
                          {c.dormant && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">не платит и не берёт</span>}
                        </div>
                      </td>
                      <td className="p-2 text-[#6a6a65]">{c.agent ?? '—'}</td>
                      <td className="p-2 text-right font-mono">{money(c.debt)}</td>
                      <td className={`p-2 text-right font-mono ${c.overLimit > 0 ? 'text-rose-700 font-bold' : 'text-[#86868b]'}`}>{c.overLimit > 0 ? money(c.overLimit) : '—'}</td>
                      <td className={`p-2 text-right ${c.overdueDays > data.limit ? 'text-rose-700 font-bold' : ''}`} title={c.ageDays !== c.overdueDays ? `Заказ сделан ${c.ageDays} дн. назад, отсрочка оплаты ${c.ageDays - c.overdueDays} дн.` : undefined}>
                        {c.overdueDays} дн.{c.ageDays !== c.overdueDays && <span className="block text-[10px] font-normal text-[#86868b]">с заказа {c.ageDays}</span>}
                      </td>
                      <td className="p-2">{when(c.lastPaymentAt)}{c.lastPaymentAmount ? <span className="text-[#86868b]"> · {money(c.lastPaymentAmount)}</span> : null}</td>
                      <td className="p-2 pr-4">{when(c.lastOrderAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > shown && (
              <div className="p-3 text-center">
                <button onClick={() => setShown((s) => s + 200)} className="text-xs font-bold text-[#0b57d0]">Показать ещё {Math.min(200, rows.length - shown)}</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
