export interface MortgageParams {
  priceWan: number;
  loanRatioPercent: number | '';
  annualRatePercent: number;
  years: number;
  graceYears: number;
}

export interface MortgageScenarioRow {
  label: string;
  loanRatioPercent: number;
  years: number;
  downPaymentWan: number;
  loanAmountWan: number;
  graceMonthlyTwd: number;
  amortizedMonthlyTwd: number;
}

export type MortgageResult = {
  priceWan: number;
  downPaymentWan: number;
  loanAmountWan: number;
  loanPrincipalTwd: number;
  annualRatePercent: number;
  years: number;
  graceYears: number;
  graceMonthlyTwd: number;
  amortizedMonthlyTwd: number;
  totalInterestWan: number;
  totalPaymentWan: number;
  scenarios: MortgageScenarioRow[];
} & (
  | { valid: true; loanRatioPercent: number }
  | { valid: false; loanRatioPercent: null }
);

export const MIN_LOAN_RATIO = 10;
export const MAX_LOAN_RATIO = 90;

export function isValidLoanRatio(value: MortgageParams['loanRatioPercent']): value is number {
  return typeof value === 'number' && value >= MIN_LOAN_RATIO && value <= MAX_LOAN_RATIO;
}

function calcAmortizedMonthly(principalTwd: number, monthlyRate: number, months: number): number {
  if (principalTwd <= 0 || months <= 0) return 0;
  if (monthlyRate <= 0) return Math.round(principalTwd / months);
  const factor = Math.pow(1 + monthlyRate, months);
  return Math.round((principalTwd * monthlyRate * factor) / (factor - 1));
}

export function calculateMortgage(params: MortgageParams): MortgageResult {
  const priceWan = Number.isFinite(params.priceWan) && params.priceWan > 0 ? params.priceWan : 0;
  const loanRatioPercent = params.loanRatioPercent;
  const annualRatePercent = Math.min(15, Math.max(0.1, Number(params.annualRatePercent) || 2.2));
  const years = Math.min(40, Math.max(5, Math.round(Number(params.years) || 30)));
  const graceYears = Math.min(Math.min(5, years - 1), Math.max(0, Math.round(Number(params.graceYears) || 0)));

  if (priceWan <= 0 || !isValidLoanRatio(loanRatioPercent)) {
    return {
      valid: false,
      priceWan,
      loanRatioPercent: null,
      downPaymentWan: 0,
      loanAmountWan: 0,
      loanPrincipalTwd: 0,
      annualRatePercent,
      years,
      graceYears,
      graceMonthlyTwd: 0,
      amortizedMonthlyTwd: 0,
      totalInterestWan: 0,
      totalPaymentWan: 0,
      scenarios: [],
    };
  }

  const loanAmountWan = Number(((priceWan * loanRatioPercent) / 100).toFixed(1));
  const downPaymentWan = Number((priceWan - loanAmountWan).toFixed(1));
  const loanPrincipalTwd = Math.round(loanAmountWan * 10000);
  const monthlyRate = annualRatePercent / 100 / 12;

  const graceMonths = graceYears * 12;
  const amortMonths = (years - graceYears) * 12;

  const graceMonthlyTwd = Math.round(loanPrincipalTwd * monthlyRate);
  const amortizedMonthlyTwd = calcAmortizedMonthly(loanPrincipalTwd, monthlyRate, amortMonths);

  const totalPaymentTwd = graceMonthlyTwd * graceMonths + amortizedMonthlyTwd * amortMonths;
  const totalInterestTwd = Math.max(0, totalPaymentTwd - loanPrincipalTwd);

  const buildScenario = (label: string, ratio: number, yr: number): MortgageScenarioRow => {
    const lAmtWan = Number(((priceWan * ratio) / 100).toFixed(1));
    const dPayWan = Number((priceWan - lAmtWan).toFixed(1));
    const principal = Math.round(lAmtWan * 10000);
    const gYr = Math.min(graceYears, yr - 1);
    const gMonthly = Math.round(principal * monthlyRate);
    const aMonthly = calcAmortizedMonthly(principal, monthlyRate, (yr - gYr) * 12);
    return {
      label,
      loanRatioPercent: ratio,
      years: yr,
      downPaymentWan: dPayWan,
      loanAmountWan: lAmtWan,
      graceMonthlyTwd: gMonthly,
      amortizedMonthlyTwd: aMonthly,
    };
  };

  const scenarios: MortgageScenarioRow[] = [
    buildScenario('穩健 20 年期', loanRatioPercent, 20),
    buildScenario('主流 30 年期', loanRatioPercent, 30),
    buildScenario('輕鬆 40 年期', loanRatioPercent, 40),
    buildScenario('限貸 7 成方案（30 年）', 70, 30),
  ];

  return {
    valid: true,
    priceWan,
    loanRatioPercent,
    downPaymentWan,
    loanAmountWan,
    loanPrincipalTwd,
    annualRatePercent,
    years,
    graceYears,
    graceMonthlyTwd,
    amortizedMonthlyTwd,
    totalInterestWan: Number((totalInterestTwd / 10000).toFixed(1)),
    totalPaymentWan: Number((totalPaymentTwd / 10000).toFixed(1)),
    scenarios,
  };
}

export function formatTwd(amount: number): string {
  return `NT$ ${Math.round(amount).toLocaleString('zh-TW')}`;
}
