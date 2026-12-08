import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import api from '../services/api';
import { useScope } from '../context/ScopeContext';
import { batteryText, isOnline, lastSeenText } from '../utils/agentPresence';
import SmartupFreshness from '../components/SmartupFreshness';
import SignalsPanel from '../components/SignalsPanel';
import SalesTrend from '../components/charts/SalesTrend';
import BranchBars from '../components/charts/BranchBars';
import PeriodPicker, { Period, Preset, presetRange } from '../components/PeriodPicker';
import { useSearchParams } from 'react-router-dom';
import PlanSummary from '../components/PlanSummary';
import {
  Users,
  ShoppingBag,
  TrendingUp,
  TrendingDown,
  Activity,
  Camera,
  Sun,
  AlertTriangle,
  Clock,
  Wallet,
  RotateCcw,
  Package,
  Trophy,
  Send,
  Target,
  BarChart3,
  Layers,
} from 'lucide-react';

interface PeriodMetrics {
  sales: number;
  orders: number;
  averageCheck: number;
  returns: number;
  returnRate: number;
  payments: number;
  collectionRate: number;
  activeClients: number;
}

interface DashboardSummary {
  today: string;
  canSeeRevenue: boolean;
  scope: { branchId: string | null; branchName: string | null; brandId: string | null; sectorId: string | null; sectorName: string | null };
  okb: number;
  akbPct: number;
  day: PeriodMetrics;
  yesterday: PeriodMetrics;
  month: PeriodMetrics & { from: string; to: string };
  previousMonth: PeriodMetrics & { from: string; to: string };
  series: Array<{ date: string; sales: number; previous: number | null; workdays: number; partial: boolean }>;
  period: { from: string; to: string; granularity: 'day' | 'week' | 'month'; comparedTo: string; previousFrom: string; previousTo: string; partialFrom: string | null };
  coverage?: { stale: boolean; through: string; gaps: Array<{ entity: string; since: string | null; error: string | null }> };
  field?: { visits: number; agents: number; planned: number; short: number; pendingOrders: number; pendingAmount: number; stuckOrders: number };
  branches: Array<{ branch: string; sales: number; returns: number; payments: number }>;
  topAgents: Array<{ name: string; sales: number; orders: number; activeClients: number }>;
  topProducts: Array<{ productId: string | null; name: string; quantity: number; revenue: number }>;
  stockRisks: Array<{ productId: string; name: string; currentStock: number; weeklyDemand: number; daysLeft: number }>;
  sources: { nativeOrdersMonth: number; legacyOrdersMonth: number };
}

interface DebtAging {
  totalDebt: number;
  buckets: { days0_7: number; days8_15: number; days16_30: number; over30: number };
  debtorsCount: number;
  clients: Array<{ id: string; name: string; phone: string; currentDebt: number; ageDays: number; bucket: string }>;
}

const EMPTY_DEBT: DebtAging = {
  totalDebt: 0,
  buckets: { days0_7: 0, days8_15: 0, days16_30: 0, over30: 0 },
  debtorsCount: 0,
  clients: [],
};

const money = (v: number) => `${Math.round(v).toLocaleString('ru-RU')} TJS`;
const ruShort = (iso?: string) => (iso ? iso.split('-').reverse().slice(0, 2).join('.') : '');
const localDay = (value: Date) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

function DeltaBadge({ now, before, lowerIsBetter = false }: { now: number; before: number; lowerIsBetter?: boolean }) {
  if (!before) return <span className="text-[10px] text-[#86868b]">—</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  const good = lowerIsBetter ? !up : up;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded ${
        good ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50'
      }`}
    >
      {up ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
      {up ? '+' : ''}
      {pct}%
    </span>
  );
}

export default function Dashboard() {
  const { selectedBranchId, selectedBrandId, selectedZone, selectedBranchName, selectedBrandName, selectedZoneName, branches, setBranchId } = useScope();
  // The period lives in the address: a link to «November, Khujand» opens the same view
  const [search, setSearch] = useSearchParams();
  const period: Period = (() => {
    const preset = (search.get('p') as Preset) || 'month';
    if (preset === 'custom' && search.get('from') && search.get('to')) return { preset, from: search.get('from')!, to: search.get('to')! };
    return { preset: preset === 'custom' ? 'month' : preset, ...presetRange(preset === 'custom' ? 'month' : preset) };
  })();
  const setPeriod = (next: Period) => {
    const q = new URLSearchParams(search);
    q.set('p', next.preset);
    if (next.preset === 'custom') {
      q.set('from', next.from);
      q.set('to', next.to);
    } else {
      q.delete('from');
      q.delete('to');
    }
    if (next.preset === 'month') q.delete('p');
    setSearch(q, { replace: true });
  };
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [debtAging, setDebtAging] = useState<DebtAging>(EMPTY_DEBT);
  const [rawGps, setRawGps] = useState<any[]>([]);
  const [photoReports, setPhotoReports] = useState<any[]>([]);
  const [monthlyTargets, setMonthlyTargets] = useState<any[]>([]);
  const [allAgents, setAllAgents] = useState(false);
  const [weather, setWeather] = useState({ temp: '—', desc: 'Худжанд' });

  // Unified server-side metrics reacting immediately to ScopeBar (Branch / Brand / Zone)
  useEffect(() => {
    let alive = true;
    const params: Record<string, string> = { from: period.from, to: period.to };
    if (selectedBranchId) params.branchId = selectedBranchId;
    if (selectedBrandId) params.brandId = selectedBrandId;
    if (selectedZone) params.sectorId = selectedZone;

    const debtParams: Record<string, string> = {};
    if (selectedBranchId) debtParams.branchId = selectedBranchId;
    if (selectedZone) debtParams.sectorId = selectedZone;

    Promise.all([
      api.get('/reports/dashboard-summary', { params }).catch(() => ({ data: null })),
      api.get('/clients/debt-aging', { params: debtParams }).catch(() => ({ data: EMPTY_DEBT })),
    ]).then(([sumRes, debtRes]) => {
      if (!alive) return;
      if (sumRes.data) setSummary(sumRes.data);
      if (debtRes.data) setDebtAging(debtRes.data);
      setLoading(false);
    });

    return () => {
      alive = false;
    };
  }, [selectedBranchId, selectedBrandId, selectedZone, period.from, period.to]);

  // Lightweight operational feeds (GPS, photo reports, sales targets, weather)
  useEffect(() => {
    let alive = true;
    const targetMonth = localDay(new Date()).slice(0, 7);

    Promise.all([
      api.get('/gps/live').catch(() => ({ data: [] })),
      api.get('/routes/photo-reports').catch(() => ({ data: [] })),
      api.get('/salary/targets', { params: { month: targetMonth } }).catch(() => ({ data: [] })),
    ]).then(([gpsRes, photoRes, targetsRes]) => {
      if (!alive) return;
      setRawGps(Array.isArray(gpsRes.data) ? gpsRes.data : []);
      setPhotoReports(Array.isArray(photoRes.data) ? photoRes.data : []);
      const items = Array.isArray(targetsRes.data)
        ? targetsRes.data
        : Array.isArray(targetsRes.data?.items)
        ? targetsRes.data.items
        : [];
      setMonthlyTargets(items);
    });

    fetch('https://api.open-meteo.com/v1/forecast?latitude=40.28&longitude=69.62&current_weather=true')
      .then((r) => r.json())
      .then((wData) => {
        if (!alive || !wData?.current_weather) return;
        const temp = Math.round(wData.current_weather.temperature);
        const code = wData.current_weather.weathercode;
        const map: Record<number, string> = {
          0: 'Ясно', 1: 'Преимущественно ясно', 2: 'Переменная облачность', 3: 'Пасмурно',
          45: 'Туман', 51: 'Морось', 61: 'Слабый дождь', 63: 'Дождь', 80: 'Ливень', 95: 'Гроза',
        };
        setWeather({ temp: `${temp}°C`, desc: map[code] || 'Солнечно' });
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, []);

  // Realtime GPS updates over WebSocket
  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (!token) return;
    const isProd = !window.location.hostname.includes('localhost') && !window.location.hostname.startsWith('192.168.');
    const socketUrl = isProd
      ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.hostname}/gps`
      : `http://${window.location.hostname}:4000/gps`;
    const socket = io(socketUrl, { query: { token }, transports: ['websocket'] });
    socket.on('locationUpdated', (loc: any) => {
      setRawGps((prev) => {
        const exists = prev.find((a) => a.userId === loc.userId);
        if (exists) return prev.map((a) => (a.userId === loc.userId ? { ...a, ...loc, recordedAt: new Date().toISOString() } : a));
        return [loc, ...prev];
      });
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  const agents = rawGps
    .filter((g: any) => g.latitude !== null && g.latitude !== undefined && g.recordedAt)
    .filter((g: any) => !(selectedBranchId && g.branchId && g.branchId !== selectedBranchId))
    .sort((a: any, b: any) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
  const onlineAgentsCount = agents.filter(isOnline).length;

  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  const userDisplayName = (() => {
    try {
      const u = JSON.parse(localStorage.getItem('user') || '{}');
      return [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || 'коллега';
    } catch {
      return 'коллега';
    }
  })();
  const todayStr = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  if (loading && !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="bg-white p-6 rounded-2xl border border-[#e3e3e8] h-24" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white p-5 rounded-2xl border border-[#e3e3e8] h-28" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-[#e3e3e8] h-64" />
          <div className="bg-white p-6 rounded-2xl border border-[#e3e3e8] h-64" />
        </div>
      </div>
    );
  }

  const m = summary?.month;
  const p = summary?.previousMonth;
  const d = summary?.day;
  const canSeeRevenue = summary?.canSeeRevenue ?? true;
  const scopeTags = [
    selectedBranchId ? `Филиал: ${selectedBranchName}` : null,
    selectedBrandId ? `Бренд: ${selectedBrandName}` : null,
    selectedZone ? `Зона: ${selectedZoneName}` : null,
  ].filter(Boolean);

  const debtBuckets = [
    { label: '0–7 дней', value: debtAging.buckets.days0_7, color: 'bg-emerald-500', text: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-100' },
    { label: '8–15 дней', value: debtAging.buckets.days8_15, color: 'bg-amber-400', text: 'text-amber-700', bg: 'bg-amber-50 border-amber-100' },
    { label: '16–30 дней', value: debtAging.buckets.days16_30, color: 'bg-orange-500', text: 'text-orange-700', bg: 'bg-orange-50 border-orange-100' },
    { label: '30+ дней', value: debtAging.buckets.over30, color: 'bg-rose-600', text: 'text-rose-700', bg: 'bg-rose-50 border-rose-100' },
  ];
  const bucketTotal = Math.max(1, debtBuckets.reduce((s, b) => s + b.value, 0));

  return (
    <div className="space-y-6 animate-fadeIn">
      <SmartupFreshness />
      <SignalsPanel />

      {/* Welcome & Live Sub-bar */}
      <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold text-[#1d1d1f] tracking-tight">
              {greeting}, {userDisplayName}!
            </h2>
            {scopeTags.map((tag) => (
              <span key={tag} className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#0b57d0] border border-blue-100">
                {tag}
              </span>
            ))}
          </div>
          <p className="text-xs text-[#86868b] mt-1 capitalize">
            {todayStr}
            {m && p ? ` · сравнение ${ruShort(m.from)}–${ruShort(m.to)} с ${ruShort(p.from)}–${ruShort(p.to)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <PeriodPicker value={period} onChange={setPeriod} />
          {d && canSeeRevenue && (
            <div className="text-left">
              {summary?.coverage?.stale ? (
                <>
                  <div className="text-xs font-extrabold text-rose-700">нет свежих заказов</div>
                  <div className="text-[10px] text-[#86868b]">
                    из Smartup с {new Date(summary.coverage.through).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · оплат сегодня {money(d.payments)}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xs font-extrabold text-[#1d1d1f]">{money(d.sales)}</div>
                  <div className="text-[10px] text-[#86868b]">отгружено сегодня · {d.orders} зак. · оплат {money(d.payments)}</div>
                </>
              )}
            </div>
          )}
          <div className="flex items-center gap-2 border-l border-[#e3e3e8] pl-4">
            <span className="p-1.5 bg-amber-50 text-amber-500 rounded-lg">
              <Sun className="w-4 h-4" />
            </span>
            <div className="text-left">
              <div className="text-xs font-bold text-[#1d1d1f]">{weather.temp}</div>
              <div className="text-[10px] text-[#86868b]">{weather.desc}</div>
            </div>
          </div>
          {summary?.field && (summary.field.visits > 0 || summary.field.pendingOrders > 0) && (
            <div className="border-l border-[#e3e3e8] pl-4 text-left" title={`Из Smartup: визитов сегодня ${summary.field.visits} (плановых ${summary.field.planned}, короче минуты ${summary.field.short}); заказов ждут отгрузки ${summary.field.pendingOrders}, из них больше суток ${summary.field.stuckOrders}`}>
              <div className="text-xs font-extrabold text-[#1d1d1f]">
                {summary.field.visits} виз. · {summary.field.agents} агент.
              </div>
              <div className={`text-[10px] ${summary.field.stuckOrders ? 'text-rose-600 font-bold' : 'text-[#86868b]'}`}>
                ждут отгрузки {summary.field.pendingOrders}
                {summary.field.stuckOrders ? ` · больше суток ${summary.field.stuckOrders}` : ''}
              </div>
            </div>
          )}
          {agents.length > 0 && (
            <div className="border-l border-[#e3e3e8] pl-4 text-left">
              <div className="text-xs font-extrabold text-emerald-700">{onlineAgentsCount} / {agents.length}</div>
              <div className="text-[10px] text-[#86868b]">в полях онлайн</div>
            </div>
          )}
        </div>
      </div>

      {/* 6 Unified Executive KPI Cards */}
      {m && p && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {canSeeRevenue && (
            <div className="bg-white border border-[#e3e3e8] p-4 rounded-2xl flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-bold text-[#86868b] uppercase tracking-wider">Выручка {ruShort(m.from)}–{ruShort(m.to)}</span>
                <div className="p-2 rounded-xl bg-blue-50 text-[#0b57d0] border border-blue-100"><TrendingUp className="w-4 h-4" /></div>
              </div>
              <div>
                <h3 className="text-lg font-black text-[#1d1d1f] tracking-tight">{money(m.sales)}</h3>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <DeltaBadge now={m.sales} before={p.sales} />
                  <span className="text-[10px] text-[#86868b]">к {ruShort(p.from)}–{ruShort(p.to)}</span>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#e3e3e8] p-4 rounded-2xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-bold text-[#86868b] uppercase tracking-wider">Заказы</span>
              <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100"><ShoppingBag className="w-4 h-4" /></div>
            </div>
            <div>
              <h3 className="text-lg font-black text-[#1d1d1f] tracking-tight">{m.orders.toLocaleString('ru-RU')}</h3>
              <div className="flex items-center gap-1.5 mt-1.5">
                <DeltaBadge now={m.orders} before={p.orders} />
                {canSeeRevenue && <span className="text-[10px] text-[#86868b]">чек {money(m.averageCheck)}</span>}
              </div>
            </div>
          </div>

          {canSeeRevenue && (
            <div className="bg-white border border-[#e3e3e8] p-4 rounded-2xl flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-bold text-[#86868b] uppercase tracking-wider">Оплаты (сбор)</span>
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100"><Wallet className="w-4 h-4" /></div>
              </div>
              <div>
                <h3 className="text-lg font-black text-[#1d1d1f] tracking-tight">{money(m.payments)}</h3>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <DeltaBadge now={m.payments} before={p.payments} />
                  <span className="text-[10px] text-[#86868b]">инкассация {m.collectionRate}%</span>
                </div>
              </div>
            </div>
          )}

          {canSeeRevenue && (
            <div className="bg-white border border-[#e3e3e8] p-4 rounded-2xl flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-bold text-[#86868b] uppercase tracking-wider">Возвраты</span>
                <div className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-100"><RotateCcw className="w-4 h-4" /></div>
              </div>
              <div>
                <h3 className="text-lg font-black text-[#1d1d1f] tracking-tight">{money(m.returns)}</h3>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <DeltaBadge now={m.returns} before={p.returns} lowerIsBetter />
                  <span className={`text-[10px] font-semibold ${m.returnRate >= 10 ? 'text-rose-600' : 'text-[#86868b]'}`}>
                    доля {m.returnRate}%
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#e3e3e8] p-4 rounded-2xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-bold text-[#86868b] uppercase tracking-wider">АКБ / ОКБ</span>
              <div className="p-2 rounded-xl bg-violet-50 text-violet-600 border border-violet-100"><Users className="w-4 h-4" /></div>
            </div>
            <div>
              <h3 className="text-lg font-black text-[#1d1d1f] tracking-tight">
                {m.activeClients.toLocaleString('ru-RU')} <span className="text-xs font-semibold text-[#86868b]">/ {(summary?.okb ?? 0).toLocaleString('ru-RU')}</span>
              </h3>
              <div className="flex items-center gap-1.5 mt-1.5">
                <DeltaBadge now={m.activeClients} before={p.activeClients} />
                <span className="text-[10px] text-[#86868b]">покрытие {summary?.akbPct ?? 0}%</span>
              </div>
            </div>
          </div>

          {canSeeRevenue && (
            <Link to="/clients" className="bg-white border border-[#e3e3e8] hover:border-[#0b57d0]/40 p-4 rounded-2xl flex flex-col justify-between shadow-sm transition-colors">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-bold text-[#86868b] uppercase tracking-wider">Дебиторка</span>
                <div className="p-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-100"><AlertTriangle className="w-4 h-4" /></div>
              </div>
              <div>
                <h3 className="text-lg font-black text-[#1d1d1f] tracking-tight">{money(debtAging.totalDebt)}</h3>
                <div className="flex items-center justify-between gap-1 mt-1.5 text-[10px]">
                  <span className="text-[#86868b]">{debtAging.debtorsCount.toLocaleString('ru-RU')} должн.</span>
                  {debtAging.buckets.over30 > 0 && (
                    <span className="font-bold text-rose-600">&gt;30д: {Math.round(debtAging.buckets.over30 / 1000)} тыс.</span>
                  )}
                </div>
              </div>
            </Link>
          )}
        </div>
      )}

      {/* Charts Row: Daily Dynamics & Branches */}
      {canSeeRevenue && <PlanSummary month={period.to.slice(0, 7)} />}

      {canSeeRevenue && summary && (summary.series.length > 0 || summary.branches.length > 1) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm ${summary.branches.length > 1 ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#0b57d0]" /> Продажи за период
              </h3>
            </div>
            <SalesTrend
              data={summary.series}
              granularity={summary.period.granularity}
              totals={{ current: summary.month.sales, previous: summary.previousMonth.sales, currentTo: summary.period.comparedTo, previousFrom: summary.period.previousFrom, previousTo: summary.period.previousTo }}
            />
          </div>

          {summary.branches.length > 1 && (
            <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm lg:col-span-5">
              <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-2 mb-3">
                <Layers className="w-4 h-4 text-[#0b57d0]" /> Филиалы: продажи и возвраты
              </h3>
              <BranchBars
                data={summary.branches}
                onPick={(name) => {
                  const b = branches.find((x) => x.name === name);
                  if (b) setBranchId(b.id);
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Financial Risk (Debt Aging) & Warehouse Run-Out Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canSeeRevenue && (
          <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#1d1d1f]">Дебиторка и старение долгов</h3>
                <p className="text-[11px] text-[#86868b]">Живой баланс клиентов по срокам возникновения долга</p>
              </div>
              <Link to="/clients" className="text-xs font-semibold text-[#0b57d0] hover:underline">
                Все клиенты →
              </Link>
            </div>

            {debtAging.totalDebt <= 0 ? (
              <p className="text-xs text-[#86868b] italic py-4">Открытой дебиторской задолженности в выбранном срезе нет.</p>
            ) : (
              <>
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-100">
                  {debtBuckets.map((b) => (
                    <div key={b.label} className={b.color} style={{ width: `${(b.value / bucketTotal) * 100}%` }} title={`${b.label}: ${money(b.value)}`} />
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {debtBuckets.map((b) => (
                    <div key={b.label} className={`p-2.5 rounded-xl border ${b.bg}`}>
                      <div className="text-[10px] font-bold text-[#6a6a65]">{b.label}</div>
                      <div className={`text-xs font-extrabold mt-0.5 ${b.text}`}>{money(b.value)}</div>
                    </div>
                  ))}
                </div>

                {debtAging.clients.length > 0 && (
                  <div className="pt-2 border-t border-[#e3e3e8]/60">
                    <div className="text-[11px] font-bold text-[#6a6a65] mb-2">Крупные и просроченные должники</div>
                    <div className="divide-y divide-[#e3e3e8]/50 text-xs">
                      {[...debtAging.clients]
                        .sort((a, b) => b.currentDebt - a.currentDebt)
                        .slice(0, 5)
                        .map((c) => (
                          <div key={c.id} className="py-2 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="font-semibold text-[#1d1d1f] truncate">{c.name}</div>
                              <div className="text-[10px] text-[#86868b]">
                                {c.phone || 'без телефона'} · возраст {c.ageDays} дн.
                              </div>
                            </div>
                            <span className="font-mono font-bold text-rose-700 whitespace-nowrap">{money(c.currentDebt)}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Warehouse Stock Run-Out Risks */}
        <div className={`bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm space-y-4 ${canSeeRevenue ? 'lg:col-span-5' : 'lg:col-span-12'}`}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-2">
                <Package className="w-4 h-4 text-[#0b57d0]" /> Риск дефицита склада
              </h3>
              <p className="text-[11px] text-[#86868b]">Скорость продаж за 4 недели против текущего остатка</p>
            </div>
            <Link to="/warehouse" className="text-xs font-semibold text-[#0b57d0] hover:underline">
              Склад →
            </Link>
          </div>

          {!summary?.stockRisks?.length ? (
            <p className="text-xs text-[#86868b] italic py-6 text-center">
              Критических рисков обнуления ходовых позиций на ближайшие 3 недели не найдено.
            </p>
          ) : (
            <div className="space-y-2.5">
              {summary.stockRisks.map((item) => {
                const empty = item.currentStock <= 0;
                const urgent = empty || item.daysLeft <= 5;
                const badge = empty ? 'Закончился' : item.daysLeft < 1 ? '< 1 дн.' : `Хватит на ${item.daysLeft} дн.`;
                return (
                  <div key={item.productId} className="p-3 rounded-xl bg-[#f8f9fa] border border-[#e3e3e8] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1d1d1f] truncate">{item.name}</div>
                      <div className="text-[10px] text-[#6a6a65] mt-0.5">
                        Остаток: <strong className="font-mono">{item.currentStock} шт.</strong> · расход ~{item.weeklyDemand} шт./нед.
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg whitespace-nowrap ${
                        urgent ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {badge}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Top Products & Top Agents Row */}
      {summary && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm lg:col-span-6">
            <h3 className="text-sm font-bold text-[#1d1d1f] mb-3 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#0b57d0]" /> Топ продаваемых товаров за период
            </h3>
            {summary.topProducts.length === 0 ? (
              <p className="text-xs text-[#86868b] italic py-4">Нет данных по строкам товаров за этот месяц.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-[#e3e3e8] text-[10px] uppercase text-[#86868b]">
                      <th className="pb-2">Товар</th>
                      <th className="pb-2 text-right">Кол-во</th>
                      {canSeeRevenue && <th className="pb-2 text-right">Выручка</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e3e3e8]/50">
                    {summary.topProducts.map((p, idx) => (
                      <tr key={p.productId || idx} className="hover:bg-slate-50">
                        <td className="py-2 pr-2 font-medium text-[#1d1d1f] truncate max-w-[260px]">{p.name}</td>
                        <td className="py-2 text-right font-mono text-[#6a6a65] whitespace-nowrap">{Math.round(p.quantity).toLocaleString('ru-RU')} шт.</td>
                        {canSeeRevenue && <td className="py-2 text-right font-mono font-bold text-[#1d1d1f] whitespace-nowrap">{money(p.revenue)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm lg:col-span-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" /> Рейтинг агентов за период
              </h3>
              {summary.topAgents.length > 8 && (
                <button onClick={() => setAllAgents(!allAgents)} className="text-xs font-semibold text-[#0b57d0] hover:underline">
                  {allAgents ? 'Свернуть' : `Все агенты (${summary.topAgents.length})`}
                </button>
              )}
            </div>
            {summary.topAgents.length === 0 ? (
              <p className="text-xs text-[#86868b] italic py-4">Нет продаж по агентам в выбранном срезе.</p>
            ) : (
              <div className={`overflow-x-auto ${allAgents ? 'max-h-80 overflow-y-auto pr-1' : ''}`}>
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-[#e3e3e8] text-[10px] uppercase text-[#86868b]">
                      <th className="pb-2">Агент</th>
                      <th className="pb-2 text-right">АКБ</th>
                      <th className="pb-2 text-right">Заказов</th>
                      {canSeeRevenue && <th className="pb-2 text-right">Выручка</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e3e3e8]/50">
                    {(allAgents ? summary.topAgents : summary.topAgents.slice(0, 8)).map((a, idx) => (
                      <tr key={a.name + idx} className="hover:bg-slate-50">
                        <td className="py-2 pr-2 font-medium text-[#1d1d1f] truncate max-w-[220px]">
                          <span className="text-[#86868b] mr-1.5">{idx + 1}.</span>
                          {a.name}
                        </td>
                        <td className="py-2 text-right font-mono text-emerald-700 font-semibold">{a.activeClients}</td>
                        <td className="py-2 text-right font-mono text-[#6a6a65]">{a.orders}</td>
                        {canSeeRevenue && <td className="py-2 text-right font-mono font-bold text-[#1d1d1f] whitespace-nowrap">{money(a.sales)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Monthly Sales Targets (if configured) */}
      {monthlyTargets.length > 0 && canSeeRevenue && (
        <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-2">
              <Target className="w-4 h-4 text-[#0b57d0]" /> Планы продаж на месяц
            </h3>
            <Link to="/salary" className="text-xs font-semibold text-[#0b57d0] hover:underline">Подробнее →</Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {monthlyTargets.slice(0, 4).map((t: any, idx: number) => {
              const target = Number(t.targetAmount || 0);
              const actual = Number(t.actualAmount || 0);
              const pct = target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : 0;
              return (
                <div key={t.id || idx} className="p-3 rounded-xl bg-[#f8f9fa] border border-[#e3e3e8] text-xs space-y-1.5">
                  <div className="font-bold text-[#1d1d1f] truncate">{t.salesRep?.firstName || t.name || 'План'}</div>
                  <div className="flex justify-between text-[11px] font-mono">
                    <span>{money(actual)}</span>
                    <span className="text-[#86868b]">{pct}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div className="h-full bg-[#0b57d0] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Field Operations: Live GPS Agents, Photo Reports & Telegram Assistant */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm lg:col-span-8">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0b57d0]" /> Полевые агенты (GPS онлайн)
              </h3>
              <p className="text-[11px] text-[#86868b]">Живое отслеживание смен из мобильного приложения SmartSale</p>
            </div>
            <Link to="/map" className="text-xs font-semibold text-[#0b57d0] hover:underline">Открыть карту →</Link>
          </div>

          {agents.length === 0 ? (
            <p className="text-xs text-[#86868b] italic py-6 text-center">
              Агенты ещё не открывали смену в мобильном приложении SmartSale. Как только сотрудники выйдут на маршрут, здесь появится живой GPS-статус.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[260px] overflow-y-auto pr-1">
              {agents.map((agent, i) => (
                <div key={agent.userId || i} className="p-3 bg-[#f8f9fa] border border-[#e3e3e8] rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative">
                      <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-[#0b57d0]">
                        {agent.firstName?.[0] || 'A'}
                      </div>
                      <span className={`absolute bottom-0 right-0 w-2 h-2 rounded-full border border-white ${isOnline(agent) ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1d1d1f] truncate">{agent.firstName} {agent.lastName}</div>
                      <div className="text-[10px] text-[#86868b] font-mono">
                        {isOnline(agent) ? 'В сети' : `Был ${lastSeenText(agent.recordedAt)}`}
                        {batteryText(agent.batteryLevel) && ` · ${batteryText(agent.batteryLevel)}`}
                      </div>
                    </div>
                  </div>
                  <Link to="/map" className="text-[11px] font-bold text-[#0b57d0] hover:underline whitespace-nowrap">На карте →</Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#1d1d1f] flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#5f6368]" /> Фотоконтроль
              </h3>
              <Link to="/photo-reports" className="text-xs font-semibold text-[#0b57d0] hover:underline">Все фото →</Link>
            </div>
            {photoReports.length === 0 ? (
              <p className="text-xs text-[#86868b] italic py-3 text-center">Фотоотчётов пока нет.</p>
            ) : (
              <div className="space-y-2.5">
                {photoReports.slice(0, 3).map((photo, i) => (
                  <div key={photo.id || i} className="flex items-center gap-2.5 text-xs">
                    <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <Camera className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#1d1d1f] truncate">{photo.visit?.client?.name || 'Фотоотчёт'}</div>
                      <div className="text-[10px] text-[#86868b]">{photo.visit?.salesRep?.firstName || 'Агент'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-br from-sky-50 to-blue-50 border border-sky-100 p-4 rounded-2xl shadow-sm space-y-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-sky-500 text-white rounded-lg"><Send className="w-3.5 h-3.5" /></div>
              <div className="font-bold text-xs text-[#1d1d1f]">Telegram Ассистент</div>
            </div>
            <p className="text-[11px] text-[#37352f] leading-relaxed">
              Команды <code className="px-1 py-0.5 bg-white rounded border border-sky-200 font-mono text-sky-800">/sales</code> и <code className="px-1 py-0.5 bg-white rounded border border-sky-200 font-mono text-sky-800">/status</code> для быстрых сводок в телефоне.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
