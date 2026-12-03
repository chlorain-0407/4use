export const propertyImportLabels = {
  propertyName: '案名／地址',
  priceWan: '開價（萬）',
  totalPing: '總建坪（坪）',
  layout: '格局',
  floor: '樓層',
  buildingAge: '屋齡（年）',
  features: '物件特色',
  recentComps: '實價登錄',
  activeCompetitors: '在售競品',
  avgDaysOnMarket: '平均銷售天數',
  marketObservation: '市場觀察',
  transport: '交通',
  schoolDistrict: '學區',
  commercialArea: '生活機能',
  futureDevelopment: '未來建設',
} as const;

export type PropertyImportKey = keyof typeof propertyImportLabels;
export interface PropertyImportField {
  key: PropertyImportKey;
  value: string;
  evidence: string;
}
