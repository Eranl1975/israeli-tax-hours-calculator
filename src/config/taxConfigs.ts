// ============================================================
// EDITABLE TAX CONFIGURATIONS
// ============================================================
// These are editable defaults only.
// Tax rules change annually — verify with a certified tax advisor.
// To update for a new year: clone the nearest config and update values.
// The calculation engine never reads these directly — it receives a
// TaxConfig object at runtime, so these are purely initialization data.
// ============================================================

import type { TaxConfig } from '../domain/types';

// Annual brackets, salary income, NIS. Source: see src/tax/incomeTaxConfig.ts

// Section 45A: employee pension contributions earn a tax credit
const PENSION_CREDIT = { pensionCreditRate: 0.35, pensionCreditMaxPct: 0.07, pensionQualifyingIncome: 9700 };

export const TAX_CONFIG_REGULAR_2025: TaxConfig = {
  id: 'regular-2025',
  name: 'מדרגות מס 2025',
  year: 2025,
  isDefault: true,
  notes: 'לפי לוח הניכויים של רשות המסים לשנת 2025.',
  brackets: [
    { min: 0,       max: 84120,   rate: 0.10, label: '10%' },
    { min: 84120,   max: 120720,  rate: 0.14, label: '14%' },
    { min: 120720,  max: 193800,  rate: 0.20, label: '20%' },
    { min: 193800,  max: 269280,  rate: 0.31, label: '31%' },
    { min: 269280,  max: 560280,  rate: 0.35, label: '35%' },
    { min: 560280,  max: null,    rate: 0.47, label: '47%' },
  ],
  creditPointMonthlyValue: 242,   // NIS per credit point per month
  surtaxThreshold: 721560,        // Annual income above which 3% surtax applies
  surtaxRate: 0.03,               // On top of the 47% bracket, never inside it
  ...PENSION_CREDIT,
};

export const TAX_CONFIG_EXPANDED_2026: TaxConfig = {
  id: 'expanded-2026',
  name: 'מדרגות מס 2026',
  year: 2026,
  notes: 'לפי לוח הניכויים של רשות המסים לשנת 2026.',
  brackets: [
    { min: 0,       max: 84120,   rate: 0.10, label: '10%' },
    { min: 84120,   max: 120720,  rate: 0.14, label: '14%' },
    { min: 120720,  max: 228000,  rate: 0.20, label: '20%' },
    { min: 228000,  max: 301200,  rate: 0.31, label: '31%' },
    { min: 301200,  max: 560280,  rate: 0.35, label: '35%' },
    { min: 560280,  max: null,    rate: 0.47, label: '47%' },
  ],
  creditPointMonthlyValue: 242,
  surtaxThreshold: 721560,
  surtaxRate: 0.03,
  ...PENSION_CREDIT,
};

// All available configs (used to populate selector)
export const ALL_TAX_CONFIGS: TaxConfig[] = [
  TAX_CONFIG_REGULAR_2025,
  TAX_CONFIG_EXPANDED_2026,
];

export function getTaxConfigById(id: string): TaxConfig {
  return ALL_TAX_CONFIGS.find(c => c.id === id) ?? TAX_CONFIG_REGULAR_2025;
}
