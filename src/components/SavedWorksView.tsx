import { apiFetch } from '../utils/apiFetch';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Database,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { SavedWorkRecord, WorkModuleType } from '../types/workspace';

interface SavedWorksViewProps {
  onLoadWork: (work: SavedWorkRecord) => void;
  onJumpToStart: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const FILTER_OPTIONS: { id: 'all' | WorkModuleType; label: string }[] = [
  { id: 'all', label: '全部作品' },
  { id: 'social_card', label: '01 形象與社群圖卡' },
  { id: 'listing_card', label: '02 銷售帶看圖卡' },
  { id: 'space_staging', label: '03 AI 空間變裝' },
  { id: 'dual_report', label: '04 屋主／買方報告書' },
];

const MODULE_LABELS: Record<WorkModuleType, string> = {
  social_card: '01 形象與社群圖卡',
  listing_card: '02 銷售帶看圖卡',
  space_staging: '03 AI 空間變裝',
  dual_report: '04 雙向報告書',
};

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export default function SavedWorksView({
  onLoadWork,
  onJumpToStart,
  onNotify,
}: SavedWorksViewProps) {
  const [filter, setFilter] = useState<'all' | WorkModuleType>('all');
  const [works, setWorks] = useState<SavedWorkRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingWorkId, setLoadingWorkId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchWorks = useCallback(async (selectedFilter: 'all' | WorkModuleType) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = selectedFilter === 'all' ? '' : `?moduleType=${encodeURIComponent(selectedFilter)}`;
      const res = await apiFetch(`/api/db/works${qs}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '無法讀取雲端作品資料');
      }
      setWorks(Array.isArray(data.works) ? data.works : []);
    } catch (err: any) {
      setErrorMsg(err?.message || '資料庫連線失敗，請稍後再試。');
      setWorks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorks(filter);
  }, [filter, fetchWorks]);

  const handleOpenWork = async (id: string) => {
    setLoadingWorkId(id);
    try {
      const res = await apiFetch(`/api/db/works/${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '載入作品失敗');
      }
      onLoadWork(data.work);
    } catch (err: any) {
      onNotify(err?.message || '載入作品時發生錯誤', 'error');
    } finally {
      setLoadingWorkId(null);
    }
  };

  const handleDeleteWork = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await apiFetch(`/api/db/works/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '刪除失敗');
      }
      setWorks((prev) => prev.filter((w) => w.id !== id));
      onNotify('已從 MongoDB 資料庫刪除該筆作品紀錄。', 'success');
    } catch (err: any) {
      onNotify(err?.message || '刪除作品失敗', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="space-y-5">
      {/* Filter & Refresh Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white text-[#007A5E] shadow-sm'
                    : 'text-slate-600 hover:text-[#1E293B]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => fetchWorks(filter)}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B] transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>重新整理清單</span>
        </button>
      </div>

      {/* State 1: Loading Skeleton */}
      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-[#007A5E]" />
            <span>正在從 MongoDB 讀取雲端作品紀錄...</span>
          </div>
          <div className="space-y-3">
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="flex h-16 animate-pulse items-center justify-between rounded-lg bg-slate-100 px-4"
              >
                <div className="h-4 w-1/3 rounded bg-slate-200" />
                <div className="h-4 w-24 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* State 2: Error State */}
      {!loading && errorMsg && (
        <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
          <AlertCircle className="mx-auto h-9 w-9 text-red-600" />
          <h3 className="mt-3 text-base font-bold text-[#1E293B]">
            無法載入 MongoDB 資料庫內容
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-600">{errorMsg}</p>
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => fetchWorks(filter)}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#00624B]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>重新連線讀取</span>
            </button>
          </div>
        </div>
      )}

      {/* State 3: Empty State */}
      {!loading && !errorMsg && works.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Database className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-[#1E293B]">
            目前尚無已儲存的雲端作品紀錄
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            在任一功能模組完成作品後，點選「儲存至資料庫」即可將作品與資料安全存放至您的 MongoDB 資料庫，隨時跨裝置載入編輯。
          </p>
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={onJumpToStart}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#00624B]"
            >
              <span>前往建立第一份作品</span>
            </button>
          </div>
        </div>
      )}

      {/* State 4: Populated Table / Cards */}
      {!loading && !errorMsg && works.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">作品預覽與名稱</th>
                  <th className="px-4 py-3">模組類別</th>
                  <th className="px-4 py-3">分店／承辦同仁</th>
                  <th className="px-4 py-3 text-right">建立時間</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {works.map((work) => (
                  <tr key={work.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-16 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                          {work.previewImage ? (
                            <img
                              src={work.previewImage}
                              alt={work.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[11px] font-medium text-slate-400">
                              文字報告
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#1E293B]">
                            {work.title}
                          </div>
                          {work.summary && (
                            <div className="mt-0.5 truncate text-xs text-slate-500">
                              {work.summary}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-[#007A5E]">
                      {MODULE_LABELS[work.moduleType] || work.moduleType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {[work.branchName, work.agentName].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono-num text-xs text-slate-500">
                      {formatDateTime(work.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={loadingWorkId === work.id}
                          onClick={() => handleOpenWork(work.id)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#007A5E] px-3 py-1.5 text-xs font-semibold text-[#007A5E] hover:bg-[#ECFDF5] disabled:opacity-50"
                        >
                          {loadingWorkId === work.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FolderOpen className="h-3.5 w-3.5" />
                          )}
                          <span>載入編輯</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === work.id}
                          onClick={() => handleDeleteWork(work.id)}
                          title="刪除紀錄"
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        >
                          {deletingId === work.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
