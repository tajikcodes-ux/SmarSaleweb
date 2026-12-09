import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { useScope } from '../context/ScopeContext';
import { can } from '../utils/permissions';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Download, FileSpreadsheet, Loader2, Settings2, Target, Upload, X } from 'lucide-react';

interface Pace { plan: number; fact: number; percent: number | null; forecast: number; perDay: number }
interface Group { id: string; name: string; plan: number; fact: number; percent: number | null }
interface PersonRow extends Pace { name: string; userId: string | null; position: string | null; groups: Group[] }
interface SupervisorRow extends Pace { name: string; userId: string | null; people: PersonRow[] }
interface DirectionRow extends Pace { name: string; region: string; supervisors: SupervisorRow[] }
interface Report extends Partial<Pace> {
  scoped?: boolean;
  loaded?: boolean;
  month: string;
  empty: boolean;
  days: { total: number; done: number; left: number };
  coverage: { stale: boolean; through: string };
  directions: DirectionRow[];
  regions?: Array<Pace & { name: string }>;
}
interface Preview {
  month: string; region: string; regions: Array<{ region: string; amount: number }>; sheet: string; akbRows: number; akbInTotals: number; monthLabel: string; lines: number; total: number; fileTotal: number | null; sumsAgree: boolean;
  directions: string[]; people: Array<{ name: string; userId: string | null; userName: string | null }>; unmatched: string[];
  brands: Array<{ name: string; known: boolean; categories: string[] }>; brandsWithoutProducts: string[]; replaces: number;
}

const MONTH_NAMES = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const monthLabel = (m: string) => `${MONTH_NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const money = (v: number | null | undefined) => (v === null || v === undefined ? '—' : Math.round(v).toLocaleString('ru-RU'));
const currentMonth = () => {
  const d = new Date(Date.now() + 5 * 3_600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const shift = (m: string, by: number) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** How a share of the plan stands against the share of the month gone: on track, behind, far behind */
function tone(percent: number | null, expected: number) {
  if (percent === null) return { bar: 'bg-[#c4c7c5]', text: 'text-[#6a6a65]' };
  if (percent >= expected * 0.95) return { bar: 'bg-emerald-500', text: 'text-emerald-700' };
  if (percent >= expected * 0.8) return { bar: 'bg-amber-400', text: 'text-amber-700' };
  return { bar: 'bg-rose-500', text: 'text-rose-700' };
}

function Bar({ percent, expected }: { percent: number | null; expected: number }) {
  const t = tone(percent, expected);
  return (
    <div className="relative h-1.5 w-24 bg-[#eef0f3] rounded-full overflow-hidden" title={`Ожидается к этому дню: ${expected.toFixed(0)}%`}>
      <div className={`absolute inset-y-0 left-0 ${t.bar}`} style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }} />
      <div className="absolute inset-y-0 w-0.5 bg-[#1d1d1f]/50" style={{ left: `${Math.min(100, expected)}%` }} />
    </div>
  );
}

function Cells({ row, expected, bold }: { row: Pace; expected: number; bold?: boolean }) {
  const t = tone(row.percent, expected);
  return (
    <>
      <td className={`p-2 text-right font-mono ${bold ? 'font-bold' : ''}`}>{money(row.plan)}</td>
      <td className={`p-2 text-right font-mono ${bold ? 'font-bold' : ''}`}>{money(row.fact)}</td>
      <td className="p-2">
        <div className="flex items-center gap-2 justify-end">
          <span className={`font-mono text-xs font-bold ${t.text}`}>{row.percent === null ? '—' : `${row.percent.toFixed(1)}%`}</span>
          <Bar percent={row.percent} expected={expected} />
        </div>
      </td>
      <td className="p-2 text-right font-mono text-[#6a6a65]">{money(row.forecast)}</td>
      <td className="p-2 text-right font-mono text-[#6a6a65]">{row.perDay ? money(row.perDay) : '—'}</td>
    </>
  );
}

export default function Plans() {
  const [month, setMonth] = useState(currentMonth());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showGroups, setShowGroups] = useState(false);
  const canPlan = can('reports', 'plan');
  const canExport = can('reports', 'export');
  const { selectedBranchId, selectedBrandId, selectedZone, selectedBranchName, selectedBrandName, selectedZoneName } = useScope();
  const params: Record<string, string> = { month };
  if (selectedBranchId) params.branchId = selectedBranchId;
  if (selectedBrandId) params.brandId = selectedBrandId;
  if (selectedZone) params.sectorId = selectedZone;
  const scopeTags = [
    selectedBranchId ? `Филиал: ${selectedBranchName}` : null,
    selectedBrandId ? `Бренд: ${selectedBrandName}` : null,
    selectedZone ? `Зона: ${selectedZoneName}` : null,
  ].filter(Boolean) as string[];

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/plans/report', { params })
      .then((res) => setReport(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Не удалось загрузить план'))
      .finally(() => setLoading(false));
  };
  useEffect(load, [month, selectedBranchId, selectedBrandId, selectedZone]);

  const expected = report && report.days.total ? (report.days.done / report.days.total) * 100 : 0;
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));

  const download = async () => {
    const res = await api.get('/plans/export.xlsx', { params, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `План-факт ${monthLabel(month)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#1d1d1f] flex items-center gap-2"><Target className="w-5 h-5 text-[#0b57d0]" /> План и выполнение</h1>
          <p className="text-xs text-[#86868b] mt-1 max-w-2xl">
            План — как его ставит аналитик: по направлениям, супервайзерам, агентам и брендам. Факт — чистые продажи (продажи минус возвраты) агента
            по документам Smartup в брендах его плана, обновляется сам каждые 5 минут.
          </p>
          {scopeTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {scopeTags.map((tag) => (
                <span key={tag} className="px-2 py-0.5 rounded-full bg-[#e8f0fe] text-[#0b57d0] text-[11px] font-bold">{tag}</span>
              ))}
              <span className="text-[11px] text-[#86868b] self-center">— план и факт людей и брендов этого среза</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-[#e3e3e8] rounded-xl overflow-hidden">
            <button onClick={() => setMonth(shift(month, -1))} className="px-3 py-2 hover:bg-[#f8f9fa] text-sm">‹</button>
            <span className="px-3 py-2 text-sm font-bold capitalize min-w-[130px] text-center">{monthLabel(month)}</span>
            <button onClick={() => setMonth(shift(month, 1))} className="px-3 py-2 hover:bg-[#f8f9fa] text-sm">›</button>
          </div>
          {canPlan && <UploadPlan month={month} onDone={load} />}
          {canExport && report && !report.empty && (
            <button onClick={download} className="px-3 py-2 border border-[#e3e3e8] hover:bg-[#f8f9fa] rounded-xl text-xs font-bold flex items-center gap-1.5">
              <Download className="w-4 h-4" /> Excel
            </button>
          )}
          <button onClick={() => setShowGroups(true)} className="px-3 py-2 border border-[#e3e3e8] hover:bg-[#f8f9fa] rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Settings2 className="w-4 h-4" /> Бренды плана
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}
      {loading && !report && <div className="flex justify-center p-10"><Loader2 className="w-6 h-6 animate-spin text-[#0b57d0]" /></div>}

      {report && report.coverage.stale && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl border text-xs bg-rose-50 border-rose-200 text-rose-800">
          <AlertTriangle className="w-4 h-4" /> Заказы из Smartup не обновляются с {new Date(report.coverage.through).toLocaleString('ru-RU')}: факт за последние часы неполный.
        </div>
      )}

      {report?.empty && report.scoped && report.loaded && (
        <div className="bg-white border border-dashed border-[#c4c7c5] p-10 rounded-2xl text-center space-y-2">
          <FileSpreadsheet className="w-8 h-8 text-[#86868b] mx-auto" />
          <p className="font-bold text-[#1d1d1f]">В плане на {monthLabel(month)} нет людей и брендов выбранного среза</p>
          <p className="text-xs text-[#86868b]">Сбросьте филиал, бренд или зону в шапке, чтобы увидеть весь план.</p>
        </div>
      )}

      {report?.empty && !(report.scoped && report.loaded) && (
        <div className="bg-white border border-dashed border-[#c4c7c5] p-10 rounded-2xl text-center space-y-2">
          <FileSpreadsheet className="w-8 h-8 text-[#86868b] mx-auto" />
          <p className="font-bold text-[#1d1d1f]">План на {monthLabel(month)} ещё не загружен</p>
          <p className="text-xs text-[#86868b]">Загрузите файл плана аналитика в его обычном виде: «Направление, Должность, ФИО, БРЕНДЫ» и колонки по месяцам.</p>
        </div>
      )}

      {report && !report.empty && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              ['План', money(report.plan)],
              ['Факт', money(report.fact)],
              ['Выполнение', report.percent === null || report.percent === undefined ? '—' : `${report.percent.toFixed(1)}%`],
              ['Прогноз на конец месяца', money(report.forecast)],
              ['Нужно в день до плана', report.perDay ? money(report.perDay) : '—'],
            ].map(([label, value], i) => (
              <div key={label} className="bg-white border border-[#e3e3e8] p-4 rounded-2xl shadow-sm">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#86868b]">{label}</div>
                <div className={`text-xl font-extrabold mt-1 ${i === 2 ? tone(report.percent ?? null, expected).text : 'text-[#1d1d1f]'}`}>{value}</div>
                {i === 2 && <div className="text-[10px] text-[#86868b] mt-0.5">прошло {report.days.done} из {report.days.total} рабочих дней · ожидается {expected.toFixed(0)}%</div>}
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#e3e3e8] rounded-2xl shadow-sm overflow-x-auto">
            <table className="w-full text-xs min-w-[820px]">
              <thead className="text-[10px] uppercase tracking-wider text-[#86868b] border-b border-[#e3e3e8]">
                <tr>
                  <th className="text-left p-2 pl-4">Направление / супервайзер / агент / бренд</th>
                  <th className="text-right p-2">План</th>
                  <th className="text-right p-2">Факт</th>
                  <th className="text-right p-2">Выполнение</th>
                  <th className="text-right p-2">Прогноз</th>
                  <th className="text-right p-2 pr-4">Нужно в день</th>
                </tr>
              </thead>
              <tbody>
                {report.directions.map((d, di) => {
                  const dk = `${d.region}|${d.name}`;
                  const many = (report.regions?.length ?? 0) > 1;
                  const region = many && (di === 0 || report.directions[di - 1].region !== d.region) ? report.regions!.find((r) => r.name === d.region) : null;
                  if (many && open[`region|${d.region}`] === false && !region) return null;
                  return (
                    <Fragment key={dk}>
                      {region && (
                        <tr className="bg-[#e8f0fe] border-t-2 border-[#c6dafc] cursor-pointer" onClick={() => toggle(`region|${d.region}`)}>
                          <td className="p-2 pl-3 font-black text-[#0b57d0] uppercase tracking-wide">
                            <span className="inline-flex items-center gap-1">{open[`region|${d.region}`] === false ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}{region.name || 'Без региона'}</span>
                          </td>
                          <Cells row={region} expected={expected} bold />
                        </tr>
                      )}
                      {!(many && open[`region|${d.region}`] === false) && (<>
                      <tr className="bg-[#f4f7fc] border-t border-[#e3e3e8] cursor-pointer" onClick={() => toggle(dk)}>
                        <td className={`p-2 font-extrabold text-[#1d1d1f] ${(report.regions?.length ?? 0) > 1 ? 'pl-6' : 'pl-3'}`}>
                          <span className="inline-flex items-center gap-1">{open[dk] === false ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}{d.name}</span>
                        </td>
                        <Cells row={d} expected={expected} bold />
                      </tr>
                      {open[dk] !== false && d.supervisors.map((s) => {
                        const sk = `${dk}|${s.name}`;
                        return (
                          <Fragment key={sk}>
                            <tr className="border-t border-[#eef0f3] cursor-pointer hover:bg-[#fafbfc]" onClick={() => toggle(sk)}>
                              <td className="p-2 pl-8 font-bold text-[#1d1d1f]">
                                <span className="inline-flex items-center gap-1">{open[sk] === false ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}{s.name}</span>
                                <span className="ml-2 text-[10px] font-normal text-[#86868b]">супервайзер</span>
                              </td>
                              <Cells row={s} expected={expected} bold />
                            </tr>
                            {open[sk] !== false && s.people.map((p) => {
                              const pk = `${sk}|${p.name}`;
                              return (
                                <Fragment key={pk}>
                                  <tr className="border-t border-[#f2f3f5] cursor-pointer hover:bg-[#fafbfc]" onClick={() => toggle(pk)}>
                                    <td className="p-2 pl-14 text-[#1d1d1f]">
                                      <span className="inline-flex items-center gap-1">{open[pk] ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{p.name}</span>
                                      {!p.userId && <span className="ml-2 text-[10px] text-amber-700" title="Нет сотрудника SmartSale с этим именем: факт ищется по имени в документах Smartup">не сопоставлен</span>}
                                    </td>
                                    <Cells row={p} expected={expected} />
                                  </tr>
                                  {open[pk] && p.groups.map((g) => (
                                    <tr key={`${pk}|${g.id}`} className="text-[#6a6a65]">
                                      <td className="p-1.5 pl-20">{g.name}</td>
                                      <td className="p-1.5 text-right font-mono">{money(g.plan)}</td>
                                      <td className="p-1.5 text-right font-mono">{money(g.fact)}</td>
                                      <td className="p-1.5 text-right">
                                        <span className={`font-mono font-bold ${tone(g.percent, expected).text}`}>{g.percent === null ? '—' : `${g.percent.toFixed(0)}%`}</span>
                                      </td>
                                      <td colSpan={2} />
                                    </tr>
                                  ))}
                                </Fragment>
                              );
                            })}
                          </Fragment>
                        );
                      })}
                      </>)}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {showGroups && <GroupsEditor canEdit={canPlan} onClose={() => { setShowGroups(false); load(); }} />}
    </div>
  );
}

/** The analyst's file: checked first (who was found, which brands have products), then loaded */
function UploadPlan({ month, onDone }: { month: string; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [users, setUsers] = useState<Array<{ id: string; name: string }>>([]);
  const [people, setPeople] = useState<Record<string, string | null>>({});
  const [region, setRegion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = (url: string, extra: Record<string, string> = {}) => {
    const fd = new FormData();
    fd.append('file', file!);
    fd.append('month', month);
    if (region.trim()) fd.append('region', region.trim());
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    return api.post(url, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  };

  useEffect(() => {
    if (!file) return;
    setBusy(true);
    setError('');
    Promise.all([send('/plans/import/preview'), api.get('/users').catch(() => ({ data: [] }))])
      .then(([p, u]) => {
        setPreview(p.data);
        setRegion(p.data.region);
        setPeople(Object.fromEntries(p.data.people.map((x: any) => [x.name, x.userId])));
        const list = Array.isArray(u.data) ? u.data : u.data?.items ?? [];
        setUsers(list.map((x: any) => ({ id: x.id, name: `${x.lastName ?? ''} ${x.firstName ?? ''}`.trim() })).sort((a: any, b: any) => a.name.localeCompare(b.name, 'ru')));
      })
      .catch((err) => setError(err.response?.data?.message || 'Не удалось прочитать файл'))
      .finally(() => setBusy(false));
  }, [file]);

  // another region: what it would replace
  const recheck = () => {
    if (!file || !preview || region.trim() === preview.region) return;
    send('/plans/import/preview').then((p) => setPreview(p.data)).catch(() => undefined);
  };
  const close = () => {
    setFile(null);
    setPreview(null);
    setRegion('');
    setError('');
    if (input.current) input.current.value = '';
  };
  const apply = async () => {
    setBusy(true);
    try {
      await send('/plans/import', { people: JSON.stringify(people) });
      close();
      onDone();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Не удалось загрузить план');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button onClick={() => input.current?.click()} className="px-3 py-2 bg-[#0b57d0] hover:bg-[#0a4bb3] text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
        <Upload className="w-4 h-4" /> Загрузить план
      </button>
      {file && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4" onClick={close}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[88vh] overflow-y-auto p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-extrabold text-[#1d1d1f]">План на {monthLabel(month)}</h3>
                <p className="text-xs text-[#86868b]">{file.name}</p>
              </div>
              <button onClick={close}><X className="w-5 h-5 text-[#86868b]" /></button>
            </div>
            {busy && !preview && <div className="flex justify-center p-6"><Loader2 className="w-6 h-6 animate-spin text-[#0b57d0]" /></div>}
            {error && <p className="text-sm text-rose-600">{error}</p>}
            {preview && (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#1d1d1f]">Регион</span>
                  <input
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    onBlur={recheck}
                    className="bg-[#f8f9fa] border border-[#e3e3e8] rounded-lg p-1.5 text-xs font-bold w-44"
                  />
                  <span className="text-[#86868b]">
                    {preview.replaces ? `заменит план этого региона (${preview.replaces} строк)` : 'новый регион'}
                    {preview.regions.filter((r) => r.region !== preview.region).length > 0 &&
                      ` · уже загружены: ${preview.regions.filter((r) => r.region !== preview.region).map((r) => r.region || 'без региона').join(', ')} — их не тронет`}
                  </span>
                </div>
                <div className={`p-3 rounded-xl border text-xs ${preview.sumsAgree ? 'bg-emerald-50 border-emerald-100 text-emerald-800' : 'bg-rose-50 border-rose-100 text-rose-800'}`}>
                  <p className="font-bold flex items-center gap-1.5">
                    {preview.sumsAgree ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                    Лист «{preview.sheet}», колонка «{preview.monthLabel}»: {preview.lines} строк, {money(preview.total)} TJS
                  </p>
                  <p className="mt-0.5">
                    {preview.fileTotal !== null ? (preview.sumsAgree ? `Совпадает с итогом файла (${money(preview.fileTotal)}${preview.akbInTotals ? `, в нём ${money(preview.akbInTotals)} — это АКБ, а не деньги` : ''}).` : `Итог файла ${money(preview.fileTotal)} — не совпадает, проверьте файл.`) : 'Итога в файле нет — проверьте сумму.'}{' '}
                    {preview.akbRows > 0 && `Строки «АКБ» (${preview.akbRows}) — план по клиентам, в денежный план не входят.`}{' '}
                    Направлений: {preview.directions.length}.
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold text-[#1d1d1f] mb-1.5">Люди плана: найдено {preview.people.length - preview.unmatched.length} из {preview.people.length}</p>
                  <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
                    {preview.people.map((p) => (
                      <div key={p.name} className="flex items-center justify-between gap-2 text-xs">
                        <span className={p.userId ? 'text-[#1d1d1f]' : 'text-amber-700 font-bold'}>{p.name}</span>
                        <select
                          value={people[p.name] ?? ''}
                          onChange={(e) => setPeople({ ...people, [p.name]: e.target.value || null })}
                          className="bg-[#f8f9fa] border border-[#e3e3e8] rounded-lg p-1 text-xs max-w-[55%]"
                        >
                          <option value="">— не сопоставлять (факт по имени в Smartup) —</option>
                          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
                {preview.brandsWithoutProducts.length > 0 && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                    У брендов {preview.brandsWithoutProducts.map((b) => `«${b}»`).join(', ')} не нашлось групп товаров: факт по ним будет 0, пока не укажете группы в «Бренды плана».
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button onClick={close} className="px-4 py-2 border border-[#e3e3e8] rounded-xl text-xs font-bold">Отмена</button>
                  <button onClick={apply} disabled={busy} className="px-4 py-2 bg-[#0b57d0] text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-1.5">
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Загрузить план
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Which product groups each brand of the plan counts */
function GroupsEditor({ canEdit, onClose }: { canEdit: boolean; onClose: () => void }) {
  const [data, setData] = useState<{ groups: Array<{ id: string; name: string; categoryNames: string[] }>; categories: string[] } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  useEffect(() => {
    api.get('/plans/groups').then((res) => setData(res.data));
  }, []);
  const save = async (id: string, categoryNames: string[]) => {
    const res = await api.put(`/plans/groups/${id}`, { categoryNames });
    setData((d) => d && { ...d, groups: d.groups.map((g) => (g.id === id ? res.data : g)) });
  };
  const visible = useMemo(() => (data?.categories ?? []).filter((c) => c.toLowerCase().includes(filter.toLowerCase())), [data, filter]);
  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[88vh] overflow-y-auto p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start">
          <div>
            <h3 className="font-extrabold text-[#1d1d1f]">Бренды плана</h3>
            <p className="text-xs text-[#86868b]">Продажи каких групп товаров считаются в факт бренда. Подобраны по названию при загрузке плана.</p>
          </div>
          <button onClick={onClose}><X className="w-5 h-5 text-[#86868b]" /></button>
        </div>
        {!data && <Loader2 className="w-5 h-5 animate-spin text-[#0b57d0]" />}
        {data?.groups.length === 0 && <p className="text-xs text-[#86868b]">Появятся после первой загрузки плана.</p>}
        <div className="divide-y divide-[#eef0f3]">
          {data?.groups.map((g) => (
            <div key={g.id} className="py-2 text-xs">
              <div className="flex items-start justify-between gap-3">
                <span className="font-bold text-[#1d1d1f] min-w-[180px]">{g.name}</span>
                <span className={`flex-1 ${g.categoryNames.length ? 'text-[#6a6a65]' : 'text-rose-600 font-bold'}`}>{g.categoryNames.length ? g.categoryNames.join(' · ') : 'нет групп товаров: факт 0'}</span>
                {canEdit && <button onClick={() => { setEditing(editing === g.id ? null : g.id); setFilter(''); }} className="text-[#0b57d0] font-bold">{editing === g.id ? 'Готово' : 'Изменить'}</button>}
              </div>
              {editing === g.id && (
                <div className="mt-2 p-2 bg-[#f8f9fa] rounded-xl space-y-2">
                  <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Поиск группы товаров" className="w-full border border-[#e3e3e8] rounded-lg p-1.5" />
                  <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {visible.map((c) => {
                      const on = g.categoryNames.includes(c);
                      return (
                        <label key={c} className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={on} onChange={() => save(g.id, on ? g.categoryNames.filter((x) => x !== c) : [...g.categoryNames, c])} />
                          {c}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
