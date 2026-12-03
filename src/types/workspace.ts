export type ModuleId =
  | 'personal-ip'
  | 'listing-card'
  | 'space-staging'
  | 'dual-report'
  | 'saved-works';

export type WorkModuleType =
  | 'social_card'
  | 'listing_card'
  | 'space_staging'
  | 'dual_report';

export interface SavedProfileRecord {
  id: string;
  profileKey: string;
  brand: string;
  branchName: string;
  agentName: string;
  phone: string;
  lineId: string;
  uploadedPortraits: string[];
  activeIpPhoto: string | null;
  activeIpLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedWorkRecord {
  id: string;
  moduleType: WorkModuleType;
  title: string;
  summary: string;
  branchName: string;
  agentName: string;
  previewImage: string | null;
  payload: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface AgentProfile {
  brand: string;
  branchName: string;
  agentName: string;
  phone: string;
  lineId: string;
  uploadedPortraits: string[];
  activeIpPhoto: string | null;
  activeIpLabel: string;
}

export type IpStyle = 'business' | 'chibi_3d' | 'chibi_illust';
export type SocialCardPurpose = 'festival' | 'morning' | 'cover';
export type SocialCardTemplate = 'classic' | 'editorial' | 'warm';

export interface GreetingSlogan {
  headline: string;
  subcopy: string;
  tone: string;
}

export interface SocialCardState {
  ipStyle: IpStyle;
  generatedIpPhoto: string | null;
  purpose: SocialCardPurpose;
  festivalPreset: string;
  customFestival: string;
  slogans: GreetingSlogan[];
  selectedSloganIndex: number;
  headline: string;
  subcopy: string;
  aiBackgroundUrl: string | null;
  template: SocialCardTemplate;
}

export type ListingAspect = '9:16' | '4:5';
export type ListingTemplate = 'pacific' | 'slate' | 'minimal';

export interface ListingCardState {
  photos: string[];
  primaryPhotoIndex: number;
  communityName: string;
  priceWan: string;
  totalPing: string;
  layout: string;
  floor: string;
  keywords: string;
  headline: string;
  subheadline: string;
  highlights: string[];
  aspect: ListingAspect;
  template: ListingTemplate;
}

export type RoomType = '客廳' | '主臥' | '次臥' | '兒童房' | '餐廳';
export type InteriorStyle = '現代簡約' | '溫馨北歐' | '質感輕奢' | '日式無印';
export type ComparisonLayout = 'horizontal' | 'vertical';

export interface RoomStagingItem {
  id: string;
  originalUrl: string;
  roomType: RoomType;
  interiorStyle: InteriorStyle;
  stagedRawUrl: string | null;
  stagedCompliantUrl: string | null;
  structureReviewed?: boolean;
  comparisonHorizontalUrl: string | null;
  comparisonVerticalUrl: string | null;
}

export interface DualReportInput {
  propertyName: string;
  askingPriceWan: string;
  buildingPing: string;
  layout: string;
  buildingAge: string;
  propertyStrengths: string;
  recentComps: string;
  activeCompetitors: string;
  avgDaysOnMarket: string;
  marketObservation: string;
  transport: string;
  schoolDistrict: string;
  commercialArea: string;
  futureDevelopment: string;
  estimatedDealPriceWan: string;
  loanRatioPercent: number | '';
  annualRatePercent: number;
  loanYears: number;
  graceYears: number;
}

export interface CompTableRow {
  label: string;
  category: string;
  totalPriceWan: string;
  areaPing: string;
  unitPriceWan: string;
  note: string;
}

export interface NegotiationStrategy {
  title: string;
  objective: string;
  talkingPoint: string;
}

export interface DualReportOutput {
  sellerReport: {
    executiveSummary: string;
    marketOverview: string;
    compTableRows: CompTableRow[];
    absorptionAndCreditAnalysis: string;
    suggestedPricing: {
      recommendedListRange: string;
      targetDealRange: string;
      rationale: string;
    };
    negotiationStrategies: NegotiationStrategy[];
  };
  buyerReport: {
    executiveSummary: string;
    valueHighlights: {
      transport: string;
      school: string;
      commercial: string;
      futureDevelopment: string;
    };
    layoutAndConditionStrengths: string[];
    stagingValuePitch: string;
    offerStrategyPoints: string[];
  };
}

export interface CheckItem {
  id: string;
  label: string;
  passed: boolean;
  hint?: string;
}

export const COMPLIANCE_DISCLAIMER =
  '本圖為 AI 空間配置示意圖，僅供裝潢參考，實際屋況與格局以現場實景為準';
