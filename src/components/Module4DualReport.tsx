import { apiFetch } from '../utils/apiFetch';
import PropertyImportPanel from './PropertyImportPanel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calculator,
  FileText,
  GraduationCap,
  Landmark,
  Loader2,
  Maximize2,
  Minimize2,
  Printer,
  Save,
  ShoppingBag,
  Sparkles,
  TrainFront,
  TrendingUp,
} from 'lucide-react';
import {
  AgentProfile,
  COMPLIANCE_DISCLAIMER,
  DualReportInput,
  DualReportOutput,
  RoomStagingItem,
} from '../types/workspace';
import { evaluateModule4Checks } from '../utils/checklists';
import { calculateMortgage, formatTwd, isValidLoanRatio, MAX_LOAN_RATIO, MIN_LOAN_RATIO } from '../utils/mortgage';
import { getReportSourceKey } from '../utils/reportSource';
import ChecklistPanel from './ChecklistPanel';

interface Module4DualReportProps {
  profile: AgentProfile;
  input: DualReportInput;
  onUpdateInput: (patch: Partial<DualReportInput>) => void;
  output: DualReportOutput | null;
  reportNeedsUpdate: boolean;
  reportNeedsReview: boolean;
  onSetOutput: (output: DualReportOutput, sourceKey: string) => void;
  stagedRooms: RoomStagingItem[];
  onJumpToModule3: () => void;
  onSaveToDb: () => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export default function Module4DualReport({
  profile,
  input,
  onUpdateInput,
  output,
  reportNeedsUpdate,
  reportNeedsReview,
  onSetOutput,
  stagedRooms,
  onJumpToModule3,
  onSaveToDb,
  onNotify,
}: Module4DualReportProps) {
  const [loading, setLoading] = useState(false);
  const [savingDb, setSavingDb] = useState(false);
  const [activeDoc, setActiveDoc] = useState<'seller' | 'buyer'>('seller');
  const [presentationMode, setPresentationMode] = useState(false);
  const generationRequest = useRef<AbortController | null>(null);
  const loanRatioValid = isValidLoanRatio(input.loanRatioPercent);
  const loanRatioHint = `請輸入 ${MIN_LOAN_RATIO}% 到 ${MAX_LOAN_RATIO}% 的貸款成數。`;
  const canDeliverReport = Boolean(output && !reportNeedsReview && loanRatioValid && !loading);

  useEffect(() => () => generationRequest.current?.abort(), []);

  const completedStagedRooms = useMemo(
    () => stagedRooms.filter((r) => r.structureReviewed && r.stagedRawUrl && r.stagedCompliantUrl),
    [stagedRooms]
  );

  // Deterministic frontend mortgage calculation (auto-fallback to asking price if deal price empty)
  const effectivePriceWan = useMemo(() => {
    const raw = (input.estimatedDealPriceWan || input.askingPriceWan || '').replace(/,/g, '').trim();
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [input.estimatedDealPriceWan, input.askingPriceWan]);

  const mortgage = useMemo(
    () =>
      calculateMortgage({
        priceWan: effectivePriceWan,
        loanRatioPercent: input.loanRatioPercent,
        annualRatePercent: input.annualRatePercent,
        years: input.loanYears,
        graceYears: input.graceYears,
      }),
    [
      effectivePriceWan,
      input.loanRatioPercent,
      input.annualRatePercent,
      input.loanYears,
      input.graceYears,
    ]
  );

  const checks = evaluateModule4Checks(
    input,
    output,
    completedStagedRooms.length > 0,
    mortgage.valid
  );

  const handleGenerateDualReport = async () => {
    if (generationRequest.current || !loanRatioValid) return;
    if (!input.propertyName.trim()) {
      onNotify('請先填寫「案名／地址」與基本物件資訊。', 'info');
      return;
    }

    const sourceKey = getReportSourceKey(input);
    const request = new AbortController();
    generationRequest.current = request;
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/dual-report', {
        method: 'POST',
        signal: request.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input,
          agentProfile: {
            brand: profile.brand,
            branchName: profile.branchName,
            agentName: profile.agentName,
            phone: profile.phone,
            lineId: profile.lineId,
          },
          hasStagedImage: completedStagedRooms.length > 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '雙向報告書生成失敗');
      }
      if (request.signal.aborted) return;
      onSetOutput(data.report, sourceKey);
      onNotify('上篇（屋主議價報告書）與下篇（買方銷售報告書）已同步生成完成！', 'success');
    } catch (err: any) {
      if (!request.signal.aborted) {
        onNotify(err?.message || '生成報告書時發生錯誤', 'error');
      }
    } finally {
      generationRequest.current = null;
      if (!request.signal.aborted) setLoading(false);
    }
  };

  const handlePrintPdf = () => {
    if (!canDeliverReport) return;
    window.print();
  };

  const brandHeaderText = `${profile.brand.trim() || '太平洋房屋'} ${
    profile.branchName.trim() || '加盟店'
  }`;
  const agentFooterText = [
    profile.agentName.trim() ? `承辦顧問：${profile.agentName.trim()}` : '',
    profile.phone.trim() ? `聯絡專線：${profile.phone.trim()}` : '',
    profile.lineId.trim() ? `LINE ID：${profile.lineId.trim()}` : '',
  ]
    .filter(Boolean)
    .join('　｜　');

  const renderSellerReportBody = (large = false) => {
    if (!output?.sellerReport) return null;
    const sr = output.sellerReport;

    return (
      <article className={`space-y-6 ${large ? 'text-base' : 'text-sm'}`}>
        {/* Report Cover Header */}
        <div className="border-b-2 border-[#007A5E] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#007A5E]">
            <span>{brandHeaderText} ・ 屋主專屬委託分析</span>
            <span>上篇｜屋主議價報告書</span>
          </div>
          <h2 className={`${large ? 'text-3xl' : 'text-2xl'} mt-1.5 font-extrabold text-[#1E293B]`}>
            {input.propertyName} — 市場行情剖析與定價溝通建議書
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>目前開價：{input.askingPriceWan ? `${input.askingPriceWan} 萬` : '未填'}</span>
            <span aria-hidden="true">·</span>
            <span>建物坪數：{input.buildingPing ? `${input.buildingPing} 坪` : '未填'}</span>
            <span aria-hidden="true">·</span>
            <span>格局：{input.layout || '未填'}</span>
            <span aria-hidden="true">·</span>
            <span>屋齡：{input.buildingAge ? `${input.buildingAge} 年` : '未填'}</span>
          </div>
        </div>

        {/* Executive Summary */}
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 print-avoid-break">
          <h3 className="text-sm font-bold text-[#007A5E]">一、核心評估摘要</h3>
          <p className="mt-2 leading-relaxed text-[#1E293B]">{sr.executiveSummary}</p>
        </div>

        {/* Market Overview */}
        <div className="print-avoid-break">
          <h3 className="text-sm font-bold text-[#1E293B]">二、區域市場現況總覽</h3>
          <p className="mt-2 leading-relaxed text-slate-700">{sr.marketOverview}</p>
        </div>

        {/* Comps vs Active Competitors Table */}
        <div className="print-avoid-break">
          <h3 className="mb-2.5 text-sm font-bold text-[#1E293B]">
            三、近半年實價登錄成交 vs. 周邊在售競品對比表
          </h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3.5 py-2.5 font-semibold">比較標的／案名</th>
                  <th className="px-3.5 py-2.5 font-semibold">類別</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">總價（萬）</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">坪數</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">單價（萬/坪）</th>
                  <th className="px-3.5 py-2.5 font-semibold">條件備註</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sr.compTableRows.map((row, idx) => (
                  <tr key={idx} className="bg-white">
                    <td className="px-3.5 py-2.5 font-medium text-[#1E293B]">{row.label}</td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`text-xs font-semibold ${
                          row.category.includes('實價') ? 'text-[#007A5E]' : 'text-amber-700'
                        }`}
                      >
                        {row.category}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-num font-semibold text-[#1E293B]">
                      {row.totalPriceWan}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-num text-slate-700">
                      {row.areaPing}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-num font-semibold text-[#007A5E]">
                      {row.unitPriceWan}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Absorption Days & Credit Policy Impact */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 print-avoid-break">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1E293B]">
              四、去化天數與央行限貸環境影響剖析
            </h3>
            {input.avgDaysOnMarket && (
              <span className="font-mono-num text-xs font-semibold text-amber-700">
                區域平均去化：{input.avgDaysOnMarket} 天
              </span>
            )}
          </div>
          <p className="mt-2 leading-relaxed text-slate-700">
            {sr.absorptionAndCreditAnalysis}
          </p>
        </div>

        {/* Recommended Pricing Range */}
        <div className="rounded-xl border border-[#007A5E]/30 bg-[#ECFDF5]/60 p-5 print-avoid-break">
          <h3 className="text-sm font-bold text-[#007A5E]">五、客觀建議定價區間</h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">建議開價策略區間</div>
              <div className="mt-1 font-mono-num text-xl font-extrabold text-[#1E293B]">
                {sr.suggestedPricing.recommendedListRange}
              </div>
            </div>
            <div className="rounded-lg border border-[#007A5E]/30 bg-white p-4">
              <div className="text-xs font-semibold text-[#007A5E]">預估合理成交區間</div>
              <div className="mt-1 font-mono-num text-xl font-extrabold text-[#007A5E]">
                {sr.suggestedPricing.targetDealRange}
              </div>
            </div>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">
            {sr.suggestedPricing.rationale}
          </p>
        </div>

        {/* Negotiation Strategies */}
        <div className="print-avoid-break">
          <h3 className="mb-3 text-sm font-bold text-[#1E293B]">
            六、屋主讓利溝通策略與建議話術
          </h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {sr.negotiationStrategies.map((st, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="text-xs font-semibold text-[#007A5E]">
                  策略 0{idx + 1} ・ {st.objective}
                </div>
                <div className="mt-1 text-sm font-bold text-[#1E293B]">{st.title}</div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {st.talkingPoint}
                </p>
              </div>
            ))}
          </div>
        </div>

        {agentFooterText && (
          <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
            {brandHeaderText}　｜　{agentFooterText}
          </div>
        )}
      </article>
    );
  };

  const renderBuyerReportBody = (large = false) => {
    if (!output?.buyerReport) return null;
    const br = output.buyerReport;

    return (
      <article className={`space-y-6 ${large ? 'text-base' : 'text-sm'}`}>
        {/* Buyer Report Cover Header */}
        <div className="border-b-2 border-[#007A5E] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#007A5E]">
            <span>{brandHeaderText} ・ 買方專屬置產評估</span>
            <span>下篇｜買方銷售報告書</span>
          </div>
          <h2 className={`${large ? 'text-3xl' : 'text-2xl'} mt-1.5 font-extrabold text-[#1E293B]`}>
            {input.propertyName} — 核心價值分析與購屋財務試算書
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>建物坪數：{input.buildingPing ? `${input.buildingPing} 坪` : '未填'}</span>
            <span aria-hidden="true">·</span>
            <span>格局：{input.layout || '未填'}</span>
            <span aria-hidden="true">·</span>
            <span>屋齡：{input.buildingAge ? `${input.buildingAge} 年` : '未填'}</span>
            <span aria-hidden="true">·</span>
            <span>
              試算參考價：{effectivePriceWan > 0 ? `${effectivePriceWan.toLocaleString()} 萬` : '未填'}
            </span>
          </div>
        </div>

        {/* Buyer Executive Summary */}
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 print-avoid-break">
          <h3 className="text-sm font-bold text-[#007A5E]">一、置產亮點總評</h3>
          <p className="mt-2 leading-relaxed text-[#1E293B]">{br.executiveSummary}</p>
        </div>

        {/* 4-Pillar Lifestyle Advantages */}
        <div className="print-avoid-break">
          <h3 className="mb-3 text-sm font-bold text-[#1E293B]">
            二、四大生活機能與區域發展利多
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#007A5E]">
                <TrainFront className="h-4 w-4" />
                <span>交通動線</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {br.valueHighlights.transport}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#007A5E]">
                <GraduationCap className="h-4 w-4" />
                <span>學區資源</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {br.valueHighlights.school}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#007A5E]">
                <ShoppingBag className="h-4 w-4" />
                <span>商圈機能</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {br.valueHighlights.commercial}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#007A5E]">
                <TrendingUp className="h-4 w-4" />
                <span>未來建設利多</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-700 sm:text-sm">
                {br.valueHighlights.futureDevelopment}
              </p>
            </div>
          </div>
        </div>

        {/* Layout & Condition Strengths */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 print-avoid-break">
          <h3 className="text-sm font-bold text-[#1E293B]">三、格局與屋況優勢剖析</h3>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {br.layoutAndConditionStrengths.map((point, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm text-[#1E293B]"
              >
                <span className="font-mono-num text-xs font-bold text-[#007A5E]">
                  0{idx + 1}
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Auto-Embedded Module 3 AI Space Staging Before/After Comparison */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 print-avoid-break">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1E293B]">
              四、AI 空間變裝前後對比與裝潢潛力示意
            </h3>
            {completedStagedRooms.length === 0 && !presentationMode && (
              <button
                type="button"
                onClick={onJumpToModule3}
                className="no-print inline-flex items-center gap-1 text-xs font-semibold text-[#007A5E] hover:underline"
              >
                <span>前往分頁三查看屋況照片</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <p className="mt-2 leading-relaxed text-slate-700">{br.stagingValuePitch}</p>

          {completedStagedRooms.length > 0 ? (
            <div className="mt-4 space-y-4">
              {completedStagedRooms.map((room) => (
                <div
                  key={room.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                >
                  <div className="grid grid-cols-1 gap-2 p-2 sm:grid-cols-2">
                    <div className="relative overflow-hidden rounded-lg">
                      <img
                        src={room.originalUrl}
                        alt={`原始屋況照 - ${room.roomType}`}
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <span className="absolute left-2 top-2 rounded bg-slate-900/85 px-2 py-0.5 text-xs font-semibold text-white">
                        原始屋況照
                      </span>
                    </div>
                    <div className="relative overflow-hidden rounded-lg">
                      <img
                        src={room.stagedCompliantUrl || room.stagedRawUrl!}
                        alt={`AI 空間變裝照 - ${room.roomType}`}
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <span className="absolute left-2 top-2 rounded bg-[#007A5E]/95 px-2 py-0.5 text-xs font-semibold text-white">
                        AI 空間變裝照（{room.roomType}・{room.interiorStyle}）
                      </span>
                    </div>
                  </div>
                  <div className="bg-slate-900 px-3 py-1.5 text-center text-[11px] font-medium text-white">
                    {COMPLIANCE_DISCLAIMER}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
              尚無可用的變裝對比圖。若有已儲存的變裝作品，可從作品紀錄載入。
            </div>
          )}
        </div>

        {/* Deterministic Frontend Amortized Mortgage Calculator Table */}
        <div className="rounded-xl border border-[#007A5E]/30 bg-white p-5 print-avoid-break">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#007A5E]" />
              <h3 className="text-sm font-bold text-[#1E293B]">
                五、房貸本息平均攤還月付金精準試算表（系統公式即時運算）
              </h3>
            </div>
            <span className="font-mono-num text-xs text-slate-500">
              利率 {mortgage.annualRatePercent}% · {mortgage.years} 年期
              {mortgage.graceYears > 0 ? `（含寬限期 ${mortgage.graceYears} 年）` : '（無寬限期）'}
            </span>
          </div>

          {mortgage.valid ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">自備款（{Number((100 - mortgage.loanRatioPercent).toFixed(8))}%）</div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-[#1E293B]">
                    {mortgage.downPaymentWan.toLocaleString()} 萬
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">貸款總額（{mortgage.loanRatioPercent}%）</div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-[#1E293B]">
                    {mortgage.loanAmountWan.toLocaleString()} 萬
                  </div>
                </div>
                <div className="rounded-lg border border-[#007A5E]/30 bg-[#ECFDF5] p-3">
                  <div className="text-xs font-semibold text-[#007A5E]">
                    {mortgage.graceYears > 0 ? '寬限期後本息月付' : '每月本息平均攤還'}
                  </div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-[#007A5E]">
                    {formatTwd(mortgage.amortizedMonthlyTwd)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">
                    {mortgage.graceYears > 0
                      ? `前 ${mortgage.graceYears} 年寬限期月付`
                      : '預估總利息支出'}
                  </div>
                  <div className="mt-1 font-mono-num text-lg font-extrabold text-[#1E293B]">
                    {mortgage.graceYears > 0
                      ? formatTwd(mortgage.graceMonthlyTwd)
                      : `${mortgage.totalInterestWan.toLocaleString()} 萬`}
                  </div>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-2 font-semibold">比較方案</th>
                      <th className="px-3 py-2 text-right font-semibold">成數</th>
                      <th className="px-3 py-2 text-right font-semibold">自備款</th>
                      <th className="px-3 py-2 text-right font-semibold">貸款金額</th>
                      {mortgage.graceYears > 0 && (
                        <th className="px-3 py-2 text-right font-semibold">寬限期月付</th>
                      )}
                      <th className="px-3 py-2 text-right font-semibold">本息攤還月付金</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mortgage.scenarios.map((row) => (
                      <tr key={row.label} className="bg-white">
                        <td className="px-3 py-2 font-medium text-[#1E293B]">{row.label}</td>
                        <td className="px-3 py-2 text-right font-mono-num text-slate-600">
                          {row.loanRatioPercent}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-slate-700">
                          {row.downPaymentWan.toLocaleString()} 萬
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num text-slate-700">
                          {row.loanAmountWan.toLocaleString()} 萬
                        </td>
                        {mortgage.graceYears > 0 && (
                          <td className="px-3 py-2 text-right font-mono-num text-slate-600">
                            {formatTwd(row.graceMonthlyTwd)}
                          </td>
                        )}
                        <td className="px-3 py-2 text-right font-mono-num font-bold text-[#007A5E]">
                          {formatTwd(row.amortizedMonthlyTwd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                ※ 本試算依本息平均攤還公式精準計算，實際核貸成數與利率仍以承貸銀行最終審核為準。
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              請於表單輸入「預估成交價」或「目前開價」，系統將即時計算自備款與本息平均攤還月付金。
            </p>
          )}
        </div>

        {/* Offer Strategy Points */}
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 print-avoid-break">
          <h3 className="text-sm font-bold text-[#1E293B]">六、購屋出價行動建議</h3>
          <ol className="mt-2.5 space-y-2">
            {br.offerStrategyPoints.map((pt, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#007A5E] font-mono-num text-xs font-bold text-white">
                  {idx + 1}
                </span>
                <span>{pt}</span>
              </li>
            ))}
          </ol>
        </div>

        {agentFooterText && (
          <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
            {brandHeaderText}　｜　{agentFooterText}
          </div>
        )}
      </article>
    );
  };

  return (
    <>
      {/* Standard Interactive Workspace (hidden when printing) */}
      <div className="no-print grid grid-cols-1 gap-8 xl:grid-cols-12">
        {/* Left: Unified Single-Property Input Form */}
        <div className="space-y-6 xl:col-span-5">
          <PropertyImportPanel
            state={input}
            mapping={{
              propertyName: 'propertyName', priceWan: 'askingPriceWan', totalPing: 'buildingPing',
              layout: 'layout', buildingAge: 'buildingAge', features: 'propertyStrengths',
              recentComps: 'recentComps', activeCompetitors: 'activeCompetitors', avgDaysOnMarket: 'avgDaysOnMarket',
              marketObservation: 'marketObservation', transport: 'transport', schoolDistrict: 'schoolDistrict',
              commercialArea: 'commercialArea', futureDevelopment: 'futureDevelopment',
            }}
            onApply={onUpdateInput}
          />
          {/* Group A: Basic Property Info */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-4 flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#007A5E]" />
              <h2 className="text-base font-bold text-[#1E293B]">
                01. 物件基本資訊（一次輸入同步產出雙篇報告）
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  案名／地址
                </label>
                <input
                  type="text"
                  value={input.propertyName}
                  onChange={(e) => onUpdateInput({ propertyName: e.target.value })}
                  placeholder="例：台北市大安區新生南路二段・大安名邸 8 樓"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  目前開價（萬）
                </label>
                <input
                  type="text"
                  value={input.askingPriceWan}
                  onChange={(e) => onUpdateInput({ askingPriceWan: e.target.value })}
                  placeholder="例：3280"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  建坪（坪）
                </label>
                <input
                  type="text"
                  value={input.buildingPing}
                  onChange={(e) => onUpdateInput({ buildingPing: e.target.value })}
                  placeholder="例：43.5"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  格局
                </label>
                <input
                  type="text"
                  value={input.layout}
                  onChange={(e) => onUpdateInput({ layout: e.target.value })}
                  placeholder="例：3房2廳2衛"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  屋齡（年）
                </label>
                <input
                  type="text"
                  value={input.buildingAge}
                  onChange={(e) => onUpdateInput({ buildingAge: e.target.value })}
                  placeholder="例：18"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  屋況與格局優勢
                </label>
                <textarea
                  rows={2}
                  value={input.propertyStrengths}
                  onChange={(e) => onUpdateInput({ propertyStrengths: e.target.value })}
                  placeholder="例：方正三面採光、前後大陽台、客餐廳分明、一層兩戶住戶單純、含坡道平面大車位"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
            </div>
          </section>

          {/* Group B: Seller Negotiation Market Data */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-4 flex items-center gap-2">
              <Landmark className="h-4 w-4 text-[#007A5E]" />
              <h2 className="text-base font-bold text-[#1E293B]">
                02. 市場與議價數據（供上篇屋主議價報告）
              </h2>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  周邊近半年同類型實價登錄成交行情（支援直接貼上多筆文字或表格）
                </label>
                <textarea
                  rows={4}
                  value={input.recentComps}
                  onChange={(e) => onUpdateInput({ recentComps: e.target.value })}
                  placeholder={
                    '例：\n115/08 同社區6樓 42.8坪 成交 2,860萬（單價66.8萬/坪）\n115/06 鄰近新生華廈9樓 40.2坪 成交 2,650萬（單價65.9萬/坪）'
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  目前周邊在售競品開價
                </label>
                <textarea
                  rows={2}
                  value={input.activeCompetitors}
                  onChange={(e) => onUpdateInput({ activeCompetitors: e.target.value })}
                  placeholder="例：同社區10樓開價 3,150萬（43坪，附裝潢已賣 75 天）；隔壁社區高樓層開價 2,990萬（41坪）"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    區域平均去化天數
                  </label>
                  <input
                    type="text"
                    value={input.avgDaysOnMarket}
                    onChange={(e) => onUpdateInput({ avgDaysOnMarket: e.target.value })}
                    placeholder="例：95"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    央行限貸／近期市場買氣觀察
                  </label>
                  <input
                    type="text"
                    value={input.marketObservation}
                    onChange={(e) => onUpdateInput({ marketObservation: e.target.value })}
                    placeholder="例：限貸令下換屋族自備款緊縮，高於實價逾 8% 之物件帶看量明顯偏低"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Group C: Buyer Value & Deterministic Mortgage Params */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-4 flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#007A5E]" />
              <h2 className="text-base font-bold text-[#1E293B]">
                03. 生活機能與貸款試算參數（供下篇買方報告）
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  交通機能
                </label>
                <input
                  type="text"
                  value={input.transport}
                  onChange={(e) => onUpdateInput({ transport: e.target.value })}
                  placeholder="例：步行大安森林公園站 5 分鐘、多線公車"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  學區資源
                </label>
                <input
                  type="text"
                  value={input.schoolDistrict}
                  onChange={(e) => onUpdateInput({ schoolDistrict: e.target.value })}
                  placeholder="例：金華國小、金華國中明星雙學區"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  商圈採買
                </label>
                <input
                  type="text"
                  value={input.commercialArea}
                  onChange={(e) => onUpdateInput({ commercialArea: e.target.value })}
                  placeholder="例：永康商圈、全聯與傳統市場步行可達"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  未來建設利多
                </label>
                <input
                  type="text"
                  value={input.futureDevelopment}
                  onChange={(e) => onUpdateInput({ futureDevelopment: e.target.value })}
                  placeholder="例：周邊危老都更推案帶動街廓翻新與保值性"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                />
              </div>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-4">
              <div className="mb-2.5 text-xs font-bold text-[#007A5E]">
                前端精準房貸試算參數（即時運算，零 AI 心算誤差）
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    預估成交價（萬）
                  </label>
                  <input
                    type="text"
                    value={input.estimatedDealPriceWan}
                    onChange={(e) => onUpdateInput({ estimatedDealPriceWan: e.target.value })}
                    placeholder="例：2950"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] placeholder:font-sans placeholder:text-slate-400 focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
                <div>
                  <label htmlFor="report-loan-ratio" className="mb-1 block text-xs font-semibold text-slate-700">
                    貸款成數（%）
                  </label>
                  <input
                    type="number"
                    id="report-loan-ratio"
                    min={MIN_LOAN_RATIO}
                    max={MAX_LOAN_RATIO}
                    step="any"
                    required
                    aria-invalid={!loanRatioValid}
                    aria-describedby="report-loan-ratio-hint"
                    value={input.loanRatioPercent}
                    onChange={(e) =>
                      onUpdateInput({ loanRatioPercent: e.target.value === '' ? '' : e.target.valueAsNumber })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                  <p id="report-loan-ratio-hint" className={loanRatioValid ? 'mt-1 text-xs text-slate-500' : 'mt-1 text-xs text-red-700'}>
                    {loanRatioHint}
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    年利率（%）
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={10}
                    step={0.05}
                    value={input.annualRatePercent}
                    onChange={(e) =>
                      onUpdateInput({ annualRatePercent: Number(e.target.value) || 2.2 })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-num text-[#1E293B] focus:border-[#007A5E] focus:outline-none focus:ring-2 focus:ring-[#007A5E]/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    貸款年期
                  </label>
                  <select
                    value={input.loanYears}
                    onChange={(e) => onUpdateInput({ loanYears: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono-num text-[#1E293B] focus:border-[#007A5E] focus:outline-none"
                  >
                    <option value={20}>20 年</option>
                    <option value={30}>30 年（預設）</option>
                    <option value={40}>40 年</option>
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    寬限期選項
                  </label>
                  <select
                    value={input.graceYears}
                    onChange={(e) => onUpdateInput({ graceYears: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#007A5E] focus:outline-none"
                  >
                    <option value={0}>無寬限期（全程本息平均攤還）</option>
                    <option value={2}>寬限期 2 年（前 2 年僅繳息）</option>
                    <option value={3}>寬限期 3 年（前 3 年僅繳息）</option>
                    <option value={5}>寬限期 5 年（前 5 年僅繳息）</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-5">
              <button
                type="button"
                disabled={loading || !loanRatioValid}
                onClick={handleGenerateDualReport}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#007A5E] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#00624B] disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {loading
                    ? 'AI 正在同步產出屋主議價與買方銷售雙向報告書...'
                    : '一鍵生成「上、下雙篇完整報告書」'}
                </span>
              </button>
            </div>
          </section>
        </div>

        {/* Right: Dual Report Preview + Presentation Mode + Print PDF + Checklist */}
        <div className="space-y-5 xl:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            {/* Toolbar: Seller/Buyer Switcher + Tablet Presentation + Print PDF */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setActiveDoc('seller')}
                  className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
                    activeDoc === 'seller'
                      ? 'bg-white text-[#007A5E] shadow-sm'
                      : 'text-slate-600 hover:text-[#1E293B]'
                  }`}
                >
                  上篇｜屋主議價報告書
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDoc('buyer')}
                  className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
                    activeDoc === 'buyer'
                      ? 'bg-white text-[#007A5E] shadow-sm'
                      : 'text-slate-600 hover:text-[#1E293B]'
                  }`}
                >
                  下篇｜買方銷售報告書
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canDeliverReport || savingDb}
                  onClick={async () => {
                    setSavingDb(true);
                    try {
                      await onSaveToDb();
                    } finally {
                      setSavingDb(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#007A5E] bg-white px-3.5 py-2 text-xs font-semibold text-[#007A5E] transition-colors hover:bg-[#ECFDF5] disabled:opacity-45"
                >
                  {savingDb ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{savingDb ? '儲存中...' : '儲存至資料庫'}</span>
                </button>
                <button
                  type="button"
                  disabled={!canDeliverReport}
                  onClick={() => setPresentationMode(true)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B] transition-colors hover:bg-slate-50 disabled:opacity-45"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>平板簡報模式</span>
                </button>
                <button
                  type="button"
                  disabled={!canDeliverReport}
                  onClick={handlePrintPdf}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1E293B] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-45"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>一鍵列印／另存 PDF</span>
                </button>
              </div>
            </div>

            {/* Report Content Preview */}
            {(reportNeedsUpdate || reportNeedsReview) && (
              <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                {reportNeedsUpdate
                  ? '物件資料已變更。請重新生成雙向報告，才能儲存、簡報或列印。'
                  : '這份舊報告可供預覽。請重新生成雙向報告，才能儲存、簡報或列印。'}
              </p>
            )}
            {!output ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                <FileText className="h-10 w-10 text-slate-400" />
                <h3 className="mt-3 text-base font-bold text-[#1E293B]">
                  一次填寫表單，同步產出屋主與買方雙向專業提案書
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                  填妥左側物件資料、實價行情與生活機能後點選「一鍵生成」，系統將由 AI 撰寫議價與銷售剖析，並自動整合分頁三的空間變裝對比圖與精準房貸本息攤還試算表。
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                {activeDoc === 'seller'
                  ? renderSellerReportBody(false)
                  : renderBuyerReportBody(false)}
              </div>
            )}

            {/* Verification Checklist */}
            <div className="mt-5">
              <ChecklistPanel items={checks} />
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Tablet Presentation Mode Overlay */}
      {presentationMode && canDeliverReport && (
        <div className="no-print fixed inset-0 z-50 flex flex-col bg-[#F8FAFC]">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#007A5E] text-sm font-extrabold text-white">
                太
              </span>
              <span className="text-sm font-bold text-[#1E293B] sm:text-base">
                {input.propertyName} ・ 現場簡報模式
              </span>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveDoc('seller')}
                className={`whitespace-nowrap rounded-md px-4 py-2 text-sm font-bold transition-colors ${
                  activeDoc === 'seller'
                    ? 'bg-[#007A5E] text-white'
                    : 'text-slate-600 hover:text-[#1E293B]'
                }`}
              >
                上篇｜屋主議價報告書
              </button>
              <button
                type="button"
                onClick={() => setActiveDoc('buyer')}
                className={`whitespace-nowrap rounded-md px-4 py-2 text-sm font-bold transition-colors ${
                  activeDoc === 'buyer'
                    ? 'bg-[#007A5E] text-white'
                    : 'text-slate-600 hover:text-[#1E293B]'
                }`}
              >
                下篇｜買方銷售報告書
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#1E293B] hover:bg-slate-50"
              >
                <Printer className="h-4 w-4" />
                <span>列印／PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setPresentationMode(false)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1E293B] px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Minimize2 className="h-4 w-4" />
                <span>結束簡報</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
            <div className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
              {activeDoc === 'seller'
                ? renderSellerReportBody(true)
                : renderBuyerReportBody(true)}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated A4 Print / Save PDF Root (hidden on screen, cleanly paginated on print) */}
      {canDeliverReport && (
        <div className="print-only print-report-root hidden">
          <div>{renderSellerReportBody(false)}</div>
          <div className="print-page-break">{renderBuyerReportBody(false)}</div>
        </div>
      )}
    </>
  );
}
