// ============================================================
// Net pay from the figures printed on a monthly payslip
// Pure functions, no UI.
// ============================================================

import { calculateIncomeTax, calculatePensionCredit } from '../tax/incomeTaxEngine';
import { calculateNL } from '../tax/nlEngine';
import { getIncomeTaxConfigByYear } from '../tax/incomeTaxConfig';
import { getNLConfigByYear } from '../tax/nlConfig';
import type { IncomeTaxConfig } from '../models/types';

export interface PayslipFigures {
  /** ברוטו לתשלום: money actually paid */
  gross: number;
  /** ברוטו למס הכנסה: also includes taxable benefits that are not paid in cash. Defaults to gross. */
  taxableGross?: number;
  /** ברוטו לביטוח לאומי. Defaults to taxableGross: most taxable benefits are insurable too. */
  nlGross?: number;
  creditPoints: number;
  pensionPct: number;
}

export interface CalcResult {
  taxBase: number;
  nlBase: number;
  incomeTax: number;
  creditReduction: number;
  pensionCredit: number;
  surtax: number;
  taxBeforeCredits: number;
  marginalBracket: string;
  effectiveRate: number;
  nl: number;
  health: number;
  pension: number;
  totalDeductions: number;
  /** Negative when deductions exceed the pay entered: shown as is, not hidden as zero. */
  netToBank: number;
  breakdowns: { label: string; rate: number; income: number; tax: number; isActive: boolean }[];
}

export function computeNet(figures: PayslipFigures, year: number): CalcResult {
  const { gross, creditPoints, pensionPct } = figures;
  const config = getIncomeTaxConfigByYear(year);
  const taxBase = figures.taxableGross ?? gross;
  const nlBase = figures.nlGross ?? taxBase;
  const pension = (pensionPct / 100) * gross;
  const pensionCredit = calculatePensionCredit(pension, taxBase, config);
  const tr = calculateIncomeTax(taxBase, creditPoints, config, pensionCredit);
  const nl = calculateNL(nlBase, getNLConfigByYear(year));
  const totalDeductions = tr.netTax + nl.blAmount + nl.healthAmount + pension;

  const breakdowns = tr.breakdowns.map(b => ({
    label: b.bracketLabel,
    rate: b.rate,
    income: b.incomeInBracket,
    tax: b.taxInBracket,
    isActive: b.isHighestReached,
  }));
  if (tr.surtax > 0) {
    breakdowns.push({
      label: 'מס יסף 3%',
      rate: config.surtaxRate,
      income: taxBase - config.surtaxMonthlyThreshold,
      tax: tr.surtax,
      isActive: true,
    });
  }

  return {
    taxBase,
    nlBase,
    incomeTax: tr.netTax,
    creditReduction: tr.creditReduction,
    pensionCredit,
    surtax: tr.surtax,
    taxBeforeCredits: tr.taxBeforeCredits,
    marginalBracket: tr.marginalBracketLabel,
    effectiveRate: tr.effectiveRate,
    nl: nl.blAmount,
    health: nl.healthAmount,
    pension,
    totalDeductions,
    netToBank: gross - totalDeductions,
    breakdowns,
  };
}

/**
 * How much more monthly taxable pay reaches a higher marginal rate, or null at the top.
 * An employee's pension contribution is not deducted from taxable income, so one
 * more shekel of regular pay moves the tax base by exactly one shekel.
 */
export function roomToNextRate(taxBase: number, config: IncomeTaxConfig): number | null {
  const thresholds = [...config.brackets.map(b => b.max), config.surtaxMonthlyThreshold];
  const next = thresholds.filter((t): t is number => t !== null && t > taxBase).sort((a, b) => a - b)[0];
  return next === undefined ? null : next - taxBase;
}
