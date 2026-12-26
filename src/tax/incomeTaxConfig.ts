// ============================================================
// INCOME TAX CONFIGURATION — monthly brackets, salary income
// ============================================================
// Source: Israel Tax Authority, monthly deduction booklets for 2025 and 2026
// (לוח ניכויים חודשי), chapters ב and ג. Checked 2026-12-26.
//   https://www.gov.il/BlobFolder/generalpage/income-tax-monthly-deductions-booklet/he/generalInformation_income-tax-monthly-deductions-booklet_monthly-deductions-booklet-2025.pdf
//   https://www.gov.il/BlobFolder/generalpage/income-tax-monthly-deductions-booklet/he/generalInformation_income-tax-monthly-deductions-booklet_monthly-deductions-booklet-2026.pdf
// The top bracket is 47%. Surtax (3%, section 121B) is a separate tax on top of
// it, so it must never be folded into the brackets as 50%.
// ============================================================

import type { IncomeTaxConfig } from '../models/types';

const COMMON = {
  creditPointMonthlyValue: 242,
  surtaxMonthlyThreshold: 60130, // 721,560 a year
  surtaxRate: 0.03,
  // Employee pension contributions give a tax CREDIT (section 45A). They do not reduce taxable income.
  pensionCreditRate: 0.35,
  pensionCreditMaxPct: 0.07,
  pensionQualifyingIncome: 9700,
};

export const INCOME_TAX_CONFIG_2025: IncomeTaxConfig = {
  id: 'income-tax-2025',
  name: 'מדרגות מס הכנסה 2025',
  year: 2025,
  notes: 'לפי לוח הניכויים החודשי של רשות המסים לשנת 2025.',
  brackets: [
    { min: 0,      max: 7010,   rate: 0.10, label: '10%' },
    { min: 7010,   max: 10060,  rate: 0.14, label: '14%' },
    { min: 10060,  max: 16150,  rate: 0.20, label: '20%' },
    { min: 16150,  max: 22440,  rate: 0.31, label: '31%' },
    { min: 22440,  max: 46690,  rate: 0.35, label: '35%' },
    { min: 46690,  max: null,   rate: 0.47, label: '47%' },
  ],
  ...COMMON,
};

export const INCOME_TAX_CONFIG_2026: IncomeTaxConfig = {
  id: 'income-tax-2026',
  name: 'מדרגות מס הכנסה 2026',
  year: 2026,
  notes: 'לפי לוח הניכויים החודשי של רשות המסים לשנת 2026: מדרגת 20% עד ₪19,000 ומדרגת 31% עד ₪25,100.',
  brackets: [
    { min: 0,      max: 7010,   rate: 0.10, label: '10%' },
    { min: 7010,   max: 10060,  rate: 0.14, label: '14%' },
    { min: 10060,  max: 19000,  rate: 0.20, label: '20%' },
    { min: 19000,  max: 25100,  rate: 0.31, label: '31%' },
    { min: 25100,  max: 46690,  rate: 0.35, label: '35%' },
    { min: 46690,  max: null,   rate: 0.47, label: '47%' },
  ],
  ...COMMON,
};

export const ALL_INCOME_TAX_CONFIGS = [INCOME_TAX_CONFIG_2025, INCOME_TAX_CONFIG_2026];

export function getIncomeTaxConfigByYear(year: number): IncomeTaxConfig {
  return ALL_INCOME_TAX_CONFIGS.find(c => c.year === year) ?? INCOME_TAX_CONFIG_2025;
}
