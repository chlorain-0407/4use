import React, { useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Trash2,
  UserCheck,
  UserCircle2,
} from 'lucide-react';
import { AgentProfile, ModuleId } from '../types/workspace';
import { readAndResizeImage } from '../utils/imageHelper';

interface TopBarAndProfileProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  profile: AgentProfile;
  onUpdateProfile: (patch: Partial<AgentProfile>) => void;
  profileOpen: boolean;
  onToggleProfile: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const MODULE_TABS: { id: ModuleId; label: string; shortLabel: string }[] = [
  { id: 'personal-ip', label: '01 個人形象與社群圖卡', shortLabel: '01 形象圖卡' },
  { id: 'listing-card', label: '02 個人IP銷售帶看圖卡', shortLabel: '02 帶看圖卡' },
  { id: 'space-staging', label: '03 AI空間變裝對比', shortLabel: '03 空間變裝' },
  { id: 'dual-report', label: '04 屋主議價與買方報告書', shortLabel: '04 雙向報告' },
];

export default function TopBarAndProfile({
  activeModule,
  onSelectModule,
  profile,
  onUpdateProfile,
  profileOpen,
  onToggleProfile,
  onNotify,
}: TopBarAndProfileProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const profileFieldsDone = [
    profile.brand,
    profile.branchName,
    profile.agentName,
    profile.phone || profile.lineId,
  ].filter((v) => v.trim().length > 0).length;

  const handlePortraitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remaining = 3 - profile.uploadedPortraits.length;
    if (remaining <= 0) {
      onNotify('個人正面半身照最多可上傳 3 張，請先刪除舊照再補傳。', 'info');
      return;
    }

    try {
      const selected = files.slice(0, remaining);
      const dataUrls = await Promise.all(selected.map((f) => readAndResizeImage(f, 1200, 0.9)));
      onUpdateProfile({
        uploadedPortraits: [...profile.uploadedPortraits, ...dataUrls],
      });
      onNotify(`已上傳 ${dataUrls.length} 張個人半身照，可於分頁一生成專屬形象／Q版照。`, 'success');
    } catch (err: any) {
      onNotify(err?.message || '照片讀取失敗，請改用 JPG 或 PNG 圖片。', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePortrait = (index: number) => {
    const next = profile.uploadedPortraits.filter((_, idx) => idx !== index);
    onUpdateProfile({ uploadedPortraits: next });
  };

  const handleUsePortraitDirectly = (photoUrl: string) => {
    onUpdateProfile({
      activeIpPhoto: photoUrl,
      activeIpLabel: '個人正面半身照',
    });
    onNotify('已將此照片設為全站專屬 IP 照，分頁一與分頁二將自動套用。', 'success');
  };

  return (
    <div className="no-print">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => onSelectModule('personal-ip')}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007A5E]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#007A5E] text-sm font-extrabold text-white">
              太
            </span>
            <span className="text-base font-bold tracking-tight text-[#1E293B] sm:text-lg">
              太平洋房屋 AI 工作台
            </span>
          </button>

          {/* Zone 2: 4 concise single-line navigation tabs */}
          <nav
            aria-label="主要功能模組"
            className="hidden items-center gap-6 lg:flex"
          >
            {MODULE_TABS.map((tab) => {
              const isActive = activeModule === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectModule(tab.id)}
                  className={`relative whitespace-nowrap shrink-0 py-5 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'text-[#007A5E]'
                      : 'text-slate-600 hover:text-[#1E293B]'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#007A5E]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary workspace action (Profile & IP Library drawer toggle) */}
          <button
            type="button"
            onClick={onToggleProfile}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#00624B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007A5E] focus-visible:ring-offset-2"
          >
            <UserCircle2 className="h-4 w-4 shrink-0" />
            <span>個人檔案與 IP 庫</span>
            <span className="font-mono-num text-xs text-emerald-100">
              {profileFieldsDone}/4
            </span>
            {profileOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" />
            )}
          </button>
        </div>

        {/* Tablet / Mobile Secondary Navigation Strip */}
        <div className="border-t border-slate-100 bg-white lg:hidden">
          <div className="mx-auto flex max-w-[1440px] items-center gap-1 overflow-x-auto px-4 py-2">
            {MODULE_TABS.map((tab) => {
              const isActive = activeModule === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectModule(tab.id)}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#007A5E] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#1E293B]'
                  }`}
                >
                  {tab.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Collapsible Shared Top Panel: Personal Profile & IP Asset Library */}
      {profileOpen && (
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#1E293B]">
                  個人檔案與 IP 資產庫
                </h2>
                <p className="text-xs text-slate-500">
                  填寫一次即自動帶入四大模組；所有資料僅暫存於本次瀏覽階段，重新整理即自動清空重置。
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleProfile}
                className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#1E293B]"
              >
                收合面板
              </button>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              {/* Left: 5 Core Identity Fields */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-5 xl:col-span-7">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    品牌名稱
                  </label>
                  <input
                    type="text"
                    value={profile.brand}
                    onChange={(e) => onUpdateProfile({ brand: e.target.value })}
                    placeholder="例：太平洋房屋"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    分店名稱
                  </label>
                  <input
                    type="text"
                    value={profile.branchName}
                    onChange={(e) => onUpdateProfile({ branchName: e.target.value })}
                    placeholder="例：信義敦南加盟店"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    同仁姓名
                  </label>
                  <input
                    type="text"
                    value={profile.agentName}
                    onChange={(e) => onUpdateProfile({ agentName: e.target.value })}
                    placeholder="例：陳明宏"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    聯絡電話
                  </label>
                  <input
                    type="tel"
                    value={profile.phone}
                    onChange={(e) => onUpdateProfile({ phone: e.target.value })}
                    placeholder="例：0912-345-678"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    LINE ID
                  </label>
                  <input
                    type="text"
                    value={profile.lineId}
                    onChange={(e) => onUpdateProfile({ lineId: e.target.value })}
                    placeholder="例：@pacific_chen"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
              </div>

              {/* Right: Uploaded Half-body Portraits (1-3) + Active Saved IP Slot */}
              <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between xl:col-span-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      個人正面半身照（{profile.uploadedPortraits.length}/3 張）
                    </span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handlePortraitUpload}
                      className="hidden"
                    />
                    {profile.uploadedPortraits.length < 3 && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#007A5E] hover:text-[#00624B]"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        <span>上傳照片</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    {profile.uploadedPortraits.map((src, idx) => (
                      <div
                        key={idx}
                        className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                      >
                        <img
                          src={src}
                          alt={`個人正面半身照 ${idx + 1}`}
                          className="h-full w-full object-cover object-top"
                        />
                        <div className="absolute inset-0 flex items-center justify-center gap-1 bg-slate-900/60 opacity-0 transition-opacity group-hover:opacity-100">
                          <button
                            type="button"
                            title="直接設為專屬 IP 照"
                            onClick={() => handleUsePortraitDirectly(src)}
                            className="rounded bg-[#007A5E] p-1 text-white hover:bg-[#00624B]"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="刪除照片"
                            onClick={() => handleRemovePortrait(idx)}
                            className="rounded bg-red-600 p-1 text-white hover:bg-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {profile.uploadedPortraits.length < 3 && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-500 transition-colors hover:border-[#007A5E] hover:bg-emerald-50/40 hover:text-[#007A5E]"
                      >
                        <ImagePlus className="h-4 w-4" />
                        <span className="mt-1 text-[11px] font-medium">補傳</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Saved Shared IP Portrait Preview */}
                <div className="flex shrink-0 items-center gap-3 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                    {profile.activeIpPhoto ? (
                      <img
                        src={profile.activeIpPhoto}
                        alt="已儲存專屬 IP 照"
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[11px] font-medium text-slate-400">
                        未設定
                      </div>
                    )}
                  </div>
                  <div className="min-w-[116px]">
                    <div className="text-xs font-bold text-[#1E293B]">
                      全站專屬 IP 照
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {profile.activeIpPhoto
                        ? profile.activeIpLabel || '已連動至分頁二'
                        : '請於分頁一生成或設定'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
