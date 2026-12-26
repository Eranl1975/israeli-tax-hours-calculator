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
      // Not the gross of a tax or insurance line, in either word order
      [logical(`(?:סה["']{0,2}כ\\s*)?(?:שכר\\s*)?(?<!(?:[בל]מס|לביטוח|לב["'.]{0,2}ל)\\s*)ברוטו(?!\\s*ל)`)],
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

const ANY_LABEL = new RegExp(
  Object.values(RULES).flatMap(r => r.groups.flat()).map(p => p.regex.source).join('|'));

const CUMULATIVE = /^(?:ה?מצטבר(?:ת|ים|ות)?|שנתי(?:ת)?|מתחילת|YTD)$/i;
const MONTHLY = /^(?:ה?חודשי(?:ת)?|ה?חודש|ה?שוטף|ה?נוכחי(?:ת)?)$/;
const CURRENCY = /^ש["']{0,2}ח$/;
const TOKENS = /[א-תA-Za-z]+(?:["']{1,2}[א-תA-Za-z]+)?|\u2212?\d[\d,]*(?:\.\d+)?/g;

export function normalize(s: string): string {
  return s
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/["״“”]/g, '"')
    .replace(/['׳‘’]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\r\n|\r/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ');
}

/**
 * Mark negative amounts with U+2212: "-500", "500-" and "(1,500)". A hyphen that touches
 * a word ("למס-18,000") or stands alone ("למס - 18,000") only separates.
 */
function markNegatives(line: string): string {
  return line
    .replace(/(^|[\s₪:])-(?=\d)/g, '$1\u2212')
    .replace(/(?<![\d.,/-])(\d[\d,]*(?:\.\d+)?)-(?=\s|$)/g, '\u2212$1')
    .replace(/\((\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{3,}(?:\.\d+)?)\)/g, '\u2212$1');
}

/** Percentages and dates are not amounts. */
function dropNonAmounts(line: string): string {
  return line.replace(/\d+(?:\.\d+)?\s*%/g, ' ').replace(/\d{1,2}[/.-](?:\d{1,2}[/.-])?(?:20\d{2})(?!\d)/g, ' ');
}

// 'unsure': the heading has two columns and the line only one amount
type Kind = 'monthly' | 'cumulative' | 'plain' | 'unsure';
interface Amount {
  value: number;
  kind: Kind;
  /** Taken from both sides of a label, so it may belong to another one */
  shared?: boolean;
}

const tokensOf = (s: string) => s.match(TOKENS) ?? [];
const isNumber = (t: string) => /^\u2212?\d/.test(t);

const toAmount = (token: string, kind: Kind): Amount => ({ value: parseFloat(token.replace(/,/g, '').replace('\u2212', '-')), kind });

/** Amounts that belong to a label: up to the next word that names something else.
 *  With `toTheEnd`, none when such a word follows, because it may own them. */
function amountsAlong(tokens: string[], startKind: Kind, toTheEnd = false): Amount[] {
  const found: Amount[] = [];
  let kind = startKind;
  for (const token of tokens) {
    if (isNumber(token)) found.push(toAmount(token, kind));
    else if (CUMULATIVE.test(token)) kind = 'cumulative';
    else if (MONTHLY.test(token)) kind = 'monthly';
    else if (!CURRENCY.test(token)) return toTheEnd ? [] : found;
  }
  return found;
}

/** Amounts that open the line, directly before a label. After any word they may be that word's. */
function amountsOpening(tokens: string[]): Amount[] {
  if (!tokens.every(t => isNumber(t) || CURRENCY.test(t))) return [];
  return tokens.filter(isNumber).map(t => toAmount(t, 'plain'));
}

/** All amounts of one label, in the order they stand on the line. */
function amountsFor(before: string[], after: string[], isVisual: boolean, labelFollows: boolean): Amount[] {
  if (isVisual) {
    const amounts = amountsAlong([...before].reverse(), 'plain').reverse();
    if (amounts.length > 0) return amounts;
  }
  const amounts = amountsAlong(after, CUMULATIVE.test(before.at(-1) ?? '') ? 'cumulative' : 'plain', isVisual);
  const opening = amountsOpening(before);
  if (amounts.length === 0) return opening;
  // "18,000 label 20,000 label": the second amount may belong to the second label
  return labelFollows && opening.length > 0 ? [...opening, ...amounts].map(a => ({ ...a, shared: true })) : amounts;
}

/** Column order from a heading such as "תיאור חודשי מצטבר", or null when the line is not one. */
function columnsOf(line: string): Kind[] | null {
  const tokens = tokensOf(line);
  if (tokens.some(isNumber)) return null;
  const kinds = tokens.flatMap((t): Kind[] => (CUMULATIVE.test(t) ? ['cumulative'] : MONTHLY.test(t) ? ['monthly'] : []));
  return kinds.length ? kinds : null;
}

/** The monthly amount, when exactly one is certain; otherwise the possible ones. Null when there is no amount. */
function readField(lines: string[], patterns: LabelPattern[], min: number, max: number): { value?: number; options: number[] } | null {
  const seen: Record<Exclude<Kind, 'cumulative'>, Set<number>> = { monthly: new Set(), plain: new Set(), unsure: new Set() };
  let columns: Kind[] | null = null;

  for (const raw of lines) {
    const line = markNegatives(dropNonAmounts(raw));
    columns = columnsOf(line) ?? columns;
    for (const { regex, visual: isVisual } of patterns) {
      for (const match of line.matchAll(regex)) {
        const before = tokensOf(line.slice(0, match.index));
        const rest = line.slice(match.index + match[0].length);
        let amounts = amountsFor(before, tokensOf(rest), isVisual, ANY_LABEL.test(rest));

        // Unmarked amounts take their meaning from the heading above, when the columns line up
        if (columns && amounts.every(a => a.kind === 'plain')) {
          const heading = columns;
          const shared = amounts.some(a => a.shared); // then the columns do not line up
          if (!shared && heading.length === amounts.length) amounts = amounts.map((a, i) => ({ ...a, kind: heading[i] }));
          else if (heading.every(k => k === 'cumulative')) amounts = amounts.map(a => ({ ...a, kind: 'cumulative' }));
          // A lone sum may sit in either column. Credit points are normally printed once.
          else if (heading.includes('cumulative') && (shared || min > 0)) amounts = amounts.map(a => ({ ...a, kind: 'unsure' }));
        }
        for (const { value, kind } of amounts) {
          // Too large is never the monthly amount. Too small or negative may be, and then
          // the amount beside it is the cumulative one, so it still counts as a possibility.
          if (value <= max && kind !== 'cumulative') seen[kind].add(value);
        }
      }
    }
  }
  const certain = [...(seen.monthly.size ? seen.monthly : seen.plain)];
  if (certain.length === 1 && certain[0] >= min) return { value: certain[0], options: [] };
  const possible = certain.length ? certain : [...seen.unsure];
  return possible.length ? { options: possible.filter(v => v >= 0) } : null;
}

export function extractFromText(text: string): ExtractedData {
  const lines = normalize(text).split('\n').map(l => l.trim()).filter(Boolean);
  const data: ExtractedData = {};
  for (const field of FIELDS) {
    const { groups, min, max } = RULES[field];
    for (const patterns of groups) {
      const read = readField(lines, patterns, min, max);
      if (!read) continue;
      if (read.value !== undefined) data[field] = read.value;
      else if (read.options.length > 0) data.candidates = { ...data.candidates, [field]: read.options };
      break;
    }
  }
  return data;
}
