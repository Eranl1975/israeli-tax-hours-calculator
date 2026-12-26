import { describe, expect, it } from 'vitest';
import { computeNet, roomToNextRate } from '../domain/payslipNet';
import { computeTaxableIncome } from '../domain/salaryEngine';
import { TAX_CONFIG_REGULAR_2025, TAX_CONFIG_EXPANDED_2026 } from '../config/taxConfigs';
import { INCOME_TAX_CONFIG_2025, INCOME_TAX_CONFIG_2026 } from '../tax/incomeTaxConfig';

// All payslips here are synthetic. Expected amounts are worked out by hand from the
// 2025 and 2026 deduction booklets and the National Insurance circulars.

describe('surtax is charged once', () => {
  it('100,000 taxable pays 47% above 46,690 plus 3% above 60,130', () => {
    const r = computeNet({ gross: 100_000, creditPoints: 0, pensionPct: 0 }, 2025);
    expect(r.surtax).toBeCloseTo((100_000 - 60_130) * 0.03, 2);
    expect(r.incomeTax).toBeCloseTo(37_839.1 + 1_196.1, 1);
    expect(r.marginalBracket).toContain('50%');
  });

  it.each([2025, 2026])('one more shekel above the threshold costs 50 agorot (%i)', year => {
    const tax = (gross: number) => computeNet({ gross, creditPoints: 0, pensionPct: 0 }, year).incomeTax;
    expect(tax(80_001) - tax(80_000)).toBeCloseTo(0.5, 4);
    expect(tax(55_001) - tax(55_000)).toBeCloseTo(0.47, 4);
  });

  it('the bracket table adds up to the tax shown before credits', () => {
    const r = computeNet({ gross: 90_000, creditPoints: 0, pensionPct: 0 }, 2026);
    expect(r.breakdowns.reduce((s, b) => s + b.tax, 0)).toBeCloseTo(r.incomeTax, 2);
  });
});

describe('employee pension', () => {
  const without = computeNet({ gross: 20_000, creditPoints: 2.25, pensionPct: 0 }, 2025);
  const with6 = computeNet({ gross: 20_000, creditPoints: 2.25, pensionPct: 6 }, 2025);

  it('leaves the net pay and appears in the deductions', () => {
    expect(with6.pension).toBeCloseTo(1200, 2);
    expect(with6.totalDeductions).toBeCloseTo(with6.incomeTax + with6.nl + with6.health + 1200, 2);
    expect(with6.netToBank).toBeCloseTo(20_000 - with6.totalDeductions, 2);
  });

  it('earns the section 45A credit, up to 7% of 9,700, and does not reduce the tax base', () => {
    expect(with6.taxBase).toBe(20_000);
    expect(with6.pensionCredit).toBeCloseTo(9_700 * 0.07 * 0.35, 2);
    expect(without.incomeTax - with6.incomeTax).toBeCloseTo(237.65, 2);
    const low = computeNet({ gross: 8_000, creditPoints: 0, pensionPct: 6 }, 2025);
    expect(low.pensionCredit).toBeCloseTo(480 * 0.35, 2);
  });
});

describe('each figure is calculated from its own base', () => {
  // 18,000 paid, 2,500 taxable benefits, of which 2,000 insurable
  const r = computeNet({ gross: 18_000, taxableGross: 20_500, nlGross: 20_000, creditPoints: 2.25, pensionPct: 6 }, 2025);

  it('tax on 20,500, insurance on 20,000, net from the 18,000 paid', () => {
    const tax = 701 + 427 + 1218 + (20_500 - 16_150) * 0.31 - 2.25 * 242 - 237.65;
    const nl = 7_522 * 0.0104 + (20_000 - 7_522) * 0.07;
    const health = 7_522 * 0.0323 + (20_000 - 7_522) * 0.0517;
    expect(r.incomeTax).toBeCloseTo(tax, 2);
    expect(r.nl).toBeCloseTo(nl, 2);
    expect(r.health).toBeCloseTo(health, 2);
    expect(r.netToBank).toBeCloseTo(18_000 - tax - nl - health - 1_080, 2);
  });

  it('falls back from insurance base to tax base to pay', () => {
    expect(computeNet({ gross: 10_000, taxableGross: 12_000, creditPoints: 0, pensionPct: 0 }, 2025).nlBase).toBe(12_000);
    expect(computeNet({ gross: 10_000, creditPoints: 0, pensionPct: 0 }, 2025)).toMatchObject({ taxBase: 10_000, nlBase: 10_000 });
  });

  it('does not hide deductions that exceed the pay', () => {
    expect(computeNet({ gross: 3_000, taxableGross: 40_000, creditPoints: 0, pensionPct: 0 }, 2025).netToBank).toBeLessThan(0);
  });
});

describe('published values', () => {
  it('2026 widens the 20% and 31% brackets', () => {
    const tax = (y: number) => computeNet({ gross: 25_100, creditPoints: 0, pensionPct: 0 }, y).incomeTax;
    expect(tax(2026)).toBeCloseTo(701 + 427 + 8_940 * 0.2 + 6_100 * 0.31, 2);
    expect(tax(2025) - tax(2026)).toBeCloseTo(2_850 * 0.11 + 2_660 * 0.04, 2);
  });

  it.each([[2025, 7_522, 50_695], [2026, 7_703, 51_910]])('insurance stops at the ceiling of %i', (year, low, ceiling) => {
    const r = computeNet({ gross: 80_000, creditPoints: 0, pensionPct: 0 }, year);
    expect(r.nl).toBeCloseTo(low * 0.0104 + (ceiling - low) * 0.07, 2);
    expect(r.health).toBeCloseTo(low * 0.0323 + (ceiling - low) * 0.0517, 2);
  });

  it('the annual tables are the monthly ones times twelve', () => {
    for (const [year, month] of [[TAX_CONFIG_REGULAR_2025, INCOME_TAX_CONFIG_2025], [TAX_CONFIG_EXPANDED_2026, INCOME_TAX_CONFIG_2026]] as const) {
      expect(year.brackets.map(b => b.rate)).toEqual(month.brackets.map(b => b.rate));
      expect(year.brackets.map(b => b.max)).toEqual(month.brackets.map(b => (b.max === null ? null : b.max * 12)));
      expect(year.surtaxThreshold).toBe(month.surtaxMonthlyThreshold * 12);
    }
  });

  it('the annual engine agrees with the monthly one', () => {
    const annual = computeTaxableIncome({
      baseMonthlyGross: 70_000, plannedMonthlyHours: 182, workdaysInMonth: 22, creditPoints: 2.25, targetBracketIndex: 0,
      hourlyRateOverride: 0, additionalTaxableMonthly: 0, overtimeIncome: 0, bonusIncome: 0, secondEmployerIncome: 0,
      pensionContributionPct: 6, scenarioName: '', taxConfigId: '',
    }, TAX_CONFIG_REGULAR_2025);
    expect(annual.monthlyTaxAfterCredits).toBeCloseTo(computeNet({ gross: 70_000, creditPoints: 2.25, pensionPct: 6 }, 2025).incomeTax, 2);
  });
});

describe('room to the next rate', () => {
  it.each([[10_000, 60], [10_060, 6_090], [50_000, 10_130], [60_130, null]])('from %i', (base, room) => {
    expect(roomToNextRate(base, INCOME_TAX_CONFIG_2025)).toBe(room);
  });

  it('adding exactly that much pay reaches the threshold, pension or not', () => {
    const gross = 10_000;
    const room = roomToNextRate(computeNet({ gross, creditPoints: 0, pensionPct: 6 }, 2026).taxBase, INCOME_TAX_CONFIG_2026)!;
    const at = computeNet({ gross: gross + room, creditPoints: 0, pensionPct: 6 }, 2026);
    expect(at.marginalBracket).toBe('14%');
    expect(computeNet({ gross: gross + room + 1, creditPoints: 0, pensionPct: 6 }, 2026).marginalBracket).toBe('20%');
  });
});
