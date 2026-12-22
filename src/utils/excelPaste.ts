import { RawMaterial } from '../types/inventory';

export interface ParsedExcelClipboard {
  rows: string[][];
  isMultiPaste: boolean;
}

/**
 * Parses clipboard text copied from Excel / Google Sheets / CSV columns.
 * Handles CRLF/LF newlines, tab-separated columns, quoted Excel cells, and trailing blank lines.
 */
export function parseExcelClipboard(rawText: string): ParsedExcelClipboard {
  if (!rawText) return { rows: [], isMultiPaste: false };

  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');

  // Strip trailing completely empty lines that Excel appends to every copied range
  while (rawLines.length > 0 && rawLines[rawLines.length - 1].trim() === '') {
    rawLines.pop();
  }

  const rows = rawLines
    .map((line) =>
      line.split('\t').map((cell) => {
        let cleaned = cell.trim();
        if (cleaned.length >= 2 && cleaned.startsWith('"') && cleaned.endsWith('"')) {
          cleaned = cleaned.slice(1, -1).replace(/""/g, '"').trim();
        }
        return cleaned;
      })
    )
    .filter((cols) => cols.some((c) => c.length > 0));

  const isMultiPaste = rows.length > 1 || (rows.length === 1 && rows[0].length > 1);
  return { rows, isMultiPaste };
}

/**
 * Parses a pasted numeric cell (strips currency symbols, commas, spaces).
 */
export function parseNumericCell(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹$,\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return String(num);
}

/**
 * Matches a pasted Excel cell (item code or item description) to a RawMaterial.
 * Prioritizes exact SKU match, then exact name match, then compact alphanumeric SKU match.
 */
export function matchMaterialFromCell(
  cellValue: string,
  materials: RawMaterial[],
  preferredField: 'sku' | 'name' | 'both' = 'sku'
): RawMaterial | undefined {
  const trimmed = (cellValue || '').trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();

  if (preferredField === 'name') {
    const exactName = materials.find((m) => m.name.trim().toLowerCase() === lower);
    if (exactName) return exactName;
    const exactSku = materials.find((m) => m.sku.trim().toLowerCase() === lower);
    if (exactSku) return exactSku;
  } else {
    const exactSku = materials.find((m) => m.sku.trim().toLowerCase() === lower);
    if (exactSku) return exactSku;
    const exactName = materials.find((m) => m.name.trim().toLowerCase() === lower);
    if (exactName) return exactName;
  }

  // Fallback: ignore spaces / hyphens / underscores when comparing SKUs
  const compact = lower.replace(/[\s\-_]+/g, '');
  if (compact.length >= 2) {
    const compactSku = materials.find(
      (m) => m.sku.trim().toLowerCase().replace(/[\s\-_]+/g, '') === compact
    );
    if (compactSku) return compactSku;
  }

  return undefined;
}
