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
}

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
      setConn(res.data);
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
          Пароль {conn.connected && <span className="text-[10px] text-[#86868b]">(пусто — оставить сохранённый)</span>}
          <input
            id="smartup-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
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

      {conn.connected && conn.checkedAt && (
        <div className={`p-3 rounded-xl border text-xs flex flex-col gap-1 ${conn.checkOk ? 'bg-emerald-50 border-emerald-100 text-emerald-800' : 'bg-rose-50 border-rose-100 text-rose-800'}`}>
          <p className="flex items-center gap-1.5 font-bold">
            {conn.checkOk ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
            {conn.checkOk ? 'Подключение работает' : `Не подключилось: ${conn.checkError}`}
            <span className="font-normal opacity-70">· проверено {new Date(conn.checkedAt).toLocaleString('ru-RU')}</span>
          </p>
          {conn.checkOk && conn.ordersToday !== undefined && conn.ordersToday !== null && <p>Заказов в Smartup за сегодня: {n(conn.ordersToday)}</p>}
          {conn.checkOk && conn.limits?.hasLimit && (
            <p>
              Лимит Smartup на этот запрос: {n(conn.limits.perDay)} в сутки (сегодня осталось {n(conn.limits.leftToday)}), до {n(conn.limits.perRequest)} строк
              за раз, глубина {n(conn.limits.daysBack)} дн.
            </p>
          )}
          {conn.checkOk && conn.limits && !conn.limits.hasLimit && <p>Лимитов запросов для компании не задано.</p>}
        </div>
      )}
    </div>
  );
}
