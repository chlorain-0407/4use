import {
  AgentProfile,
  CheckItem,
  DualReportInput,
  DualReportOutput,
  ListingCardState,
  RoomStagingItem,
  SocialCardState,
} from '../types/workspace';

export function evaluateModule1Checks(
  profile: AgentProfile,
  social: SocialCardState
): CheckItem[] {
  const hasIdentity =
    profile.brand.trim().length > 0 &&
    profile.branchName.trim().length > 0 &&
    profile.agentName.trim().length > 0;
  const hasContact = profile.phone.trim().length > 0 || profile.lineId.trim().length > 0;
  const hasIp = Boolean(profile.activeIpPhoto || social.generatedIpPhoto);
  const hasCopy = social.headline.trim().length > 0;

  return [
    {
      id: 'm1-ip',
      label: '個人形象／Q 版主體照已就緒',
      passed: hasIp,
      hint: '請於步驟 1 套用個人原照或已儲存的形象照',
    },
    {
      id: 'm1-copy',
      label: '溫暖關懷標語已填寫',
      passed: hasCopy,
      hint: '請於步驟 2 生成或輸入主標語',
    },
    {
      id: 'm1-brand',
      label: '品牌、分店與姓名完整標示',
      passed: hasIdentity,
      hint: '請於頂部個人檔案補齊分店與姓名',
    },
    {
      id: 'm1-contact',
      label: '聯絡電話或 LINE ID 已填入',
      passed: hasContact,
      hint: '請至少填寫電話或 LINE ID 之一',
    },
  ];
}

export function evaluateModule2Checks(
  profile: AgentProfile,
  listing: ListingCardState
): CheckItem[] {
  const hasPhotos = listing.photos.length > 0;
  const hasSpecs =
    listing.communityName.trim().length > 0 &&
    listing.priceWan.trim().length > 0 &&
    listing.totalPing.trim().length > 0;
  const hasHeadlineAndTags =
    listing.headline.trim().length > 0 &&
    listing.highlights.filter((h) => h.trim().length > 0).length >= 3;
  const hasPersonalIp = Boolean(profile.activeIpPhoto);
  const hasAgentCta =
    profile.branchName.trim().length > 0 &&
    profile.agentName.trim().length > 0 &&
    (profile.phone.trim().length > 0 || profile.lineId.trim().length > 0);

  return [
    {
      id: 'm2-ip',
      label: '已嵌入本人個人形象／Q 版 IP 照（必備）',
      passed: hasPersonalIp,
      hint: '未設定個人 IP 照容易漏放，請先完成設定',
    },
    {
      id: 'm2-photo',
      label: '已上傳物件實景主視覺照',
      passed: hasPhotos,
      hint: '請上傳 1～3 張物件照片',
    },
    {
      id: 'm2-specs',
      label: '社區案名、總價與坪數齊全',
      passed: hasSpecs,
      hint: '請補齊基本物件規格',
    },
    {
      id: 'm2-copy',
      label: '吸睛主標題與至少 3 項核心賣點',
      passed: hasHeadlineAndTags,
      hint: '請點選 AI 亮點提煉或手動輸入',
    },
    {
      id: 'm2-cta',
      label: '分店、姓名與預約賞屋專線 CTA 完整',
      passed: hasAgentCta,
      hint: '請於頂部個人檔案補齊聯絡方式',
    },
  ];
}

export function evaluateModule3Checks(items: RoomStagingItem[]): CheckItem[] {
  const hasOriginal = items.length > 0;
  const hasStaged = items.some((i) => Boolean(i.stagedRawUrl && i.stagedCompliantUrl));

  return [
    {
      id: 'm3-upload',
      label: '已上傳原始屋況照片',
      passed: hasOriginal,
      hint: '請上傳 1～2 張室內照片',
    },
    {
      id: 'm3-staged',
      label: '已完成 AI 四合一空間變裝',
      passed: hasStaged,
      hint: '可從作品紀錄載入已儲存的變裝結果',
    },
    {
      id: 'm3-disclaimer',
      label: '強制壓印不可關閉之合規警語',
      passed: hasStaged,
      hint: '完成變裝後 Canvas 自動壓印合規警語',
    },
  ];
}

export function evaluateModule4Checks(
  input: DualReportInput,
  output: DualReportOutput | null,
  hasStagedComparison: boolean,
  mortgageValid: boolean
): CheckItem[] {
  return [
    {
      id: 'm4-seller',
      label: '上篇｜屋主議價報告書已生成',
      passed: Boolean(output?.sellerReport),
      hint: '填妥表單後點選一鍵生成雙向報告書',
    },
    {
      id: 'm4-buyer',
      label: '下篇｜買方銷售報告書已生成',
      passed: Boolean(output?.buyerReport),
      hint: '與上篇同步產出',
    },
    {
      id: 'm4-staging',
      label: '已帶入模組三 AI 空間變裝前後對比圖',
      passed: hasStagedComparison,
      hint: '有已儲存的空間變裝作品時，可載入以加入前後對比圖',
    },
    {
      id: 'm4-mortgage',
      label: '前端精準房貸本息攤還試算已計算',
      passed: mortgageValid && Boolean(input.estimatedDealPriceWan || input.askingPriceWan),
      hint: '請填入預估成交價或開價以啟用月付金試算表',
    },
  ];
}
