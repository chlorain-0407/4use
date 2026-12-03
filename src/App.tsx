import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import {
  AgentProfile,
  DualReportInput,
  DualReportOutput,
  ListingCardState,
  ModuleId,
  RoomStagingItem,
  SavedWorkRecord,
  SocialCardState,
  WorkModuleType,
} from './types/workspace';
import TopBarAndProfile from './components/TopBarAndProfile';
import Module1PersonalIP from './components/Module1PersonalIP';
import Module2ListingCard from './components/Module2ListingCard';
import Module3SpaceStaging from './components/Module3SpaceStaging';
import Module4DualReport from './components/Module4DualReport';
import SavedWorksView from './components/SavedWorksView';
import { isValidLoanRatio } from './utils/mortgage';
import { getReportSourceKey } from './utils/reportSource';
import { apiFetch, POINTS_REQUIRED_EVENT } from './utils/apiFetch';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

const MODULE_META: Record<ModuleId, { title: string; subtitle: string }> = {
  'personal-ip': {
    title: '01. 個人形象／Q 版照與社群應用圖卡',
    subtitle:
      '套用個人原照或試用 AI 形象照，搭配關懷文案與商務版型製作社群圖卡。',
  },
  'listing-card': {
    title: '02. 結合個人 IP 之銷售帶看圖卡',
    subtitle:
      '上傳物件實景照並由 AI 提煉主標題與核心賣點，自動嵌入個人 IP 形象照與預約賞屋專線，支援 9:16 與 4:5 直式版型。',
  },
  'space-staging': {
    title: '03. AI 空間變裝前後對比工具',
    subtitle:
      '預覽室內原照、試用 AI 空間變裝，並比對原照與變裝結果。',
  },
  'dual-report': {
    title: '04. 屋主議價與買方銷售雙向報告書',
    subtitle:
      '單一物件一次輸入，同步產出屋主議價分析與買方銷售簡報，整合空間變裝對比圖、前端精準房貸月付試算與 A4 列印分頁。',
  },
  'saved-works': {
    title: '05. MongoDB 雲端作品紀錄庫',
    subtitle:
      '所有作品與個人檔案皆透過 Node.js 後端安全存放於您的 MongoDB 資料庫，支援依模組篩選、一鍵載入編輯與管理刪除。',
  },
};

const DEFAULT_REPORT_INPUT: DualReportInput = {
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
};

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('personal-ip');
  const [pointsNotice, setPointsNotice] = useState<{ upgradeUrl: string | null } | null>(null);
  useEffect(() => {
    const showPointsNotice = (event: Event) => {
      setPointsNotice((event as CustomEvent<{ upgradeUrl: string | null }>).detail);
    };
    window.addEventListener(POINTS_REQUIRED_EVENT, showPointsNotice);
    return () => window.removeEventListener(POINTS_REQUIRED_EVENT, showPointsNotice);
  }, []);
  const [profileOpen, setProfileOpen] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);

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

  const [reportInput, setReportInput] = useState<DualReportInput>(DEFAULT_REPORT_INPUT);
  const [reportDraft, setReportDraft] = useState<{
    output: DualReportOutput;
    sourceKey: string;
    verifiedSource: boolean;
  } | null>(null);
  const currentReportSourceKey = getReportSourceKey(reportInput);
  const reportMatchesInput = reportDraft?.sourceKey === currentReportSourceKey;
  const reportOutput = reportMatchesInput ? reportDraft?.output ?? null : null;
  const reportNeedsUpdate = Boolean(reportDraft && !reportMatchesInput);
  const reportNeedsReview = Boolean(reportDraft && reportMatchesInput && !reportDraft.verifiedSource);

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

  // Unified MongoDB Save via Server-Side API (/api/db/works)
  const saveWorkToMongo = useCallback(
    async (
      moduleType: WorkModuleType,
      title: string,
      summary: string,
      previewImage: string | null,
      payload: Record<string, unknown>
    ) => {
      try {
        const res = await apiFetch('/api/db/works', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            moduleType,
            title,
            summary,
            branchName: profile.branchName,
            agentName: profile.agentName,
            previewImage,
            payload,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || '儲存至資料庫失敗');
        }
        notify(`已將「${title}」儲存至 MongoDB 資料庫，可於「05 作品紀錄」隨時載入。`, 'success');
      } catch (err: any) {
        notify(err?.message || '儲存至 MongoDB 失敗，請稍後再試。', 'error');
      }
    },
    [profile.branchName, profile.agentName, notify]
  );

  // Restore saved MongoDB work directly back into its module
  const handleLoadWorkFromMongo = useCallback(
    (work: SavedWorkRecord) => {
      const p = work.payload || {};
      if (work.moduleType === 'social_card' && p.social) {
        setSocial((prev) => ({ ...prev, ...p.social }));
        setActiveModule('personal-ip');
        notify(`已載入作品「${work.title}」至分頁一。`, 'success');
      } else if (work.moduleType === 'listing_card' && p.listing) {
        setListing((prev) => ({ ...prev, ...p.listing }));
        setActiveModule('listing-card');
        notify(`已載入作品「${work.title}」至分頁二。`, 'success');
      } else if (work.moduleType === 'space_staging' && Array.isArray(p.stagedRooms)) {
        setStagedRooms(p.stagedRooms);
        setActiveModule('space-staging');
        notify(`已載入空間變裝作品「${work.title}」至分頁三。`, 'success');
      } else if (work.moduleType === 'dual_report' && p.reportInput) {
        const savedInput = { ...DEFAULT_REPORT_INPUT, ...p.reportInput };
        const savedSourceKey = typeof p.reportSourceKey === 'string' ? p.reportSourceKey : null;
        setReportInput(savedInput);
        setReportDraft(p.reportOutput ? {
          output: p.reportOutput,
          sourceKey: savedSourceKey ?? getReportSourceKey(savedInput),
          verifiedSource: savedSourceKey !== null,
        } : null);
        setActiveModule('dual-report');
        notify(`已載入雙向報告書「${work.title}」至分頁四。`, 'success');
      } else {
        notify('作品資料格式不完整，無法載入。', 'error');
      }
    },
    [notify]
  );

  const currentMeta = MODULE_META[activeModule];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B]">
      {pointsNotice && (
        <div role="status" className="no-print flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-4 py-3 text-sm text-amber-950">
          <span>點數不足</span>
          {pointsNotice.upgradeUrl && <a className="font-semibold underline" href={pointsNotice.upgradeUrl}>前往升級</a>}
          <button type="button" onClick={() => setPointsNotice(null)} aria-label="關閉點數提示"><X className="h-4 w-4" /></button>
        </div>
      )}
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
            onSaveToDb={(previewImage) => {
              const fest =
                social.purpose === 'festival'
                  ? social.festivalPreset === '自訂節日'
                    ? social.customFestival.trim() || '佳節'
                    : social.festivalPreset
                  : social.purpose === 'cover'
                  ? 'LINE／FB 社群封面'
                  : '早安問候圖卡';
              const title = social.headline.trim() || `${fest}社群圖卡`;
              return saveWorkToMongo(
                'social_card',
                title,
                `${fest} · 版型 ${social.template}`,
                previewImage,
                { social }
              );
            }}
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
            onSaveToDb={(previewImage) => {
              const title =
                listing.headline.trim() || listing.communityName.trim() || '銷售帶看圖卡';
              const summary = [
                listing.priceWan ? `${listing.priceWan}萬` : '',
                listing.totalPing ? `${listing.totalPing}坪` : '',
                listing.layout,
              ]
                .filter(Boolean)
                .join(' · ');
              return saveWorkToMongo('listing_card', title, summary, previewImage, { listing });
            }}
            onNotify={notify}
          />
        )}

        {activeModule === 'space-staging' && (
          <Module3SpaceStaging
            profile={profile}
            items={stagedRooms}
            onChangeItems={setStagedRooms}
            onSaveToDb={() => {
              const reviewedRooms = stagedRooms.filter((r) => r.structureReviewed && r.stagedCompliantUrl);
              const firstStaged = reviewedRooms[0];
              if (!firstStaged) return Promise.resolve();
              const title = `AI 空間變裝・${firstStaged.roomType}（${firstStaged.interiorStyle}）`;
              return saveWorkToMongo(
                'space_staging',
                title,
                `共 ${reviewedRooms.length} 張室內空間對比紀錄`,
                firstStaged.stagedCompliantUrl,
                { stagedRooms: reviewedRooms }
              );
            }}
            onNotify={notify}
          />
        )}

        {activeModule === 'dual-report' && (
          <Module4DualReport
            profile={profile}
            input={reportInput}
            onUpdateInput={handleUpdateReportInput}
            output={reportOutput}
            reportNeedsUpdate={reportNeedsUpdate}
            reportNeedsReview={reportNeedsReview}
            onSetOutput={(output, sourceKey) => setReportDraft({ output, sourceKey, verifiedSource: true })}
            stagedRooms={stagedRooms}
            onJumpToModule3={() => setActiveModule('space-staging')}
            onSaveToDb={async () => {
              if (!reportOutput || reportNeedsReview || !isValidLoanRatio(reportInput.loanRatioPercent)) return;
              const title = reportInput.propertyName.trim() || '屋主議價與買方銷售雙向報告書';
              const summary = [
                reportInput.askingPriceWan ? `開價 ${reportInput.askingPriceWan}萬` : '',
                reportInput.buildingPing ? `${reportInput.buildingPing}坪` : '',
                reportInput.layout,
              ]
                .filter(Boolean)
                .join(' · ');
              return saveWorkToMongo('dual_report', title, summary, null, {
                reportInput,
                reportOutput,
                reportSourceKey: currentReportSourceKey,
              });
            }}
            onNotify={notify}
          />
        )}

        {activeModule === 'saved-works' && (
          <SavedWorksView
            onLoadWork={handleLoadWorkFromMongo}
            onJumpToStart={() => setActiveModule('personal-ip')}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="no-print mt-12 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>太平洋房屋 2026 AI 一站式工作台</span>
          <span>全端 Node.js 後端架構 · 個人檔案與作品資料安全存放於 MongoDB 資料庫</span>
        </div>
      </footer>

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
