import { apiFetch } from '../utils/apiFetch';
import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Columns2,
  Download,
  ImagePlus,
  Loader2,
  MoveHorizontal,
  Rows2,
  Save,
  ShieldCheck,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  AgentProfile,
  COMPLIANCE_DISCLAIMER,
  ComparisonLayout,
  InteriorStyle,
  RoomStagingItem,
  RoomType,
} from '../types/workspace';
import {
  renderBeforeAfterComparisonDataUrl,
  renderStagedSingleDataUrl,
} from '../utils/canvasRenderers';
import { evaluateModule3Checks } from '../utils/checklists';
import { readAndResizeImage, triggerDownload } from '../utils/imageHelper';
import ChecklistPanel from './ChecklistPanel';

interface Module3SpaceStagingProps {
  profile: AgentProfile;
  items: RoomStagingItem[];
  onChangeItems: React.Dispatch<React.SetStateAction<RoomStagingItem[]>>;
  onSaveToDb: () => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ROOM_TYPES: RoomType[] = ['客廳', '主臥', '次臥', '兒童房', '餐廳'];
const INTERIOR_STYLES: { id: InteriorStyle; desc: string }[] = [
  { id: '現代簡約', desc: '俐落線條・明亮通透' },
  { id: '溫馨北歐', desc: '淺木暖調・家庭親和' },
  { id: '質感輕奢', desc: '石紋金屬・飯店氛圍' },
  { id: '日式無印', desc: '原木棉麻・舒壓留白' },
];

export default function Module3SpaceStaging({
  profile,
  items,
  onChangeItems,
  onSaveToDb,
  onNotify,
}: Module3SpaceStagingProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [sliderPos, setSliderPos] = useState(50);
  const [comparisonLayout, setComparisonLayout] = useState<ComparisonLayout>('horizontal');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [savingDb, setSavingDb] = useState(false);
  const [dragging, setDragging] = useState(false);
  const sliderBoxRef = useRef<HTMLDivElement>(null);

  const checks = evaluateModule3Checks(items);
  const currentItem = items[selectedIdx] || items[0] || null;
  const canExport = Boolean(currentItem?.stagedRawUrl && currentItem.structureReviewed);

  const handleUploadRoomPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remaining = 2 - items.length;
    if (remaining <= 0) {
      onNotify('每次最多可處理 2 張屋況照，請先移除舊照片後再上傳。', 'info');
      return;
    }

    try {
      const selected = files.slice(0, remaining);
      const urls = await Promise.all(selected.map((f) => readAndResizeImage(f, 1400, 0.9)));
      const created: RoomStagingItem[] = urls.map((url, idx) => ({
        id: `room-${Date.now()}-${idx}`,
        originalUrl: url,
        roomType: '客廳',
        interiorStyle: '現代簡約',
        stagedRawUrl: null,
        stagedCompliantUrl: null,
        comparisonHorizontalUrl: null,
        comparisonVerticalUrl: null,
      }));
      const next = [...items, ...created];
      onChangeItems(next);
      setSelectedIdx(next.length - 1);
      onNotify(`已上傳 ${created.length} 張原始屋況照片，請選擇空間與風格開始變裝。`, 'success');
    } catch (err: any) {
      onNotify(err?.message || '屋況照讀取失敗', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateCurrentItem = (patch: Partial<RoomStagingItem>) => {
    if (!currentItem) return;
    onChangeItems((previous) => previous.map((it) => (it.id === currentItem.id ? { ...it, ...patch } : it)));
  };

  const removeRoomItem = (id: string) => {
    const next = items.filter((it) => it.id !== id);
    onChangeItems(next);
    setSelectedIdx((prev) => Math.max(0, Math.min(prev, next.length - 1)));
  };

  const handleRunStaging = async () => {
    if (!currentItem) {
      onNotify('請先上傳 1～2 張原始屋況照片。', 'info');
      return;
    }

    setProcessingId(currentItem.id);
    try {
      const res = await apiFetch('/api/ai/stage-room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photoDataUrl: currentItem.originalUrl,
          roomType: currentItem.roomType,
          interiorStyle: currentItem.interiorStyle,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI 空間變裝處理失敗');
      }

      const stagedRawUrl: string = data.imageDataUrl;
      // Immediately render mandatory unremovable compliance single image & both comparison images via Canvas
      const [stagedCompliantUrl, comparisonHorizontalUrl, comparisonVerticalUrl] =
        await Promise.all([
          renderStagedSingleDataUrl(stagedRawUrl, currentItem.roomType, currentItem.interiorStyle),
          renderBeforeAfterComparisonDataUrl(
            currentItem.originalUrl,
            stagedRawUrl,
            currentItem.roomType,
            currentItem.interiorStyle,
            'horizontal',
            profile
          ),
          renderBeforeAfterComparisonDataUrl(
            currentItem.originalUrl,
            stagedRawUrl,
            currentItem.roomType,
            currentItem.interiorStyle,
            'vertical',
            profile
          ),
        ]);

      updateCurrentItem({
        stagedRawUrl,
        stagedCompliantUrl,
        structureReviewed: false,
        comparisonHorizontalUrl,
        comparisonVerticalUrl,
      });
      setSliderPos(50);
      onNotify(
        'AI 已初步比對原照。請確認門窗、樑柱與格局，再匯出或加入報告。',
        'success'
      );
    } catch (err: any) {
      onNotify(err?.message || '空間變裝過程發生錯誤', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const updateSliderFromClientX = (clientX: number) => {
    if (!sliderBoxRef.current) return;
    const rect = sliderBoxRef.current.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(0, Math.min(100, pct)));
  };

  const handleDownloadSingle = async () => {
    if (!currentItem?.stagedRawUrl || !currentItem.structureReviewed) return;
    // Re-stamp with latest roomType/style to guarantee mandatory disclaimer
    const stamped =
      currentItem.stagedCompliantUrl ||
      (await renderStagedSingleDataUrl(
        currentItem.stagedRawUrl,
        currentItem.roomType,
        currentItem.interiorStyle
      ));
    triggerDownload(
      stamped,
      `AI空間變裝_${currentItem.roomType}_${currentItem.interiorStyle}_含合規警語.jpg`
    );
    onNotify('已下載單張含合規警語之 AI 空間變裝照。', 'success');
  };

  const handleDownloadComparison = async () => {
    if (!currentItem?.stagedRawUrl || !currentItem.structureReviewed) return;
    // Always re-render comparison with latest profile brand
    const dataUrl = await renderBeforeAfterComparisonDataUrl(
      currentItem.originalUrl,
      currentItem.stagedRawUrl,
      currentItem.roomType,
      currentItem.interiorStyle,
      comparisonLayout,
      profile
    );
    const dirLabel = comparisonLayout === 'horizontal' ? '左右並排' : '上下對比';
    triggerDownload(
      dataUrl,
      `屋況變裝前後對比_${currentItem.roomType}_${currentItem.interiorStyle}_${dirLabel}.jpg`
    );
    onNotify(`已下載「原始屋況照 vs. AI 空間變裝照」${dirLabel}圖檔。`, 'success');
  };

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
      {/* Left Configuration Column */}
      <div className="space-y-6 xl:col-span-5">
        {/* Upload 1-2 room photos */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1E293B]">
                01. 上傳老屋／雜物／毛胚原況照（{items.length}/2 張）
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                支援老舊屋況、雜物堆積、昏暗室內或毛胚空屋實拍照片。
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleUploadRoomPhotos}
              className="hidden"
            />
            {items.length < 2 && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#007A5E] px-3 py-1.5 text-xs font-semibold text-[#007A5E] hover:bg-[#ECFDF5]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>上傳屋況照</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {items.map((item, idx) => {
              const isSelected = idx === selectedIdx;
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedIdx(idx)}
                  className={`group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-lg border-2 transition-colors ${
                    isSelected ? 'border-[#007A5E]' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <img
                    src={item.stagedCompliantUrl || item.originalUrl}
                    alt={`室內照片 ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute left-2 top-2 rounded bg-slate-900/80 px-2 py-0.5 text-[11px] font-semibold text-white">
                    {item.stagedRawUrl ? `已完成・${item.roomType}` : `照片 ${idx + 1}`}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeRoomItem(item.id);
                    }}
                    title="移除照片"
                    className="absolute right-2 top-2 rounded bg-red-600/90 p-1 text-white opacity-0 transition-opacity hover:bg-red-700 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            {items.length < 2 && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex aspect-[4/3] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-500 transition-colors hover:border-[#007A5E] hover:bg-emerald-50/40 hover:text-[#007A5E]"
              >
                <ImagePlus className="h-5 w-5" />
                <span className="mt-1.5 text-xs font-medium">點擊上傳室內照</span>
              </button>
            )}
          </div>
        </section>

        {/* Room Type & Style Settings */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-bold text-[#1E293B]">
            02. 設定空間類型與裝潢風格
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            試用功能。屋況原照會送給平台 AI 處理，請比對前後照片的門窗、樑柱與格局後再對外使用。
          </p>

          <div className="mt-4">
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              空間類型
            </label>
            <div className="flex flex-wrap gap-2">
              {ROOM_TYPES.map((rt) => {
                const active = (currentItem?.roomType || '客廳') === rt;
                return (
                  <button
                    key={rt}
                    type="button"
                    disabled={!currentItem || currentItem.id === processingId}
                    onClick={() => updateCurrentItem({ roomType: rt })}
                    className={`whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${
                      active
                        ? 'border-[#007A5E] bg-[#007A5E] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {rt}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <label className="mb-2 block text-xs font-semibold text-slate-700">
              裝潢風格
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {INTERIOR_STYLES.map((st) => {
                const active = (currentItem?.interiorStyle || '現代簡約') === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={!currentItem || currentItem.id === processingId}
                    onClick={() => updateCurrentItem({ interiorStyle: st.id })}
                    className={`rounded-lg border p-3 text-left transition-colors disabled:opacity-50 ${
                      active
                        ? 'border-[#007A5E] bg-[#ECFDF5] text-[#1E293B]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-sm font-bold">{st.id}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{st.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <button
              type="button"
              disabled={!currentItem || processingId !== null}
              onClick={handleRunStaging}
              className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#00624B] disabled:opacity-50"
            >
              {processingId ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              <span>
                {processingId
                  ? '正在校正視角、清空雜物與生成虛擬家具...'
                  : '一鍵執行 AI 四合一空間變裝'}
              </span>
            </button>
          </div>
        </section>

        {/* Mandatory Compliance Lock Info */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#007A5E]" />
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                強制合規警語防呆鎖定（不可關閉）
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                所有匯出的單張空間變裝照與前後對比圖，系統皆透過前端 Canvas 強制壓印高對比合規警語，符合不動產廣告真實性規範：
              </p>
              <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#1E293B]">
                「{COMPLIANCE_DISCLAIMER}」
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Right Interactive Before/After Slider + Checklist + Dual Export */}
      <div className="space-y-5 xl:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                左右拉桿即時檢視前後差異
              </h3>
              <p className="text-xs text-slate-500">
                拖曳中央滑桿比較原始屋況與 AI 空間變裝效果（支援桌機滑鼠與平板觸控）。
              </p>
            </div>
            {currentItem?.stagedRawUrl && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007A5E]">
                <CheckCircle2 className="h-4 w-4" />
                <span>已自動帶入分頁四買方報告書</span>
              </span>
            )}
          </div>

          {/* Interactive Before/After Comparison Stage */}
          {!currentItem ? (
            <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <ImagePlus className="h-10 w-10 text-slate-400" />
              <div className="mt-3 text-sm font-bold text-[#1E293B]">
                尚未上傳室內屋況照片
              </div>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                請於左側上傳 1～2 張待優化的室內實景照，選擇空間與風格後即可進行 AI 四合一空間變裝。
              </p>
            </div>
          ) : !currentItem.stagedRawUrl ? (
            <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              <img
                src={currentItem.originalUrl}
                alt="原始屋況預覽"
                className="h-full w-full object-cover"
              />
              <span className="absolute left-3 top-3 rounded-md bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-white">
                原始屋況照（待執行變裝）
              </span>
              {processingId === currentItem.id && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/65 text-white backdrop-blur-[2px]">
                  <Loader2 className="h-8 w-8 animate-spin text-emerald-300" />
                  <p className="mt-3 text-sm font-bold">
                    AI 正在進行四合一空間變裝...
                  </p>
                  <p className="mt-1 text-xs text-slate-200">
                    校正視角 · 提升採光 · 清空雜物 · 配置「{currentItem.interiorStyle}」軟裝
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div
              ref={sliderBoxRef}
              onPointerDown={(e) => {
                setDragging(true);
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                updateSliderFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!dragging) return;
                updateSliderFromClientX(e.clientX);
              }}
              onPointerUp={() => setDragging(false)}
              onPointerCancel={() => setDragging(false)}
              className="relative aspect-[4/3] cursor-ew-resize select-none overflow-hidden rounded-xl border border-slate-200 bg-slate-900 touch-none"
            >
              {/* Underlying: Staged After Image (with compliance disclaimer) */}
              <img
                src={currentItem.stagedCompliantUrl || currentItem.stagedRawUrl}
                alt="AI 空間變裝照"
                draggable={false}
                className="h-full w-full object-cover"
              />

              {/* Overlay Clipped: Original Before Image */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img
                  src={currentItem.originalUrl}
                  alt="原始屋況照"
                  draggable={false}
                  className="h-full w-full object-cover"
                />
                <span className="absolute left-3 top-3 rounded-md bg-slate-900/85 px-2.5 py-1 text-xs font-semibold text-white">
                  原始屋況照
                </span>
              </div>

              {/* Right Label */}
              <span className="pointer-events-none absolute right-3 top-3 rounded-md bg-[#007A5E]/95 px-2.5 py-1 text-xs font-semibold text-white">
                AI 空間變裝照（{currentItem.interiorStyle}）
              </span>

              {/* Vertical Divider Line + Handle */}
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
                style={{ left: `${sliderPos}%` }}
              >
                <div className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#007A5E] text-white shadow-md">
                  <MoveHorizontal className="h-5 w-5" />
                </div>
              </div>
            </div>
          )}

          {/* Export Mode + Checklist */}
          {currentItem?.stagedRawUrl && (
            <label className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-xs text-slate-700">
              <input type="checkbox" checked={currentItem.structureReviewed === true} onChange={(event) => updateCurrentItem({ structureReviewed: event.target.checked })} />
              我已比對原照，確認門窗、固定牆面、樑柱與格局一致。勾選後可匯出、儲存並帶入報告。
            </label>
          )}
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start">
            <div className="md:col-span-6">
              <ChecklistPanel items={checks} />
            </div>
            <div className="space-y-3 md:col-span-6">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="text-xs font-semibold text-slate-700">對比圖排版方式</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setComparisonLayout('horizontal')}
                    className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                      comparisonLayout === 'horizontal'
                        ? 'bg-white text-[#007A5E] shadow-sm'
                        : 'text-slate-600 hover:text-[#1E293B]'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    <span>左右並排</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComparisonLayout('vertical')}
                    className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                      comparisonLayout === 'vertical'
                        ? 'bg-white text-[#007A5E] shadow-sm'
                        : 'text-slate-600 hover:text-[#1E293B]'
                    }`}
                  >
                    <Rows2 className="h-3.5 w-3.5" />
                    <span>上下對比</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={!canExport}
                onClick={handleDownloadSingle}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#00624B] disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                <span>下載單張 AI 空間變裝照（含警語）</span>
              </button>

              <button
                type="button"
                disabled={!canExport}
                onClick={handleDownloadComparison}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#1E293B] transition-colors hover:bg-slate-50 disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                <span>
                  下載前後對比圖檔（{comparisonLayout === 'horizontal' ? '左右並排' : '上下對比'}）
                </span>
              </button>

              <button
                type="button"
                disabled={!canExport || savingDb}
                onClick={async () => {
                  setSavingDb(true);
                  try {
                    await onSaveToDb();
                  } finally {
                    setSavingDb(false);
                  }
                }}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#007A5E] bg-white px-4 py-2.5 text-sm font-semibold text-[#007A5E] transition-colors hover:bg-[#ECFDF5] disabled:opacity-45"
              >
                {savingDb ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{savingDb ? '儲存中...' : '儲存變裝成果至 MongoDB'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
