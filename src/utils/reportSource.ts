import type { DualReportInput } from '../types/workspace';

// The AI uses property and market details. The mortgage table is recalculated separately.
export function getReportSourceKey(input: DualReportInput): string {
  return JSON.stringify([
    input.propertyName,
    input.askingPriceWan,
    input.buildingPing,
    input.layout,
    input.buildingAge,
    input.propertyStrengths,
    input.recentComps,
    input.activeCompetitors,
    input.avgDaysOnMarket,
    input.marketObservation,
    input.transport,
    input.schoolDistrict,
    input.commercialArea,
    input.futureDevelopment,
  ]);
}
