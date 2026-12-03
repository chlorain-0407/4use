import { apiFetch } from '../utils/apiFetch';
import PropertyImportPanel from './PropertyImportPanel';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  ImagePlus,
  Loader2,
  Save,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AgentProfile,
  ListingAspect,
  ListingCardState,
  ListingTemplate,
} from '../types/workspace';
import { renderListingCardCanvas } from '../utils/canvasRenderers';
import { evaluateModule2Checks } from '../utils/checklists';
import { readAndResizeImage, triggerDownload } from '../utils/imageHelper';
import ChecklistPanel from './ChecklistPanel';

interface Module2ListingCardProps {
  profile: AgentProfile;
  onUpdateProfile: (patch: Partial<AgentProfile>) => void;
  listing: ListingCardState;
  onUpdateListing: (patch: Partial<ListingCardState>) => void;
  onJumpToModule1: () => void;
  onSaveToDb: (previewImage: string | null) => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const TEMPLATES: { id: ListingTemplate; name: string; desc: string }[] = [
  { id: 'pacific', name: '太平洋綠旗艦版', desc: '專業商務綠與白底高對比結構' },
  { id: 'slate', name: '深藍灰高端精品版', desc: '沉穩深色底襯托豪宅與高總價質感' },
  { id: 'minimal', name: '清新白底現代版', desc: '極簡留白風格，適合首購與文青物件' },
];

export default function Module2ListingCard({
  profile,
  onUpdateProfile,
  listing,
  onUpdateListing,
  onJumpToModule1,
  onSaveToDb,
  onNotify,
}: Module2ListingCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const quickIpInputRef = useRef<HTMLInputElement>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [savingDb, setSavingDb] = useState(false);

  const checks = evaluateModule2Checks(profile, listing);
  const hasPersonalIp = Boolean(profile.activeIpPhoto);

  useEffect(() => {
    let active = true;
    const draw = async () => {
      if (!canvasRef.current || !active) return;
      await renderListingCardCanvas(canvasRef.current, profile, listing);
    };
    draw();
    return () => {
      active = false;
    };
  }, [profile, listing]);

  const handlePropertyPhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remaining = 3 - listing.photos.length;
    if (remaining <= 0) {
      onNotify('物件實景照最多可上傳 3 張，請先刪除其中一張再補傳。', 'info');
      return;
    }

    try {
      const selected = files.slice(0, remaining);
      const urls = await Promise.all(selected.map((f) => readAndResizeImage(f, 1400, 0.9)));
      onUpdateListing({
        photos: [...listing.photos, ...urls],
      });
      onNotify(`已上傳 ${urls.length} 張物件實景照。`, 'success');
    } catch (err: any) {
      onNotify(err?.message || '物件照片讀取失敗', 'error');
    } finally {
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleQuickIpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readAndResizeImage(file, 1200, 0.9);
      onUpdateProfile({
        activeIpPhoto: dataUrl,
        activeIpLabel: '補傳個人形象照',
        uploadedPortraits:
          profile.uploadedPortraits.length < 3
            ? [...profile.uploadedPortraits, dataUrl]
            : profile.uploadedPortraits,
      });
      onNotify('已補傳並套用您的個人形象照至銷售帶看圖卡！', 'success');
    } catch (err: any) {
      onNotify(err?.message || '個人照讀取失敗', 'error');
    } finally {
      if (quickIpInputRef.current) quickIpInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = (index: number) => {
    const next = listing.photos.filter((_, i) => i !== index);
    let nextPrimary = listing.primaryPhotoIndex;
    if (nextPrimary >= next.length) nextPrimary = Math.max(0, next.length - 1);
    onUpdateListing({ photos: next, primaryPhotoIndex: nextPrimary });
  };

  const handleGenerateHighlights = async () => {
    if (!listing.communityName.trim() && !listing.keywords.trim() && !listing.priceWan.trim()) {
      onNotify('請先填寫社區案名、總價或特色關鍵字，讓 AI 精準提煉賣點。', 'info');
      return;
    }

    setLoadingAi(true);
    try {
      const res = await apiFetch('/api/ai/listing-highlights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          communityName: listing.communityName,
          priceWan: listing.priceWan,
          totalPing: listing.totalPing,
          layout: listing.layout,
          floor: listing.floor,
          keywords: listing.keywords,
          photoDataUrl: listing.photos[listing.primaryPhotoIndex] || listing.photos[0],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI 亮點提煉失敗');
      }
      const nextHighlights = Array.isArray(data.highlights) ? data.highlights : [];
      while (nextHighlights.length < 4) nextHighlights.push('');
      onUpdateListing({
        headline: data.headline || listing.headline,
        subheadline: data.subheadline || listing.subheadline,
        highlights: nextHighlights.slice(0, 4),
      });
      onNotify('已提煉吸睛主標題與 4 項核心賣點，可依需求手動微調。', 'success');
    } catch (err: any) {
      onNotify(err?.message || '提煉失敗，請稍後再試', 'error');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleHighlightChange = (idx: number, val: string) => {
    const next = [...listing.highlights];
    while (next.length < 4) next.push('');
    next[idx] = val;
    onUpdateListing({ highlights: next });
  };

  const handleDownload = async (format: 'jpeg' | 'png') => {
    if (!hasPersonalIp) {
      onNotify('尚未設定本人個人形象／Q 版 IP 照！請先至分頁一設定或於下方直接補傳，避免漏放失分。', 'error');
      return;
    }
    if (!canvasRef.current) return;
    await renderListingCardCanvas(canvasRef.current, profile, listing);
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvasRef.current.toDataURL(mime, 0.94);
    const titlePart = listing.communityName.trim() || '太平洋房屋推薦物件';
    triggerDownload(dataUrl, `${titlePart}_銷售帶看圖卡.${format === 'png' ? 'png' : 'jpg'}`);
    onNotify(`已下載高解析度 ${format.toUpperCase()} 銷售帶看圖卡。`, 'success');
  };

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
      {/* Left Input & Controls */}
      <div className="space-y-6 xl:col-span-6">
        <PropertyImportPanel
          state={listing}
          mapping={{ propertyName: 'communityName', priceWan: 'priceWan', totalPing: 'totalPing', layout: 'layout', floor: 'floor', features: 'keywords' }}
          onApply={(patch) => {
            onUpdateListing(patch);
            if (listing.headline || listing.subheadline || listing.highlights.some(Boolean)) {
              onNotify('物件資料已更新，使用前請核對既有主標與賣點。', 'info');
            }
          }}
        />
        {/* Section 1: Property Photos (1-3) */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1E293B]">
                01. 上傳物件實景照（{listing.photos.length}/3 張）
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                建議上傳採光佳的客廳、景觀或社區外觀照；可點選星號切換主視覺封面。
              </p>
            </div>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handlePropertyPhotosUpload}
              className="hidden"
            />
            {listing.photos.length < 3 && (
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#007A5E] px-3 py-1.5 text-xs font-semibold text-[#007A5E] transition-colors hover:bg-[#ECFDF5]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>上傳實景照</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {listing.photos.map((src, idx) => {
              const isPrimary = listing.primaryPhotoIndex === idx;
              return (
                <div
                  key={idx}
                  className={`group relative aspect-[4/3] overflow-hidden rounded-lg border-2 ${
                    isPrimary ? 'border-[#007A5E]' : 'border-slate-200'
                  }`}
                >
                  <img
                    src={src}
                    alt={`物件實景照 ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  {isPrimary && (
                    <span className="absolute left-2 top-2 rounded bg-[#007A5E] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      主視覺
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-1.5 bg-slate-900/65 p-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                    {!isPrimary && (
                      <button
                        type="button"
                        onClick={() => onUpdateListing({ primaryPhotoIndex: idx })}
                        title="設為主視覺"
                        className="rounded bg-white/90 p-1 text-slate-800 hover:bg-white"
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      title="刪除照片"
                      className="rounded bg-red-600 p-1 text-white hover:bg-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            {listing.photos.length < 3 && (
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="flex aspect-[4/3] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-500 transition-colors hover:border-[#007A5E] hover:bg-emerald-50/40 hover:text-[#007A5E]"
              >
                <ImagePlus className="h-5 w-5" />
                <span className="mt-1.5 text-xs font-medium">新增實景照</span>
              </button>
            )}
          </div>
        </section>

        {/* Section 2: Property Specs & AI Highlight Extraction */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-[#1E293B]">
            02. 物件規格與 AI 賣點提煉
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            輸入物件條件後，點選 AI 亮點提煉即可產出高轉換主標題與 4 項精簡賣點標籤。
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                社區／案名
              </label>
              <input
                type="text"
                value={listing.communityName}
                onChange={(e) => onUpdateListing({ communityName: e.target.value })}
                placeholder="例：大安森林景觀美宅／信義御苑"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                總價（萬）
              </label>
              <input
                type="text"
                value={listing.priceWan}
                onChange={(e) => onUpdateListing({ priceWan: e.target.value })}
                placeholder="例：2,980"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                總坪數（坪）
              </label>
              <input
                type="text"
                value={listing.totalPing}
                onChange={(e) => onUpdateListing({ totalPing: e.target.value })}
                placeholder="例：42.8"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                格局（房廳衛）
              </label>
              <input
                type="text"
                value={listing.layout}
                onChange={(e) => onUpdateListing({ layout: e.target.value })}
                placeholder="例：3房2廳2衛"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                樓層
              </label>
              <input
                type="text"
                value={listing.floor}
                onChange={(e) => onUpdateListing({ floor: e.target.value })}
                placeholder="例：8樓 / 共15樓"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                物件特色關鍵字
              </label>
              <input
                type="text"
                value={listing.keywords}
                onChange={(e) => onUpdateListing({ keywords: e.target.value })}
                placeholder="例：近捷運走路5分鐘、三面採光、邊間坡道平面車位、高樓層樹海景觀"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>
          </div>

          <div className="mt-4">
            <button
              type="button"
              disabled={loadingAi}
              onClick={handleGenerateHighlights}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#1E293B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              {loadingAi ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{loadingAi ? 'AI 提煉亮點中...' : 'AI 自動提煉主標題與核心賣點'}</span>
            </button>
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                圖卡吸睛主標題（支援手動微調）
              </label>
              <input
                type="text"
                value={listing.headline}
                onChange={(e) => onUpdateListing({ headline: e.target.value })}
                placeholder="例：大安森林公園旁・邊間三房平車"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-[#1E293B] placeholder:font-normal placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                副標題補充（選填）
              </label>
              <input
                type="text"
                value={listing.subheadline}
                onChange={(e) => onUpdateListing({ subheadline: e.target.value })}
                placeholder="例：一層兩戶單純規劃，推窗即享綠意樹海"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                核心賣點標籤（3～4 項）
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[0, 1, 2, 3].map((idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={listing.highlights[idx] || ''}
                    onChange={(e) => handleHighlightChange(idx, e.target.value)}
                    placeholder={`賣點 ${idx + 1}（例：步行捷運 5 分鐘）`}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Aspect & 3 Business Templates */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1E293B]">
                03. 選擇直式比例與商務版型
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                專為手機 LINE 轉傳與社群貼文最佳化，支援 3 款商務版型即時切換。
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['9:16', '4:5'] as ListingAspect[]).map((asp) => (
                <button
                  key={asp}
                  type="button"
                  onClick={() => onUpdateListing({ aspect: asp })}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    listing.aspect === asp
                      ? 'bg-white text-[#1E293B] shadow-sm'
                      : 'text-slate-600 hover:text-[#1E293B]'
                  }`}
                >
                  {asp === '9:16' ? '9:16 滿版直式' : '4:5 貼文直式'}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {TEMPLATES.map((tpl) => {
              const active = listing.template === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onUpdateListing({ template: tpl.id })}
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
        </section>
      </div>

      {/* Right Live Vertical Canvas Preview + Mandatory IP Guard + Download */}
      <div className="space-y-5 xl:col-span-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                直式手機銷售帶看圖卡預覽
              </h3>
              <p className="text-xs text-slate-500">
                {listing.aspect === '9:16'
                  ? '輸出尺寸：1080 × 1920 px（LINE／限動滿版）'
                  : '輸出尺寸：1080 × 1350 px（FB／IG 直式貼文）'}
              </p>
            </div>
            <span className="text-xs font-medium text-slate-500">
              右下角強制嵌入本人 IP 照
            </span>
          </div>

          {/* Mandatory Personal IP Guard Alert */}
          {!hasPersonalIp && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-amber-900">
                    尚未嵌入個人形象／Q 版 IP 照（必備防呆提醒）
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-amber-800">
                    銷售帶看圖卡匯出前需加入本人形象照與預約賞屋專線。可在分頁一套用原照、載入已儲存的形象照，或直接補傳個人照。
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onJumpToModule1}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#007A5E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#00624B]"
                    >
                      <span>前往分頁一設定專屬 IP 照</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <input
                      ref={quickIpInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleQuickIpUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => quickIpInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100/60"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>立即補傳個人照</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-4">
            <canvas
              ref={canvasRef}
              className="max-h-[640px] w-auto max-w-full rounded shadow-sm"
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
                className={`inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-3 text-sm font-semibold transition-colors ${
                  hasPersonalIp
                    ? 'bg-[#007A5E] text-white hover:bg-[#00624B]'
                    : 'bg-amber-600 text-white hover:bg-amber-700'
                }`}
              >
                <Download className="h-4 w-4" />
                <span>{hasPersonalIp ? '下載高畫質 JPG' : '請先補齊個人 IP 照'}</span>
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
