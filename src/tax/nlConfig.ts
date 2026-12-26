// ============================================================
// BITUACH LEUMI + HEALTH INSURANCE CONFIGURATION
// ============================================================
// Employee share only, resident aged 18 to retirement. Checked 2026-12-26 against
// the National Insurance Institute:
//   rates:  https://www.btl.gov.il/Insurance/Rates/Pages/לעובדים%20שכירים.aspx
//   2025 thresholds: circular 1515 (in force from February 2025)
//   2026 thresholds: circular "שינוי בתשלום דמי ביטוח ... לשנת 2026"
// January 2025 used slightly different values; it is not modelled.
// ============================================================

import type { NLConfig } from '../models/types';

const RATES = {
  // Up to the lower threshold
  blRateLow: 0.0104,
  healthRateLow: 0.0323,
  // Above it, up to the ceiling
  blRateHigh: 0.07,
  healthRateHigh: 0.0517,
};

export const NL_CONFIG_2025: NLConfig = {
  year: 2025,
  notes: 'לפי הביטוח הלאומי, בתוקף מפברואר 2025.',
  lowerThreshold: 7522,
  ceiling: 50695,
  ...RATES,
};

export const NL_CONFIG_2026: NLConfig = {
  year: 2026,
  notes: 'לפי הביטוח הלאומי, בתוקף מינואר 2026.',
  lowerThreshold: 7703,
  ceiling: 51910,
  ...RATES,
};

export function getNLConfigByYear(year: number): NLConfig {
  return year >= 2026 ? NL_CONFIG_2026 : NL_CONFIG_2025;
}
