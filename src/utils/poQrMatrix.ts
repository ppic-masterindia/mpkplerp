import QRCode from 'qrcode';

export interface QrMatrixData {
  size: number;
  get: (row: number, col: number) => boolean;
}

export function createQrMatrix(text: string): QrMatrixData {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  return {
    size,
    get: (row: number, col: number) => Boolean(qr.modules.get(row, col)),
  };
}

/**
 * Merges consecutive dark modules per row into a single compact SVG path
 * for crisp infinite-DPI rendering with minimal DOM nodes.
 */
export function buildQrSvgPath(text: string): { size: number; path: string } {
  const matrix = createQrMatrix(text);
  const segments: string[] = [];
  for (let r = 0; r < matrix.size; r += 1) {
    let c = 0;
    while (c < matrix.size) {
      if (!matrix.get(r, c)) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < matrix.size && matrix.get(r, c)) {
        c += 1;
      }
      const len = c - start;
      segments.push(`M${start} ${r}h${len}v1h-${len}z`);
    }
  }
  return { size: matrix.size, path: segments.join('') };
}
