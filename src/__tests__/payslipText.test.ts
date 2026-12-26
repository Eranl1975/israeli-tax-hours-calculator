import { describe, expect, it } from 'vitest';
import { extractFromText } from '../services/payslipText';
import { applyExtracted, missingFigures } from '../domain/payslipImport';

describe('monthly and cumulative amounts', () => {
  it.each([
    ['same line', 'ברוטו למס הכנסה 18,000 מצטבר 108,000'],
    ['cumulative first', 'ברוטו למס הכנסה מצטבר 108,000 חודשי 18,000'],
    ['colon and currency', 'ברוטו למס הכנסה: ש"ח 18,000.00 מצטבר: 108,000.00'],
    ['column heading', 'תיאור חודשי מצטבר\nברוטו למס הכנסה 18,000 108,000'],
    ['reversed column heading', 'תיאור מצטבר חודשי\nברוטו למס הכנסה 108,000 18,000'],
    ['amount before the label', '18,000 ברוטו למס הכנסה'],
    ['separate cumulative section', 'ברוטו למס הכנסה 18,000\nנתונים מצטברים\nברוטו למס הכנסה 108,000'],
    ['cumulative before the label', 'ברוטו למס הכנסה 18,000\nמצטבר ברוטו למס הכנסה 108,000'],
    ['with a date', 'ברוטו למס הכנסה 06/2025 18,000'],
    ['with a rate', 'ברוטו למס הכנסה 18,000 31%'],
    ['direction marks', '\u200fברוטו\u00a0למס  הכנסה\u200e 18,000'],
  ])('%s', (_name, text) => {
    expect(extractFromText(text).taxableGross).toBe(18_000);
  });

  it('does not guess between two unmarked amounts', () => {
    const data = extractFromText('ברוטו למס הכנסה 18,000 108,000');
    expect(data.taxableGross).toBeUndefined();
    expect(data.candidates?.taxableGross).toEqual([18_000, 108_000]);
  });

  it('never returns an amount that is only cumulative', () => {
    expect(extractFromText('ברוטו למס הכנסה מצטבר 108,000')).toEqual({});
    expect(extractFromText('נתונים מצטברים\nברוטו למס הכנסה 108,000')).toEqual({});
  });
});

describe('PDF text in visual order', () => {
  // Exactly what the PDF parser returns for a synthetic Hebrew payslip
  const pdf = [
    '        03/2026  לחודש סינתטי שכרתלוש',
    '    מצטבר      חודשי               תיאור',
    '54,000.00  18,000.00         תשלומיםסה"כ',
    '61,500.00  20,500.00      הכנסה למסברוטו',
    '60,000.00  20,000.00   לאומי לביטוחברוטו',
    '                2.25         זיכוינקודות',
  ].join('\n');

  it('reads every field', () => {
    expect(extractFromText(pdf)).toEqual({ gross: 18_000, taxableGross: 20_500, nlGross: 20_000, creditPoints: 2.25 });
  });

  it('reads a marked cumulative amount, and does not guess unmarked ones', () => {
    expect(extractFromText('61,500 מצטבר 20,500 הכנסה למס ברוטו')).toEqual({ taxableGross: 20_500 });
    expect(extractFromText('61,500 20,500 הכנסה למס ברוטו').candidates?.taxableGross).toEqual([61_500, 20_500]);
  });
});

it('a lone amount under a monthly/cumulative heading needs confirmation', () => {
  const data = extractFromText('תיאור חודשי מצטבר\nברוטו למס הכנסה 108,000');
  expect(data.taxableGross).toBeUndefined();
  expect(data.candidates?.taxableGross).toEqual([108_000]);
});

describe('each amount goes to its own field', () => {
  it('a full synthetic payslip', () => {
    const text = [
      'תלוש שכר לחודש 03/2025',
      'תיאור חודשי מצטבר',
      'שכר יסוד 16,000 48,000',
      'סה"כ תשלומים 18,000 54,000',
      'ברוטו למס הכנסה 20,500 61,500',
      'ברוטו לביטוח לאומי 20,000 60,000',
      'נקודות זיכוי 2.25',
      'נטו לתשלום 13,000 39,000',
    ].join('\n');
    expect(extractFromText(text)).toEqual({ gross: 18_000, taxableGross: 20_500, nlGross: 20_000, creditPoints: 2.25 });
  });

  it('taxable gross alone is not reported as pay', () => {
    expect(extractFromText('ברוטו למס הכנסה 20,500').gross).toBeUndefined();
  });

  it('two fields on one line do not mix', () => {
    expect(extractFromText('ברוטו למס 20,500 ברוטו לב"ל 20,000')).toEqual({ taxableGross: 20_500, nlGross: 20_000 });
  });

  it('a bare gross line is used only when there is no explicit total', () => {
    expect(extractFromText('ברוטו 18,000').gross).toBe(18_000);
    expect(extractFromText('ברוטו 17,000\nסך-הכל התשלומים 18,000').gross).toBe(18_000);
  });
});

describe('an amount that may be wrong is never filled in', () => {
  it.each([
    'למס ברוטו 20,500', 'הכנסה למס ברוטו 20,500', '20,500 הכנסה למסברוטו',
  ])('a tax line in visual order is not pay: %s', text => {
    expect(extractFromText(text)).toEqual({ taxableGross: 20_500 });
  });

  it('a low monthly amount does not make the cumulative one the answer', () => {
    expect(extractFromText('ברוטו למס 900 108,000')).toEqual({ candidates: { taxableGross: [900, 108_000] } });
    expect(extractFromText('תיאור חודשי מצטבר\nברוטו למס 900 108,000')).toEqual({ candidates: { taxableGross: [900] } });
    expect(extractFromText('נ"ז 2.25 27.00').creditPoints).toBe(2.25);
  });

  it.each(['-18,000', ':-18,000', '18,000-', '\u221218,000', '(18,000)', '₪-18,000'])('a negative amount: %s', amount => {
    expect(extractFromText(`ברוטו למס ${amount}`)).toEqual({});
    expect(extractFromText(`סה"כ תשלומים ${amount}\nברוטו 17,000`)).toEqual({});
    expect(extractFromText(`ברוטו למס ${amount} 108,000`)).toEqual({ candidates: { taxableGross: [108_000] } });
  });

  it.each(['ברוטו למס-18,000', 'ברוטו למס - 18,000', 'ברוטו למס: 18,000'])('a separator is not a sign: %s', text => {
    expect(extractFromText(text)).toEqual({ taxableGross: 18_000 });
  });

  it('a label without an amount does not take the one of its neighbour', () => {
    expect(extractFromText('ברוטו למס 20,500 ברוטו לב"ל')).toEqual({ taxableGross: 20_500 });
    expect(extractFromText('נטו לתשלום 13,000 ברוטו למס')).toEqual({});
    expect(extractFromText('הכנסה למס ברוטו 20,000 לאומי לביטוח ברוטו')).toEqual({ nlGross: 20_000 });
    expect(extractFromText('18,000 ברוטו למס 20,000 ברוטו לב"ל')).toEqual({ candidates: { taxableGross: [18_000, 20_000] } });
    expect(extractFromText('900 ברוטו למס 20,000 ברוטו לב"ל')).toEqual({ candidates: { taxableGross: [900, 20_000] } });
    expect(extractFromText('מצטבר חודשי\n900 ברוטו למס 20,000 ברוטו לב"ל').taxableGross).toBeUndefined();
    expect(extractFromText('מצטבר\n18,000 ברוטו למס 18,000 ברוטו לב"ל')).toEqual({});
    expect(extractFromText('חודשי מצטבר\n18,000 ברוטו למס 18,000 ברוטו לב"ל').taxableGross).toBeUndefined();
    expect(extractFromText('-900 ברוטו למס 20,000 ברוטו לב"ל')).toEqual({ candidates: { taxableGross: [20_000] } });
  });
});

describe('credit points', () => {
  it.each([
    'נ״ז 2.25', 'נ"ז 2.25', "נ''ז: 2.25", 'נ׳ז 2.25', 'נז 2.25', 'נ״ז:2.25', 'נקודות זיכוי 2.25', 'נקודות זיכוי: 2.25 שווי 544.50',
  ])('%s', text => {
    expect(extractFromText(text).creditPoints).toBe(2.25);
  });

  it('zero points is a value, and the letters inside another word are not a label', () => {
    expect(extractFromText('נקודות זיכוי 0').creditPoints).toBe(0);
    expect(extractFromText('גנז 5').creditPoints).toBeUndefined();
  });
});

describe('importing one payslip after another', () => {
  const first = applyExtracted({ gross: 18_000, taxableGross: 20_500, nlGross: 20_000, creditPoints: 4 });

  it('a complete payslip can be calculated', () => {
    expect(missingFigures(first.form)).toEqual([]);
  });

  it('missing credit points stay empty and block the calculation', () => {
    const { form, notices } = applyExtracted({ gross: 15_000 });
    expect(form).toMatchObject({ gross: 15_000, creditPoints: null, taxableGross: null, nlGross: null });
    expect(missingFigures(form)).toEqual(['נקודות זיכוי']);
    expect(notices.some(n => n.includes('נקודות הזיכוי לא זוהו'))).toBe(true);
  });

  it('missing pay stays empty, and an unresolved choice counts as missing', () => {
    expect(missingFigures(applyExtracted({ creditPoints: 2.25 }).form)).toEqual(['ברוטו לתשלום']);
    const unresolved = extractFromText('סה"כ תשלומים 18,000 108,000\nנ"ז 2.25');
    expect(missingFigures(applyExtracted(unresolved).form)).toEqual(['ברוטו לתשלום']);
  });

  it('zero credit points is allowed', () => {
    expect(missingFigures(applyExtracted({ gross: 15_000, creditPoints: 0 }).form)).toEqual([]);
  });
});
