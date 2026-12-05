import { Database, PlugZap } from 'lucide-react';
import { useSmartupStatus } from '../utils/smartupImport';

const DAY_MS = 24 * 60 * 60 * 1000;
const fmt = (iso: string) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** How fresh the data loaded from Smartup is (live API sync or manual archive). Nothing for a company without it */
export default function SmartupFreshness() {
  const status = useSmartupStatus();
  if (!status.connected) return null;

  if (status.apiConnected && status.apiSyncedAt) {
    const old = Date.now() - new Date(status.apiSyncedAt).getTime() > DAY_MS;
    const synced = fmt(status.apiSyncedAt);
    const hasDebts = Boolean(status.apiEntities?.debts);
    const parts = hasDebts ? 'заказы, оплаты, клиенты и долги' : 'заказы, оплаты и клиенты';
    return (
      <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${old ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-[#f8f9fa] border-[#e3e3e8] text-[#6a6a65]'}`}>
        <PlugZap className={`w-3.5 h-3.5 shrink-0 ${old ? 'text-amber-600' : 'text-emerald-600'}`} />
        <span>
          Smartup API ({parts}) — обновлено <strong>{synced}</strong>
          {status.dataDate ? ` · базовый архив от ${fmt(status.dataDate)}` : ''}
          {old ? '. Синхронизация не обновлялась более суток — проверьте вкладку «Интеграции».' : ''}
        </span>
      </div>
    );
  }

  if (!status.dataDate) return null;
  const old = Date.now() - new Date(status.dataDate).getTime() > DAY_MS;
  const date = fmt(status.dataDate);
  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${old ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-[#f8f9fa] border-[#e3e3e8] text-[#6a6a65]'}`}>
      <Database className="w-3.5 h-3.5 shrink-0" />
      <span>
        Долги, остатки и клиенты — по Smartup на <strong>{date}</strong>
        {status.appliedBy ? ` (загрузил ${status.appliedBy})` : ''}
        {old ? '. Данные старше суток: загрузите свежую выгрузку.' : ''}
      </span>
    </div>
  );
}
