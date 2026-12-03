import { apiFetch } from '../utils/apiFetch';
import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  UserCheck,
  Wand2,
} from 'lucide-react';
import {
  AgentProfile,
  IpStyle,
  SocialCardPurpose,
  SocialCardState,
  SocialCardTemplate,
} from '../types/workspace';
import { renderSocialCardCanvas } from '../utils/canvasRenderers';
import { evaluateModule1Checks } from '../utils/checklists';
import { triggerDownload } from '../utils/imageHelper';
import ChecklistPanel from './ChecklistPanel';

interface Module1PersonalIPProps {
  profile: AgentProfile;
  onUpdateProfile: (patch: Partial<AgentProfile>) => void;
  social: SocialCardState;
  onUpdateSocial: (patch: Partial<SocialCardState>) => void;
  onOpenProfilePanel: () => void;
  onSaveToDb: (previewImage: string | null) => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const IP_STYLES: { id: IpStyle; title: string; desc: string }[] = [
  {
    id: 'business',
    title: '專業房仲商務形象照',
    desc: '自然光、正裝、親切專業神韻',
  },
  {
    id: 'chibi_3d',
    title: '個人 Q 版 3D 公仔照',
    desc: '立體公仔質感，保留五官神韻',
  },
  {
    id: 'chibi_illust',
    title: '個人 Q 版質感插畫照',
    desc: '溫潤手繪插畫，高辨識親切感',
  },
];

const PURPOSES: { id: SocialCardPurpose; label: string; ratioHint: string }[] = [
  { id: 'festival', label: '節日賀圖', ratioHint: '1:1 社群方圖' },
  { id: 'morning', label: '早安／日常問候圖卡', ratioHint: '1:1 LINE 問候' },
  { id: 'cover', label: '個人 LINE／FB 社群封面圖', ratioHint: '16:9 橫式封面' },
];

const FESTIVAL_PRESETS = ['中秋節', '聖誕節', '農曆新年', '端午節', '自訂節日'];

const TEMPLATES: { id: SocialCardTemplate; name: string; desc: string }[] = [
  { id: 'classic', name: '經典商務典雅', desc: '明亮白底搭配太平洋綠重點框' },
  { id: 'editorial', name: '質感深藍精品', desc: '深色高對比雜誌雙欄圓框設計' },
  { id: 'warm', name: '暖光滿版浮框', desc: '全滿版應景視覺搭配質感浮卡' },
];

export default function Module1PersonalIP({
  profile,
  onUpdateProfile,
  social,
  onUpdateSocial,
  onOpenProfilePanel,
  onSaveToDb,
  onNotify,
}: Module1PersonalIPProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [portraitCandidate, setPortraitCandidate] = useState<{
    imageUrl: string;
    referenceUrl: string;
    styleLabel: string;
  } | null>(null);
  const [loadingIp, setLoadingIp] = useState(false);
  const [loadingSlogans, setLoadingSlogans] = useState(false);
  const [loadingBg, setLoadingBg] = useState(false);
  const [savingDb, setSavingDb] = useState(false);

  const checks = evaluateModule1Checks(profile, social);

  // Re-render live Canvas preview whenever inputs or template change
  useEffect(() => {
    let active = true;
    const draw = async () => {
      if (!canvasRef.current || !active) return;
      await renderSocialCardCanvas(canvasRef.current, profile, social);
    };
    draw();
    return () => {
      active = false;
    };
  }, [profile, social]);

  const activeFestivalName =
    social.festivalPreset === '自訂節日'
      ? social.customFestival.trim() || '佳節'
      : social.festivalPreset;

  const handleGenerateIp = async () => {
    if (profile.uploadedPortraits.length === 0) {
      onOpenProfilePanel();
      onNotify('請先在上方「個人檔案與 IP 資產庫」上傳 1～3 張個人正面半身照。', 'info');
      return;
    }

    const photos = profile.uploadedPortraits.slice(0, 3);
    const style = social.ipStyle;
    const styleLabel = IP_STYLES.find((item) => item.id === style)?.title || 'AI 專屬 IP 照';
    setPortraitCandidate(null);
    setLoadingIp(true);
    try {
      const res = await apiFetch('/api/ai/generate-ip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photos,
          style,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '生成失敗，請稍後再試');
      }
      setPortraitCandidate({ imageUrl: data.imageDataUrl, referenceUrl: photos[0], styleLabel });
      onNotify('試用結果可供比對。確認後可套用至圖卡。', 'info');
    } catch (err: any) {
      onNotify(err?.message || '生成個人形象照時發生錯誤', 'error');
    } finally {
      setLoadingIp(false);
    }
  };

  const handleSaveAsActiveIp = (photoUrl: string, label: string, generated = false) => {
    setPortraitCandidate(null);
    onUpdateSocial({ generatedIpPhoto: generated ? photoUrl : null });
    onUpdateProfile({
      activeIpPhoto: photoUrl,
      activeIpLabel: label,
    });
    onNotify('已設為您的專屬 IP 照！分頁二銷售帶看圖卡將自動套用。', 'success');
  };

  const handleGenerateSlogans = async () => {
    setLoadingSlogans(true);
    try {
      const res = await apiFetch('/api/ai/generate-greeting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: social.purpose,
          festivalName: activeFestivalName,
          agentName: profile.agentName,
          branchName: profile.branchName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '標語生成失敗');
      }
      const slogans = data.slogans || [];
      if (slogans.length > 0) {
        onUpdateSocial({
          slogans,
          selectedSloganIndex: 0,
          headline: slogans[0].headline,
          subcopy: slogans[0].subcopy,
        });
        onNotify('已生成 3 句溫暖關懷標語，點選即可切換或自由微調。', 'success');
      }
    } catch (err: any) {
      onNotify(err?.message || '文案生成失敗，請稍後重試', 'error');
    } finally {
      setLoadingSlogans(false);
    }
  };

  const handleGenerateBackground = async () => {
    setLoadingBg(true);
    try {
      const res = await apiFetch('/api/ai/generate-bg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: social.purpose,
          festivalName: activeFestivalName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '背景圖生成失敗');
      }
      onUpdateSocial({ aiBackgroundUrl: data.imageDataUrl });
      onNotify('無字應景背景圖已合成至右側 Canvas 圖卡。', 'success');
    } catch (err: any) {
      onNotify(err?.message || '應景背景生成失敗', 'error');
    } finally {
      setLoadingBg(false);
    }
  };

  const handleDownload = async (format: 'jpeg' | 'png') => {
    if (!canvasRef.current) return;
    await renderSocialCardCanvas(canvasRef.current, profile, social);
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvasRef.current.toDataURL(mime, 0.94);
    const namePart = profile.agentName.trim() || '太平洋房屋顧問';
    const purposePart =
      social.purpose === 'festival'
        ? activeFestivalName
        : social.purpose === 'cover'
        ? '社群封面'
        : '早安問候';
    triggerDownload(dataUrl, `${namePart}_${purposePart}圖卡.${format === 'png' ? 'png' : 'jpg'}`);
    onNotify(`已下載高解析度 ${format.toUpperCase()} 圖卡。`, 'success');
  };

  const currentIpPreview = profile.activeIpPhoto || social.generatedIpPhoto;

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
      {/* Left Workflow Column (Steps 1-3 Controls) */}
      <div className="space-y-6 xl:col-span-6">
        {/* Step 1: Generate Personal IP Portrait */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E293B]">
                01. 生成個人形象／Q 版 IP 主體照
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                平台 AI 會生成並比對原照，兩個步驟可能使用點數。請確認五官相似後再套用。
              </p>
            </div>
            <span className="shrink-0 text-xs font-medium text-slate-500">
              已傳 {profile.uploadedPortraits.length} 張參考照
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {IP_STYLES.map((st) => {
              const selected = social.ipStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onUpdateSocial({ ipStyle: st.id })}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? 'border-[#007A5E] bg-[#ECFDF5] text-[#1E293B]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold">{st.title}</div>
                  <div className="mt-1 text-xs text-slate-500">{st.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={loadingIp}
              onClick={handleGenerateIp}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#00624B] disabled:opacity-60"
            >
              {loadingIp ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              <span>{loadingIp ? '正在生成個人 IP 照...' : '生成 AI 個人形象／Q 版照'}</span>
            </button>

            {profile.uploadedPortraits.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  handleSaveAsActiveIp(profile.uploadedPortraits[0], '個人正面半身照')
                }
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <UserCheck className="h-4 w-4 text-[#007A5E]" />
                <span>直接套用上傳原照</span>
              </button>
            )}
          </div>

          {portraitCandidate && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <figure>
                  <img src={portraitCandidate.referenceUrl} alt="本次送出的第一張原照" className="aspect-square w-full rounded-lg border border-slate-200 bg-slate-50 object-contain" />
                  <figcaption className="mt-1 text-xs text-slate-600">第一張參考原照</figcaption>
                </figure>
                <figure>
                  <img src={portraitCandidate.imageUrl} alt="待比對的 AI 生成照" className="aspect-square w-full rounded-lg border border-slate-200 bg-slate-50 object-contain" />
                  <figcaption className="mt-1 text-xs text-slate-600">AI 試用結果，待確認</figcaption>
                </figure>
              </div>
              <button
                type="button"
                onClick={() => handleSaveAsActiveIp(portraitCandidate.imageUrl, portraitCandidate.styleLabel, true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1E293B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Check className="h-3.5 w-3.5" /> 確認後套用生成照
              </button>
            </div>
          )}

          {currentIpPreview && (
            <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4">
              <img src={currentIpPreview} alt="目前圖卡使用的照片" className="h-16 w-16 rounded-lg border border-slate-200 object-cover object-top" />
              <span className="text-sm font-semibold text-[#1E293B]">目前圖卡使用的照片</span>
            </div>
          )}
        </section>

        {/* Step 2: Card Purpose & Warm AI Slogans */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-[#1E293B]">
            02. 選擇圖卡用途與 AI 溫暖關懷文案
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            由 AI 研究所平台撰寫 3 句自然不生硬的問候標語，點選即可套用並自由微調。
          </p>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PURPOSES.map((p) => {
              const active = social.purpose === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    onUpdateSocial({
                      purpose: p.id,
                      // Clear mismatched aspect AI bg when switching between 16:9 and 1:1
                      aiBackgroundUrl:
                        (p.id === 'cover') !== (social.purpose === 'cover')
                          ? null
                          : social.aiBackgroundUrl,
                    })
                  }
                  className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#007A5E] bg-[#ECFDF5] text-[#1E293B]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold">{p.label}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{p.ratioHint}</div>
                </button>
              );
            })}
          </div>

          {social.purpose === 'festival' && (
            <div className="mt-4 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {FESTIVAL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateSocial({ festivalPreset: preset })}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      social.festivalPreset === preset
                        ? 'bg-[#1E293B] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              {social.festivalPreset === '自訂節日' && (
                <input
                  type="text"
                  value={social.customFestival}
                  onChange={(e) => onUpdateSocial({ customFestival: e.target.value })}
                  placeholder="請輸入節日名稱，例：母親節、冬至、立秋"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={loadingSlogans}
              onClick={handleGenerateSlogans}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#1E293B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              {loadingSlogans ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{loadingSlogans ? 'AI 撰寫中...' : 'AI 生成 3 句關懷標語'}</span>
            </button>
          </div>

          {social.slogans.length > 0 && (
            <div className="mt-4 space-y-2">
              {social.slogans.map((s, idx) => {
                const isSelected = social.selectedSloganIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      onUpdateSocial({
                        selectedSloganIndex: idx,
                        headline: s.headline,
                        subcopy: s.subcopy,
                      })
                    }
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[#007A5E] bg-[#ECFDF5]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#1E293B]">{s.headline}</span>
                      <span className="shrink-0 text-xs font-medium text-[#007A5E]">{s.tone}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{s.subcopy}</p>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                圖卡主標語（可直接手動微調）
              </label>
              <input
                type="text"
                value={social.headline}
                onChange={(e) => onUpdateSocial({ headline: e.target.value })}
                placeholder="例：月圓人團圓，願每個回家的路都充滿暖光"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                溫暖副標語
              </label>
              <input
                type="text"
                value={social.subcopy}
                onChange={(e) => onUpdateSocial({ subcopy: e.target.value })}
                placeholder="例：歲月靜好，祝福您與摯愛家人平安順心、佳節愉快"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>
          </div>
        </section>

        {/* Step 3: Template Switcher & AI Background */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-[#1E293B]">
            03. 選擇商務版型與應景背景
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            支援 3 款商務版型即時切換，所有繁體中文與品牌聯絡資訊皆由 Canvas 精準繪製零亂碼。
          </p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {TEMPLATES.map((tpl) => {
              const active = social.template === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onUpdateSocial({ template: tpl.id })}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? 'border-[#007A5E] bg-[#ECFDF5] text-[#1E293B]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold">{tpl.name}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{tpl.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={loadingBg}
              onClick={handleGenerateBackground}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-[#007A5E] bg-white px-4 py-2 text-sm font-semibold text-[#007A5E] transition-colors hover:bg-[#ECFDF5] disabled:opacity-60"
            >
              {loadingBg ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ImageIcon className="h-4 w-4" />
              )}
              <span>{loadingBg ? '生成無字應景背景...' : 'AI 生成應景無字背景圖'}</span>
            </button>

            {social.aiBackgroundUrl && (
              <button
                type="button"
                onClick={() => onUpdateSocial({ aiBackgroundUrl: null })}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>恢復內建商務背景</span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Right Live Canvas Preview + Verification Checklist + Download */}
      <div className="space-y-5 xl:col-span-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                Canvas 高解析度圖卡即時預覽
              </h3>
              <p className="text-xs text-slate-500">
                {social.purpose === 'cover'
                  ? '輸出尺寸：1600 × 900 px（16:9 LINE／FB 封面）'
                  : '輸出尺寸：1200 × 1200 px（1:1 社群與 LINE 問候圖）'}
              </p>
            </div>
            <span className="text-xs font-medium text-slate-500">
              自動帶入品牌與聯絡方式
            </span>
          </div>

          <div className="flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-3">
            <canvas
              ref={canvasRef}
              className="max-h-[540px] w-full rounded object-contain shadow-sm"
            />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start">
            <div className="md:col-span-7">
              <ChecklistPanel items={checks} />
            </div>
            <div className="flex flex-col gap-2.5 md:col-span-5">
              <button
                type="button"
                onClick={() => handleDownload('jpeg')}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#00624B]"
              >
                <Download className="h-4 w-4" />
                <span>下載高畫質 JPG</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('png')}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#1E293B] transition-colors hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                <span>下載無損 PNG</span>
              </button>
              <button
                type="button"
                disabled={savingDb}
                onClick={async () => {
                  setSavingDb(true);
                  try {
                    const preview = canvasRef.current
                      ? canvasRef.current.toDataURL('image/jpeg', 0.72)
                      : null;
                    await onSaveToDb(preview);
                  } finally {
                    setSavingDb(false);
                  }
                }}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#007A5E] bg-white px-4 py-2.5 text-sm font-semibold text-[#007A5E] transition-colors hover:bg-[#ECFDF5] disabled:opacity-50"
              >
                {savingDb ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{savingDb ? '儲存中...' : '儲存作品至 MongoDB'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
