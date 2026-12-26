// ============================================================
// Reading payslip figures from OCR text. Pure functions.
//
// A payslip prints a monthly and a cumulative amount side by side, so an amount
// counts only when it is clearly monthly. When several could be, none is chosen:
// they are returned as candidates for the user to pick from.
// ============================================================

export const FIELDS = ['gross', 'taxableGross', 'nlGross', 'creditPoints'] as const;
export type Field = (typeof FIELDS)[number];

export type ExtractedData = Partial<Record<Field, number>> & {
  /** Fields with more than one possible monthly amount */
  candidates?: Partial<Record<Field, number[]>>;
};

// A Hebrew-aware word edge: \b does not work next to Hebrew letters.
const NOT_IN_WORD = '(?<![א-ת])';
const WORD_END = '(?![א-ת])';
const label = (source: string) => new RegExp(`${NOT_IN_WORD}(?:${source})${WORD_END}`, 'g');

interface LabelPattern {
  regex: RegExp;
  /**
   * PDF text arrives in visual order: words run left to right and may lose the space
   * between them ("61,500 20,500 הכנסה למסברוטו"), so amounts stand before the label.
   */
  visual: boolean;
}
const logical = (source: string): LabelPattern => ({ regex: label(source), visual: false });
const visual = (source: string): LabelPattern => ({ regex: label(source), visual: true });

// Groups are tried in order; a later one is used only when the earlier ones found nothing.
const RULES: Record<Field, { groups: LabelPattern[][]; min: number; max: number }> = {
  gross: {
    groups: [
      [
        logical(`ברוטו\\s*לתשלום|(?:סך[ -]*ה?כל|סה["']{0,2}כ)\\s*ה?תשלומים`),
        visual(`לתשלום\\s*ברוטו|ה?תשלומים\\s*(?:סך[ -]*ה?כל|ה?כל[ -]*סך|סה["']{0,2}כ)`),
      ],
      [logical(`(?:סה["']{0,2}כ\\s*)?(?:שכר\\s*)?ברוטו(?!\\s*ל)`)],
    ],
    min: 1000,
    max: 200_000,
  },
  taxableGross: {
    groups: [[
      logical(`(?:שכר\\s*)?ברוטו\\s*ל[ -]?מס(?:\\s*הכנסה)?|(?:שכר|הכנסה)\\s*חייבת?\\s*[בל]מס(?:\\s*הכנסה)?`),
      visual(`(?:הכנסה\\s*)?למס\\s*ברוטו(?:\\s*שכר)?|(?:הכנסה\\s*)?[בל]מס\\s*חייבת?\\s*(?:שכר|הכנסה)`),
    ]],
    min: 1000,
    max: 200_000,
  },
  nlGross: {
    groups: [[
      logical(`(?:שכר\\s*)?ברוטו\\s*ל[ -]?(?:ביטוח\\s*לאומי|ב["'.]{0,2}ל)|שכר\\s*חייב\\s*[בל]ביטוח\\s*לאומי`),
      visual(`(?:לאומי\\s*לביטוח|לב["'.]{0,2}ל)\\s*ברוטו(?:\\s*שכר)?|לאומי\\s*[בל]ביטוח\\s*חייב\\s*שכר`),
    ]],
    min: 1000,
    max: 200_000,
  },
  creditPoints: {
    groups: [[logical(`נקודות\\s*(?:זיכוי|מס)|נ["']{0,2}ז`), visual(`(?:זיכוי|מס)\\s*נקודות`)]],
    min: 0,
    max: 20,
  },
};

const CUMULATIVE = /^(?:ה?מצטבר(?:ת|ים|ות)?|שנתי(?:ת)?|מתחילת|YTD)$/i;
const MONTHLY = /^(?:ה?חודשי(?:ת)?|ה?חודש|ה?שוטף|ה?נוכחי(?:ת)?)$/;
const CURRENCY = /^ש["']{0,2}ח$/;
const TOKENS = /[א-תA-Za-z]+(?:["']{1,2}[א-תA-Za-z]+)?|\d[\d,]*(?:\.\d+)?/g;

export function normalize(s: string): string {
  return s
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/["״“”]/g, '"')
    .replace(/['׳‘’]/g, "'")
    .replace(/\r\n|\r/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ');
}

/** Percentages and dates are not amounts. */
function dropNonAmounts(line: string): string {
  return line.replace(/\d+(?:\.\d+)?\s*%/g, ' ').replace(/\d{1,2}[/.-](?:\d{1,2}[/.-])?(?:20\d{2})(?!\d)/g, ' ');
}

// 'unsure': the heading has two columns and the line only one amount
type Kind = 'monthly' | 'cumulative' | 'plain' | 'unsure';
interface Amount { value: number; kind: Kind }

const tokensOf = (s: string) => s.match(TOKENS) ?? [];
const isNumber = (t: string) => /^\d/.test(t);

const toAmount = (token: string, kind: Kind): Amount => ({ value: parseFloat(token.replace(/,/g, '')), kind });

/** Amounts that belong to a label: up to the next word that names something else. */
function amountsAlong(tokens: string[], startKind: Kind): Amount[] {
  const found: Amount[] = [];
  let kind = startKind;
  for (const token of tokens) {
    if (isNumber(token)) found.push(toAmount(token, kind));
    else if (CUMULATIVE.test(token)) kind = 'cumulative';
    else if (MONTHLY.test(token)) kind = 'monthly';
    else if (!CURRENCY.test(token)) break;
  }
  return found;
}

/** Amounts directly before a label, with no word of any kind in between. */
function amountsTouching(tokens: string[]): Amount[] {
  const reversed = [...tokens].reverse();
  const end = reversed.findIndex(t => !isNumber(t) && !CURRENCY.test(t));
  return (end === -1 ? reversed : reversed.slice(0, end)).filter(isNumber).reverse().map(t => toAmount(t, 'plain'));
}

/** All amounts of one label, in the order they stand on the line. */
function amountsFor(before: string[], after: string[], isVisual: boolean): Amount[] {
  if (isVisual) {
    const amounts = amountsAlong([...before].reverse(), 'plain').reverse();
    if (amounts.length > 0) return amounts;
  }
  const amounts = amountsAlong(after, CUMULATIVE.test(before.at(-1) ?? '') ? 'cumulative' : 'plain');
  return amounts.length > 0 ? amounts : amountsTouching(before);
}

/** Column order from a heading such as "תיאור חודשי מצטבר", or null when the line is not one. */
function columnsOf(line: string): Kind[] | null {
  const tokens = tokensOf(line);
  if (tokens.some(isNumber)) return null;
  const kinds = tokens.flatMap((t): Kind[] => (CUMULATIVE.test(t) ? ['cumulative'] : MONTHLY.test(t) ? ['monthly'] : []));
  return kinds.length ? kinds : null;
}

/** The monthly amount, when exactly one is certain; otherwise the possible ones. */
function readField(lines: string[], patterns: LabelPattern[], min: number, max: number): { value?: number; options: number[] } {
  const seen: Record<Exclude<Kind, 'cumulative'>, Set<number>> = { monthly: new Set(), plain: new Set(), unsure: new Set() };
  let columns: Kind[] | null = null;

  for (const raw of lines) {
    const line = dropNonAmounts(raw);
    columns = columnsOf(line) ?? columns;
    for (const { regex, visual: isVisual } of patterns) {
      for (const match of line.matchAll(regex)) {
        const before = tokensOf(line.slice(0, match.index));
        const after = tokensOf(line.slice(match.index + match[0].length));
        let amounts = amountsFor(before, after, isVisual);

        // Unmarked amounts take their meaning from the heading above, when the columns line up
        if (columns && amounts.every(a => a.kind === 'plain')) {
          const heading = columns;
          if (heading.length === amounts.length) amounts = amounts.map((a, i) => ({ ...a, kind: heading[i] }));
          else if (heading.every(k => k === 'cumulative')) amounts = amounts.map(a => ({ ...a, kind: 'cumulative' }));
          // A lone sum may sit in either column. Credit points are normally printed once.
          else if (heading.includes('cumulative') && min > 0) amounts = amounts.map(a => ({ ...a, kind: 'unsure' }));
        }
        for (const { value, kind } of amounts) {
          if (value >= min && value <= max && kind !== 'cumulative') seen[kind].add(value);
        }
      }
    }
  }
  const certain = [...(seen.monthly.size ? seen.monthly : seen.plain)];
  if (certain.length === 1) return { value: certain[0], options: [] };
  return { options: certain.length ? certain : [...seen.unsure] };
}

export function extractFromText(text: string): ExtractedData {
  const lines = normalize(text).split('\n').map(l => l.trim()).filter(Boolean);
  const data: ExtractedData = {};
  for (const field of FIELDS) {
    const { groups, min, max } = RULES[field];
    for (const patterns of groups) {
      const { value, options } = readField(lines, patterns, min, max);
      if (value !== undefined) data[field] = value;
      else if (options.length > 0) data.candidates = { ...data.candidates, [field]: options };
      else continue;
      break;
    }
  }
  return data;
}
