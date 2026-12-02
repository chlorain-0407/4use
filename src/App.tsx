import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import {
  AgentProfile,
  DualReportInput,
  DualReportOutput,
  ListingCardState,
  ModuleId,
  RoomStagingItem,
  SocialCardState,
} from './types/workspace';
import TopBarAndProfile from './components/TopBarAndProfile';
import Module1PersonalIP from './components/Module1PersonalIP';
import Module2ListingCard from './components/Module2ListingCard';
import Module3SpaceStaging from './components/Module3SpaceStaging';
import Module4DualReport from './components/Module4DualReport';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

const MODULE_META: Record<ModuleId, { title: string; subtitle: string }> = {
  'personal-ip': {
    title: '01. 個人形象／Q 版照與社群應用圖卡',
    subtitle:
      '由正面半身照生成商務形象照或個人 Q 版公仔照，搭配 AI 溫暖關懷文案與 3 款商務版型，Canvas 高畫質匯出零亂碼。',
  },
  'listing-card': {
    title: '02. 結合個人 IP 之銷售帶看圖卡',
    subtitle:
      '上傳物件實景照並由 AI 提煉主標題與核心賣點，自動嵌入個人 IP 形象照與預約賞屋專線，支援 9:16 與 4:5 直式版型。',
  },
  'space-staging': {
    title: '03. AI 空間變裝前後對比工具',
    subtitle:
      '一鍵校正視角、提亮採光、清空雜物並配置擬真軟裝，嚴格鎖定原格局結構與強制壓印合規警語，自動帶入買方報告書。',
  },
  'dual-report': {
    title: '04. 屋主議價與買方銷售雙向報告書',
    subtitle:
      '單一物件一次輸入，同步產出屋主議價分析與買方銷售簡報，整合空間變裝對比圖、前端精準房貸月付試算與 A4 列印分頁。',
  },
};

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('personal-ip');
  const [profileOpen, setProfileOpen] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Pure in-memory session state (no localStorage/DB; refreshes cleanly reset everything)
  const [profile, setProfile] = useState<AgentProfile>({
    brand: '太平洋房屋',
    branchName: '',
    agentName: '',
    phone: '',
    lineId: '',
    uploadedPortraits: [],
    activeIpPhoto: null,
    activeIpLabel: '',
  });

  const [social, setSocial] = useState<SocialCardState>({
    ipStyle: 'business',
    generatedIpPhoto: null,
    purpose: 'festival',
    festivalPreset: '中秋節',
    customFestival: '',
    slogans: [],
    selectedSloganIndex: -1,
    headline: '',
    subcopy: '',
    aiBackgroundUrl: null,
    template: 'classic',
  });

  const [listing, setListing] = useState<ListingCardState>({
    photos: [],
    primaryPhotoIndex: 0,
    communityName: '',
    priceWan: '',
    totalPing: '',
    layout: '',
    floor: '',
    keywords: '',
    headline: '',
    subheadline: '',
    highlights: ['', '', '', ''],
    aspect: '9:16',
    template: 'pacific',
  });

  const [stagedRooms, setStagedRooms] = useState<RoomStagingItem[]>([]);

  const [reportInput, setReportInput] = useState<DualReportInput>({
    propertyName: '',
    askingPriceWan: '',
    buildingPing: '',
    layout: '',
    buildingAge: '',
    propertyStrengths: '',
    recentComps: '',
    activeCompetitors: '',
    avgDaysOnMarket: '',
    marketObservation: '',
    transport: '',
    schoolDistrict: '',
    commercialArea: '',
    futureDevelopment: '',
    estimatedDealPriceWan: '',
    loanRatioPercent: 80,
    annualRatePercent: 2.2,
    loanYears: 30,
    graceYears: 0,
  });

  const [reportOutput, setReportOutput] = useState<DualReportOutput | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast((curr) => (curr?.id === toast.id ? null : curr)),
      toast.type === 'error' ? 7000 : 4200
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleUpdateProfile = useCallback((patch: Partial<AgentProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateSocial = useCallback((patch: Partial<SocialCardState>) => {
    setSocial((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateListing = useCallback((patch: Partial<ListingCardState>) => {
    setListing((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateReportInput = useCallback((patch: Partial<DualReportInput>) => {
    setReportInput((prev) => ({ ...prev, ...patch }));
  }, []);

  const currentMeta = MODULE_META[activeModule];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B]">
      <TopBarAndProfile
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        profile={profile}
        onUpdateProfile={handleUpdateProfile}
        profileOpen={profileOpen}
        onToggleProfile={() => setProfileOpen((o) => !o)}
        onNotify={notify}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Clean Module Heading */}
        <div className="no-print mb-6 border-b border-slate-200 pb-4">
          <h1 className="text-xl font-extrabold tracking-tight text-[#1E293B] sm:text-2xl">
            {currentMeta.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{currentMeta.subtitle}</p>
        </div>

        {activeModule === 'personal-ip' && (
          <Module1PersonalIP
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            social={social}
            onUpdateSocial={handleUpdateSocial}
            onOpenProfilePanel={() => setProfileOpen(true)}
            onNotify={notify}
          />
        )}

        {activeModule === 'listing-card' && (
          <Module2ListingCard
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            listing={listing}
            onUpdateListing={handleUpdateListing}
            onJumpToModule1={() => setActiveModule('personal-ip')}
            onNotify={notify}
          />
        )}

        {activeModule === 'space-staging' && (
          <Module3SpaceStaging
            profile={profile}
            items={stagedRooms}
            onChangeItems={setStagedRooms}
            onNotify={notify}
          />
        )}

        {activeModule === 'dual-report' && (
          <Module4DualReport
            profile={profile}
            input={reportInput}
            onUpdateInput={handleUpdateReportInput}
            output={reportOutput}
            onSetOutput={setReportOutput}
            stagedRooms={stagedRooms}
            onJumpToModule3={() => setActiveModule('space-staging')}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="no-print mt-12 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>太平洋房屋 2026 AI 一站式工作台</span>
          <span>
            全站不保留個人資料與圖檔，重新整理頁面即自動清空重置。
          </span>
        </div>
      </footer>

      {/* Non-blocking Toast Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-lg"
        >
          {toast.type === 'success' && (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#007A5E]" />
          )}
          {toast.type === 'error' && (
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          )}
          {toast.type === 'info' && (
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
          )}
          <p className="flex-1 text-sm leading-snug text-[#1E293B]">{toast.message}</p>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="關閉提示"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
