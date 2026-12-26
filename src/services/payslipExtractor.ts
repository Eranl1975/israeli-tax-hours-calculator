// ============================================================
// Payslip Extractor — powered by LiteParse (local server)
// Sends the file to 127.0.0.1:3001 and reads the figures from the text
// (see payslipText.ts). No data ever leaves this machine.
// ============================================================

import { extractFromText, type ExtractedData } from './payslipText';

export type { ExtractedData };

export type OcrProgressCallback = (pct: number, status: string) => void;

// ---------------------------------------------------------------------------
// Step 1: Upload file → local LiteParse/Tesseract server → raw text
// ---------------------------------------------------------------------------
async function parseViaServer(
  file: File,
  onProgress: OcrProgressCallback,
): Promise<string> {
  onProgress(10, 'שולח קובץ לשרת מקומי...');
  const formData = new FormData();
  formData.append('file', file);

  let response: Response;
  try {
    response = await fetch('/api/parse', { method: 'POST', body: formData });
  } catch {
    throw new Error('שרת הניתוח אינו זמין — הרץ: npm run dev');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
    throw new Error(`שגיאת ניתוח: ${body.error ?? response.statusText}`);
  }

  onProgress(80, 'מנתח טקסט...');
  const { text } = (await response.json()) as { text: string };
  return text ?? '';
}

// ---------------------------------------------------------------------------
// Full pipeline
// ---------------------------------------------------------------------------
export async function extractFromFile(
  file: File,
  onProgress: OcrProgressCallback,
): Promise<ExtractedData> {
  onProgress(0, 'מתחיל...');
  const text = await parseViaServer(file, onProgress);

  onProgress(90, 'מחלץ נתונים...');
  const data = extractFromText(text);
  onProgress(100, 'הושלם');
  return data;
}
