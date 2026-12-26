// ============================================================
// Applying an extracted payslip to the form
// A new payslip replaces every figure. What was not read is left empty and
// reported, so figures of two payslips are never mixed.
// ============================================================

import type { ExtractedData } from '../services/payslipExtractor';

export interface FormFigures {
  gross: number | null;
  taxableGross: number | null;
  nlGross: number | null;
  creditPoints: number | null;
  pensionPct: number;
}

export const DEFAULT_FORM: FormFigures = {
  gross: null,
  taxableGross: null,
  nlGross: null,
  creditPoints: 2.25,
  pensionPct: 6,
};

export function applyExtracted(data: ExtractedData): { form: FormFigures; notices: string[] } {
  const form: FormFigures = {
    gross: data.gross ?? null,
    taxableGross: data.taxableGross ?? null,
    nlGross: data.nlGross ?? null,
    creditPoints: data.creditPoints ?? null,
    pensionPct: DEFAULT_FORM.pensionPct,
  };
  const notices: string[] = [];
  if (form.gross === null) notices.push('ברוטו לתשלום לא זוהה בתלוש. יש להזין אותו ידנית.');
  if (form.creditPoints === null) notices.push('נקודות הזיכוי לא זוהו בתלוש. יש להזין אותן ידנית.');
  if (form.taxableGross === null) notices.push('ברוטו למס הכנסה לא זוהה. החישוב מניח שהוא שווה לברוטו לתשלום.');
  if (form.nlGross === null) notices.push('ברוטו לביטוח לאומי לא זוהה. החישוב מניח שהוא שווה לברוטו למס הכנסה.');
  notices.push(`שיעור הפנסיה אינו נקרא מהתלוש. מוצגת ברירת המחדל, ${DEFAULT_FORM.pensionPct}%.`);
  return { form, notices };
}

/** The required figures that are still missing. Nothing is calculated until this is empty. */
export function missingFigures(form: FormFigures): string[] {
  const missing: string[] = [];
  if (form.gross === null || form.gross <= 0) missing.push('ברוטו לתשלום');
  if (form.creditPoints === null) missing.push('נקודות זיכוי');
  return missing;
}
