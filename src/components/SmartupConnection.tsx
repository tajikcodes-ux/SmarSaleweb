import { useEffect, useState } from 'react';
import api from '../services/api';
import { CheckCircle2, Loader2, Lock, PlugZap, XCircle } from 'lucide-react';

interface Connection {
  connected: boolean;
  login?: string;
  mode?: string;
  checkedAt?: string | null;
  checkOk?: boolean | null;
  checkError?: string | null;
  limits?: { hasLimit: boolean; perDay: number | null; perRequest: number | null; daysBack: number | null; usedToday: number | null; leftToday: number | null } | null;
  ordersToday?: number | null;
  syncRunning?: boolean;
  sync?: Record<string, { syncedAt: string | null; ok: boolean | null; error: string | null; stats: { read?: number; saved?: number; removed?: number; lines?: number; filled?: number; createdFromDocuments?: number; linkedDocuments?: number; total?: number; delta?: number; cleared?: number; filials?: Record<string, string>; pricesFrom?: string | null; stock?: Record<string, { changed: number; after: number } | string> } | null }>;
}

const ENTITY_LABELS: Record<string, string> = { orders: 'Заказы', returns: 'Возвраты', payments: 'Оплаты', clients: 'Клиенты', debts: 'Долги клиентов', catalog: 'Товары, цены, остатки', visits: 'Визиты агентов' };

/**
 * The company's connection to the Smartup API. The password is sent once and stored encrypted on the server; the page
 * never gets it back. The connection only reads from Smartup.
 */
export default function SmartupConnection() {
  const [conn, setConn] = useState<Connection | null>(null);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);

  const reload = () => api.get('/integrations/smartup/connection').then((res) => setConn(res.data));

  // While a run goes on in the background, the state is read again every few seconds until the server says it ended
  useEffect(() => {
    if (!syncing) return;
    const started = Date.now();
    const timer = setInterval(() => {
      reload().catch(() => undefined);
      if (Date.now() - started > 10 * 60_000) setSyncing(false);
    }, 3000);
    return () => clearInterval(timer);
  }, [syncing]);
  useEffect(() => {
    if (conn?.syncRunning !== undefined) setSyncing(conn.syncRunning);
  }, [conn]);

  const syncNow = async () => {
    setError('');
    try {
      const res = await api.post('/integrations/smartup/connection/sync');
      setConn((c) => (c ? { ...c, sync: res.data.sync ?? c.sync, syncRunning: true } : c));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Не удалось запустить синхронизацию');
    }
  };

  useEffect(() => {
    api.get('/integrations/smartup/connection')
      .then((res) => { setConn(res.data); setLogin(res.data.login ?? ''); })
      .catch((err) => setError(err.response?.data?.message || 'Не удалось загрузить подключение'));
  }, []);

  const run = async (action: () => Promise<{ data: Connection }>) => {
    setBusy(true);
    setError('');
    try {
      const res = await action();
      setConn({ ...res.data, sync: res.data.sync ?? conn?.sync });
      setPassword('');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Не удалось выполнить');
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => api.put('/integrations/smartup/connection', { login, password }));
  };

  if (!conn) return null;
  const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('ru-RU'));

  return (
    <div className="bg-white border border-[#e3e3e8] p-5 rounded-2xl shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#1d1d1f] flex items-center gap-2">
            <PlugZap className="w-5 h-5 text-[#0b57d0]" /> Подключение к API Smartup
          </h2>
          <p className="text-xs text-[#86868b] mt-1 max-w-3xl">
            Официальный API Smartup: данные читаются напрямую, без архива, и без входа в браузер — из Smartup никого не выкидывает.
            Пароль хранится на сервере в зашифрованном виде и больше нигде не показывается.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-bold whitespace-nowrap">
          <Lock className="w-3.5 h-3.5" /> Только чтение
        </span>
      </div>

      <form onSubmit={save} className="flex flex-col md:flex-row gap-3 md:items-end">
        <label className="flex flex-col gap-1 text-xs text-[#6a6a65] flex-1">
          Логин Smartup
          <input
            id="smartup-login"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            autoComplete="off"
            placeholder="user@company"
            className="bg-[#f8f9fa] border border-[#e3e3e8] rounded-xl p-2.5 text-xs text-[#1d1d1f] focus:outline-none focus:border-[#0b57d0]"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[#6a6a65] flex-1">
          Пароль
          <input
            id="smartup-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            placeholder={conn.connected ? 'Пусто — оставить сохранённый' : ''}
            className="bg-[#f8f9fa] border border-[#e3e3e8] rounded-xl p-2.5 text-xs text-[#1d1d1f] focus:outline-none focus:border-[#0b57d0]"
          />
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy || !login || (!conn.connected && !password)}
            className="px-4 py-2.5 bg-[#0b57d0] hover:bg-[#0a4bb3] disabled:opacity-50 text-white rounded-xl text-xs font-bold whitespace-nowrap"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : conn.connected ? 'Сохранить и проверить' : 'Подключить'}
          </button>
          {conn.connected && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => api.post('/integrations/smartup/connection/check'))}
              className="px-4 py-2.5 border border-[#e3e3e8] hover:bg-[#f8f9fa] text-[#1d1d1f] rounded-xl text-xs font-bold whitespace-nowrap disabled:opacity-50"
            >
              Проверить
            </button>
          )}
        </div>
      </form>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {conn.connected && conn.checkedAt && (() => {
        // What the sync last brought counts more than when someone pressed «Проверить»
        const good = Object.values(conn.sync ?? {}).filter((st) => st.ok && st.syncedAt).map((st) => st.syncedAt!).sort();
        const lastData = good[good.length - 1];
        const limits = ((conn.sync?.orders?.stats as any)?.limits ?? conn.limits) as Connection['limits'];
        const tone = conn.checkOk === false ? 'bg-rose-50 border-rose-100 text-rose-800' : conn.checkError ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-100 text-emerald-800';
        const fmt = (iso: string) => new Date(iso).toLocaleString('ru-RU');
        return (
          <div className={`p-3 rounded-xl border text-xs flex flex-col gap-1 ${tone}`}>
            <p className="flex flex-wrap items-center gap-1.5 font-bold">
              {conn.checkOk === false ? <XCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              {conn.checkOk === false ? `Не подключено: ${conn.checkError}` : 'Подключение работает'}
              <span className="font-normal opacity-70">
                {lastData ? `· данные получены ${fmt(lastData)} ` : ''}· проверено {fmt(conn.checkedAt!)}
              </span>
            </p>
            {conn.checkOk !== false && conn.checkError && (
              <p>Последняя проверка не прошла: {conn.checkError}. Синхронизация не остановлена и повторяется сама.</p>
            )}
            {conn.checkOk === false && <p>Синхронизация остановлена: введите верный пароль и нажмите «Сохранить и проверить».</p>}
            {conn.checkOk && !conn.checkError && conn.ordersToday !== undefined && conn.ordersToday !== null && <p>Заказов в Smartup за сегодня: {n(conn.ordersToday)}</p>}
            {conn.checkOk && limits?.hasLimit && (
              <p>
                Лимит Smartup на запрос заказов: {n(limits.perDay)} в сутки (сегодня осталось {n(limits.leftToday)}), до {n(limits.perRequest)} строк
                за раз, глубина {n(limits.daysBack)} дн.
              </p>
            )}
            {conn.checkOk && limits && !limits.hasLimit && <p>Лимитов запросов для компании не задано.</p>}
          </div>
        );
      })()}

      {conn.connected && conn.checkOk && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-[#6a6a65]">
              Синхронизация идёт сама каждые 5 минут с 8:00 до 21:00. Заказы (и отгруженные, и ещё ждущие склада), возвраты и оплаты — из API, со строками товаров. Визиты агентов — раз в 15 минут. Раз в час — карточки клиентов (включая чтение из HEAD по филиалам без экспорта), живые долги и авансы клиентов, товары, цены и остатки складов.
            </p>
            <button
              onClick={syncNow}
              disabled={syncing}
              className="px-3 py-2 border border-[#0b57d0] text-[#0b57d0] hover:bg-blue-50 rounded-xl text-xs font-bold whitespace-nowrap disabled:opacity-50 flex items-center gap-1.5"
            >
              {syncing && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {syncing ? 'Идёт синхронизация…' : 'Синхронизировать сейчас'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-[#86868b]">
                <tr><th className="text-left p-2">Что</th><th className="text-left p-2">Последняя синхронизация</th><th className="text-right p-2">Прочитано</th><th className="text-right p-2">Сохранено</th><th className="text-right p-2">Убрано</th><th className="text-right p-2">Строк товаров</th></tr>
              </thead>
              <tbody className="divide-y divide-[#e3e3e8]/60">
                {['orders', 'returns', 'payments', 'clients', 'debts', 'catalog', 'visits'].map((key) => {
                  const st = conn.sync?.[key];
                  return (
                    <tr key={key}>
                      <td className="p-2 font-semibold">{ENTITY_LABELS[key]}</td>
                      <td className={`p-2 ${st?.ok === false ? 'text-rose-600' : ''}`}>
                        {!st ? 'ещё не было' : st.ok === false ? `ошибка: ${st.error}` : st.syncedAt ? new Date(st.syncedAt).toLocaleString('ru-RU') : '—'}
                      </td>
                      <td className="p-2 text-right font-mono">{n(st?.stats?.read)}</td>
                      <td className="p-2 text-right font-mono">{n(st?.stats?.saved)}</td>
                      <td className="p-2 text-right font-mono">{n(st?.stats?.removed)}</td>
                      <td className="p-2 text-right font-mono">{['clients', 'catalog', 'debts', 'visits'].includes(key) ? '—' : n(st?.stats?.lines)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(() => {
            const cs = conn.sync?.clients?.stats;
            if (!cs) return null;
            const closed = Object.entries(cs.filials ?? {}).filter(([, v]) => v !== 'ok');
            return (
              <div className="text-xs text-[#6a6a65] space-y-1">
                <p>
                  Клиенты: заполнено карточек {n(cs.filled)}, создано по документам {n(cs.createdFromDocuments)} (филиалы, чьи карточки Smartup не отдаёт),
                  привязано документов {n(cs.linkedDocuments)}.
                </p>
                {closed.length > 0 && (
                  <p className="text-amber-700">
                    Карточки не читаются: {closed.map(([name, why]) => `${name} — ${why}`).join('; ')}. Администратор Smartup может дать пользователю
                    подключения доступ к этим филиалам и право «Экспорт» в справочнике юридических лиц.
                  </p>
                )}
              </div>
            );
          })()}
          {(() => {
            const ds = conn.sync?.debts?.stats;
            if (!ds) return null;
            const closed = Object.entries(ds.filials ?? {}).filter(([, v]) => v !== 'ok');
            const open = Object.entries(ds.filials ?? {}).filter(([, v]) => v === 'ok').map(([name]) => name);
            return (
              <div className="text-xs text-[#6a6a65] space-y-1">
                <p>
                  Долги: синхронизированы по филиалам {open.length ? open.join(', ') : '—'} (обновлено {n(ds.saved)}, обнулено {n(ds.removed)}, общий баланс {n(ds.total)} TJS).
                </p>
                {closed.length > 0 && (
                  <p className="text-amber-700">
                    Долги не читаются: {closed.map(([name, why]) => `${name} — ${why}`).join('; ')}.
                  </p>
                )}
              </div>
            );
          })()}
          {(() => {
            const cs = conn.sync?.catalog?.stats;
            if (!cs) return null;
            const stock = Object.entries(cs.stock ?? {});
            const closed = Object.entries(cs.filials ?? {}).filter(([, v]) => v !== 'ok');
            return (
              <div className="text-xs text-[#6a6a65] space-y-1">
                <p>
                  Цены — по филиалу {cs.pricesFrom ?? '—'}. Остатки из API:{' '}
                  {stock.length ? stock.map(([name, s]) => (typeof s === 'string' ? `${name} — ${s}` : `${name} — ${n(s.after)} ед., изменено позиций ${n(s.changed)}`)).join('; ') : 'ни одного филиала'}.
                  Остальные филиалы — из архива.
                </p>
                {closed.length > 0 && (
                  <p className="text-amber-700">
                    Остатки не читаются: {closed.map(([name, why]) => `${name} — ${why}`).join('; ')}. Нужны доступ к филиалу и право «Экспорт» на склады и остатки.
                  </p>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
