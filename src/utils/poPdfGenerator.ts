import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PurchaseOrder } from '../types/inventory';
import { DEFAULT_COMPANY_ADDRESS } from './gstUtils';
import {
  buildPoVerificationInfo,
  computePoDisplayTotals,
  formatIndianNumber,
  formatPoDisplayDate,
  formatStateLine,
  getFilledPoAddendumMetaFields,
  getFilledPoMetaFields,
  resolvePoScheduleRows,
} from './poFormatters';
import { createQrMatrix } from './poQrMatrix';

export {
  buildPoVerificationInfo,
  computePoDisplayTotals,
  formatIndianNumber,
  formatPoDisplayDate,
  formatStateLine,
  getFilledPoAddendumMetaFields,
  getFilledPoMetaFields,
  resolvePoScheduleRows,
};

const MASTER_LOGO_URLS = ['/assets/aistudio/master_logo_red_text.png'];

// Modern new-age enterprise slate palette — Master logo wordmark remains the sole Red accent
const INK_PRIMARY: [number, number, number] = [15, 23, 42]; // #0F172A
const INK_BODY: [number, number, number] = [51, 65, 85]; // #334155
const INK_MUTED: [number, number, number] = [100, 116, 139]; // #64748B
const BORDER_SUBTLE: [number, number, number] = [203, 213, 225]; // #CBD5E1
const BORDER_LIGHT: [number, number, number] = [226, 232, 240]; // #E2E8F0
const SURFACE_TINT: [number, number, number] = [248, 250, 252]; // #F8FAFC
const SURFACE_ALT: [number, number, number] = [241, 245, 249]; // #F1F5F9
const WHITE: [number, number, number] = [255, 255, 255];
const LOGO_RED: [number, number, number] = [214, 31, 38]; // Fallback wordmark text only

let cachedLogoDataUrl: string | null = null;
let cachedLogoAspectRatio = 697 / 201;
let logoLoadPromise: Promise<string | null> | null = null;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load logo: ${src}`));
    img.src = src;
  });
}

export function preloadMasterLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return Promise.resolve(cachedLogoDataUrl);
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (logoLoadPromise) return logoLoadPromise;

  logoLoadPromise = (async () => {
    for (const url of MASTER_LOGO_URLS) {
      try {
        const img = await loadImageElement(url);
        const natW = img.naturalWidth || 697;
        const natH = img.naturalHeight || 201;
        cachedLogoAspectRatio = natW / natH;
        // Cap width at 440px (~310 DPI at 36mm print width) to keep PDF crisp and lightweight
        const targetW = Math.min(natW, 440);
        const targetH = Math.max(1, Math.round(targetW / cachedLogoAspectRatio));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/png');
        cachedLogoDataUrl = dataUrl;
        return dataUrl;
      } catch {
        // try next fallback URL
      }
    }
    return null;
  })();

  return logoLoadPromise;
}

function drawRoundedCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  fillColor: [number, number, number] = WHITE,
  borderColor: [number, number, number] = BORDER_SUBTLE,
  radius = 1.6,
  lineWidth = 0.22
): void {
  doc.setFillColor(...fillColor);
  doc.setDrawColor(...borderColor);
  doc.setLineWidth(lineWidth);
  doc.roundedRect(x, y, w, h, radius, radius, 'FD');
}

function drawPoHeaderBanner(
  doc: jsPDF,
  marginX: number,
  contentW: number,
  companyName: string,
  documentTitle: string,
  subtitle: string,
  poNumber: string,
  logoDataUrl: string | null
): number {
  const logoH = 10;
  const logoW = Math.min(35, logoH * cachedLogoAspectRatio);
  const logoX = marginX;
  const logoY = 10;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', logoX, logoY, logoW, logoH, 'master-logo', 'SLOW');
    } catch {
      // ignore image placement fallback
    }
  } else {
    doc.setFont('helvetica', 'bolditalic');
    doc.setFontSize(14);
    doc.setTextColor(...LOGO_RED);
    doc.text('Master', logoX, logoY + 6.4);
    doc.setFont('times', 'italic');
    doc.setFontSize(6.5);
    doc.text('Serve Love', logoX + 5, logoY + 9.2);
  }

  const brandTextX = marginX + logoW + 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_PRIMARY);
  doc.text(companyName.toUpperCase(), brandTextX, 14.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...INK_MUTED);
  doc.text(subtitle, brandTextX, 18.2);

  const rightX = marginX + contentW;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...INK_PRIMARY);
  doc.text(documentTitle, rightX, 13.8, { align: 'right' });

  // Soft modern PO number pill chip
  const poLabel = `PO # ${poNumber}`;
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.4);
  const chipW = Math.max(30, doc.getTextWidth(poLabel) + 5.5);
  const chipH = 5;
  const chipX = rightX - chipW;
  const chipY = 15.8;
  drawRoundedCard(doc, chipX, chipY, chipW, chipH, SURFACE_ALT, BORDER_LIGHT, 1.0, 0.18);
  doc.setTextColor(...INK_PRIMARY);
  doc.text(poLabel, chipX + chipW / 2, chipY + 3.4, { align: 'center' });

  // Crisp slate divider rule (print-friendly hairline weight)
  doc.setDrawColor(...INK_PRIMARY);
  doc.setLineWidth(0.45);
  doc.line(marginX, 23.8, marginX + contentW, 23.8);

  return 28;
}

function drawVectorQrBox(
  doc: jsPDF,
  payload: string,
  authCode: string,
  isApproved: boolean,
  boxX: number,
  boxY: number,
  outerSizeMm: number
): void {
  const quietMm = 1.15;

  // Clean subtle white framed QR card
  drawRoundedCard(doc, boxX, boxY, outerSizeMm, outerSizeMm, WHITE, BORDER_SUBTLE, 1.2, 0.25);

  // Vector QR code with merged horizontal dark runs for crisp output & tiny PDF size
  const matrix = createQrMatrix(payload);
  const drawSizeMm = outerSizeMm - quietMm * 2;
  const moduleMm = drawSizeMm / matrix.size;
  const originX = boxX + quietMm;
  const originY = boxY + quietMm;

  doc.setFillColor(...INK_PRIMARY);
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
      const runW = (c - start) * moduleMm;
      doc.rect(originX + start * moduleMm, originY + r * moduleMm, runW, moduleMm + 0.02, 'F');
    }
  }

  const centerX = boxX + outerSizeMm / 2;
  if (!isApproved) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.9);
    doc.setTextColor(180, 83, 9); // subtle amber draft warning
    doc.text('DRAFT - UNAPPROVED', centerX, boxY + outerSizeMm + 2.4, { align: 'center' });
    doc.setFont('courier', 'normal');
    doc.setFontSize(5.3);
    doc.setTextColor(...INK_MUTED);
    doc.text(authCode, centerX, boxY + outerSizeMm + 4.7, { align: 'center' });
  } else {
    doc.setFont('courier', 'normal');
    doc.setFontSize(5.6);
    doc.setTextColor(...INK_MUTED);
    doc.text(authCode, centerX, boxY + outerSizeMm + 2.7, { align: 'center' });
  }
  doc.setTextColor(...INK_PRIMARY);
}

function drawLabeledField(
  doc: jsPDF,
  label: string,
  value: string,
  x: number,
  y: number,
  maxW: number
): void {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.9);
  doc.setTextColor(...INK_MUTED);
  doc.text(label.toUpperCase(), x, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  doc.setTextColor(...INK_PRIMARY);
  const display = (value || '—').trim() || '—';
  const wrapped = doc.splitTextToSize(display, maxW);
  doc.text(wrapped[0] || '—', x, y + 3.4);
}

function measurePartyCardHeight(
  doc: jsPDF,
  _title: string,
  name: string,
  details: string[],
  maxTextW: number
): number {
  let h = 4.4; // top pad + title baseline
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  const nameWrapped = doc.splitTextToSize(name, maxTextW);
  h += nameWrapped.length * 3.7 + 0.6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.65);
  details.forEach((line) => {
    const wrapped = doc.splitTextToSize(line, maxTextW);
    h += wrapped.length * 3.35;
  });

  return h + 3.6; // bottom pad
}

function renderPartyCardText(
  doc: jsPDF,
  title: string,
  name: string,
  details: string[],
  x: number,
  y: number,
  maxTextW: number
): void {
  let cursorY = y + 4.4;

  // Bold section heading: only INVOICE TO and SUPPLIER (BILL FROM) are bold in party cards
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...INK_PRIMARY);
  doc.text(title.toUpperCase(), x, cursorY);
  cursorY += 4.0;

  // Normal-weight party name (same usual weight as remaining details)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(...INK_PRIMARY);
  const nameWrapped = doc.splitTextToSize(name, maxTextW);
  nameWrapped.forEach((line: string) => {
    doc.text(line, x, cursorY);
    cursorY += 3.7;
  });
  cursorY += 0.4;

  // Clean body lines (strictly normal weight for crisp print readability)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.65);
  details.forEach((rawLine) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...INK_BODY);
    const wrapped = doc.splitTextToSize(rawLine, maxTextW);
    wrapped.forEach((wl: string) => {
      doc.text(wl, x, cursorY);
      cursorY += 3.35;
    });
  });
}

export function buildPurchaseOrderPdf(
  po: PurchaseOrder,
  logoDataUrl: string | null = cachedLogoDataUrl
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
    floatPrecision: 2,
  });

  const marginX = 14;
  const contentW = 182;
  const totals = computePoDisplayTotals(po);
  const verification = buildPoVerificationInfo(po);

  const companyName =
    po.companyName || DEFAULT_COMPANY_ADDRESS.companyName || 'MPee Kitchenette Pvt. Ltd.';
  const companyAddress = po.companyAddress || DEFAULT_COMPANY_ADDRESS.address;
  const companyPhone = po.companyPhone || DEFAULT_COMPANY_ADDRESS.phone || '9876788987';
  const companyGstin = po.companyGstin || DEFAULT_COMPANY_ADDRESS.gstin;
  const companyStateLine = formatStateLine(
    po.companyState || DEFAULT_COMPANY_ADDRESS.stateCode,
    companyGstin
  );
  const companyCin = po.companyCin || DEFAULT_COMPANY_ADDRESS.cin || 'U05190KA2003PTC031682';
  const companyPan = po.companyPan || DEFAULT_COMPANY_ADDRESS.pan || companyGstin.slice(2, 12);
  const companyEmail = po.companyEmail || DEFAULT_COMPANY_ADDRESS.email || 'billing@masterindia.in';
  const supplierStateLine = formatStateLine(po.supplierState, po.supplierGstin);

  // =========================================================================
  // PAGE 1 — MODERN COMPACT PURCHASE ORDER
  // =========================================================================
  let cursorY = drawPoHeaderBanner(
    doc,
    marginX,
    contentW,
    companyName,
    'PURCHASE ORDER',
    'Official Procurement & GST Tax Document',
    po.poNumber,
    logoDataUrl
  );

  // Side-by-side rounded Party Cards with crisp gutter & large top-right QR in Supplier card
  const gutter = 4;
  const cardW = (contentW - gutter) / 2; // 89 mm each
  const leftCardX = marginX;
  const rightCardX = marginX + cardW + gutter;

  const qrOuterSize = 24.5;
  const qrBlockH = qrOuterSize + (verification.isApproved ? 3.2 : 5.4);
  const leftTextMaxW = cardW - 7;
  const rightTextMaxW = cardW - qrOuterSize - 10;

  const invoiceDetails = [
    ...companyAddress.split('\n').filter(Boolean),
    companyPhone ? `Ph No: ${companyPhone}` : '',
    companyGstin ? `GSTIN/UIN: ${companyGstin}` : '',
    companyStateLine,
    companyCin ? `CIN: ${companyCin}` : '',
    companyEmail ? `E-Mail: ${companyEmail}` : '',
  ].filter(Boolean);

  const supplierDetails = [
    ...(po.supplierAddress ? po.supplierAddress.split('\n').map((s) => s.trim()).filter(Boolean) : []),
    po.supplierPhone?.trim() ? `Phone: ${po.supplierPhone.trim()}` : '',
    po.supplierGstin?.trim() ? `GSTIN/UIN: ${po.supplierGstin.trim()}` : '',
    supplierStateLine,
  ].filter(Boolean);

  const leftCardH = measurePartyCardHeight(doc, 'Invoice To', companyName, invoiceDetails, leftTextMaxW);
  const rightCardH = measurePartyCardHeight(
    doc,
    'Supplier (Bill from)',
    po.supplier,
    supplierDetails,
    rightTextMaxW
  );
  const cardH = Math.max(leftCardH, rightCardH, qrBlockH + 6.5);

  drawRoundedCard(doc, leftCardX, cursorY, cardW, cardH, WHITE, BORDER_SUBTLE, 1.6, 0.22);
  renderPartyCardText(
    doc,
    'Invoice To',
    companyName,
    invoiceDetails,
    leftCardX + 3.5,
    cursorY + 0.4,
    leftTextMaxW
  );

  drawRoundedCard(doc, rightCardX, cursorY, cardW, cardH, WHITE, BORDER_SUBTLE, 1.6, 0.22);
  renderPartyCardText(
    doc,
    'Supplier (Bill from)',
    po.supplier,
    supplierDetails,
    rightCardX + 3.5,
    cursorY + 0.4,
    rightTextMaxW
  );

  // Large crisp vector QR vertically centered on the right edge of the Supplier card
  const qrX = rightCardX + cardW - qrOuterSize - 3.2;
  const qrY = cursorY + (cardH - qrBlockH) / 2;
  drawVectorQrBox(doc, verification.payload, verification.authCode, verification.isApproved, qrX, qrY, qrOuterSize);

  cursorY += cardH + 3.0;

  // Compact rounded Metadata Strip — render ONLY filled cells (no empty "—" boxes)
  const metaFields = getFilledPoMetaFields(po);
  if (metaFields.length > 0) {
    const row1 = metaFields.slice(0, 4);
    const row2 = metaFields.slice(4);
    const metaH = row2.length > 0 ? 18 : 11.2;
    drawRoundedCard(doc, marginX, cursorY, contentW, metaH, SURFACE_TINT, BORDER_LIGHT, 1.4, 0.2);

    const row1ColW = contentW / row1.length;
    row1.forEach((field, idx) => {
      drawLabeledField(
        doc,
        field.label,
        field.value,
        marginX + idx * row1ColW + 3.5,
        cursorY + 3.8,
        row1ColW - 5
      );
    });

    if (row2.length > 0) {
      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.18);
      doc.line(marginX + 3, cursorY + 9.0, marginX + contentW - 3, cursorY + 9.0);

      const row2ColW = contentW / row2.length;
      row2.forEach((field, idx) => {
        drawLabeledField(
          doc,
          field.label,
          field.value,
          marginX + idx * row2ColW + 3.5,
          cursorY + 12.3,
          row2ColW - 5
        );
      });
    }

    cursorY += metaH + 3.8;
  }

  // Print-friendly Modern Items Table — omit empty Due Date / Disc. columns when unfilled
  const showDueDateCol = po.items.some((item) =>
    Boolean(formatPoDisplayDate(item.dueDate || po.expectedDate))
  );
  const showDiscCol = po.items.some((item) => (item.discountPercent || 0) > 0);

  const headRow: string[] = ['#', 'DESCRIPTION OF GOODS'];
  if (showDueDateCol) headRow.push('DUE DATE');
  headRow.push('QTY', 'RATE', 'UNIT');
  if (showDiscCol) headRow.push('DISC.');
  headRow.push('AMOUNT');

  const itemBodyRows = po.items.map((item, idx) => {
    const discPct = item.discountPercent || 0;
    const lineAmount =
      typeof item.taxableAmount === 'number'
        ? item.taxableAmount
        : Number((item.orderedQty * item.unitPrice * (1 - discPct / 100)).toFixed(2));
    const cleanRemarks = (item.remarks || '').trim();
    const descText = cleanRemarks
      ? `${item.sku}  ·  ${item.materialName}\n${cleanRemarks}`
      : `${item.sku}  ·  ${item.materialName}`;

    const row: string[] = [String(idx + 1), descText];
    if (showDueDateCol) row.push(formatPoDisplayDate(item.dueDate || po.expectedDate));
    row.push(formatIndianNumber(item.orderedQty), formatIndianNumber(item.unitPrice), item.unit);
    if (showDiscCol) row.push(discPct > 0 ? `${discPct}%` : '');
    row.push(formatIndianNumber(lineAmount, true));
    return row;
  });

  const descColW = 74 + (showDueDateCol ? 0 : 19) + (showDiscCol ? 0 : 11);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const itemColStyles: Record<number, any> = {};
  let colIdx = 0;
  itemColStyles[colIdx++] = { cellWidth: 8, halign: 'center', textColor: INK_MUTED };
  itemColStyles[colIdx++] = { cellWidth: descColW, halign: 'left' };
  if (showDueDateCol) {
    itemColStyles[colIdx++] = { cellWidth: 19, halign: 'center', textColor: INK_BODY };
  }
  itemColStyles[colIdx++] = { cellWidth: 19, halign: 'right' };
  itemColStyles[colIdx++] = { cellWidth: 17, halign: 'right', textColor: INK_BODY };
  itemColStyles[colIdx++] = { cellWidth: 11, halign: 'center', textColor: INK_MUTED };
  if (showDiscCol) {
    itemColStyles[colIdx++] = { cellWidth: 11, halign: 'right', textColor: INK_MUTED };
  }
  itemColStyles[colIdx++] = { cellWidth: 23, halign: 'right' };

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    tableWidth: contentW,
    theme: 'plain',
    head: [headRow],
    body: itemBodyRows,
    headStyles: {
      fillColor: SURFACE_ALT,
      textColor: INK_PRIMARY,
      fontStyle: 'bold',
      fontSize: 6.7,
      halign: 'center',
      valign: 'middle',
      lineColor: BORDER_SUBTLE,
      lineWidth: { top: 0.3, bottom: 0.35, left: 0, right: 0 },
      cellPadding: { top: 2.3, right: 2, bottom: 2.3, left: 2 },
    },
    styles: {
      font: 'helvetica',
      fontSize: 7.7,
      fontStyle: 'normal',
      textColor: INK_PRIMARY,
      cellPadding: { top: 2.1, right: 2, bottom: 2.1, left: 2 },
      valign: 'middle',
      lineColor: BORDER_LIGHT,
      lineWidth: { bottom: 0.2, top: 0, left: 0, right: 0 },
    },
    alternateRowStyles: {
      fillColor: SURFACE_TINT,
    },
    columnStyles: itemColStyles,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cursorY = (doc as any).lastAutoTable.finalY + 5.5;

  // Compact Summary Section: Left Info Card (Amount in Words / PAN / Remarks) | Right Totals Card
  const leftSummaryW = 104;
  const rightSummaryW = contentW - leftSummaryW - 6; // 72 mm
  const rightSummaryX = marginX + leftSummaryW + 6;

  // Build totals lines
  const totalLines: Array<{ label: string; value: string; isGrand?: boolean }> = [
    { label: 'Taxable Subtotal', value: formatIndianNumber(totals.subtotal, true) },
  ];
  if (totals.totalIgst > 0) {
    totalLines.push({
      label: `IGST (${totals.effIgstRate.toFixed(1)}%)`,
      value: formatIndianNumber(totals.totalIgst, true),
    });
  } else if (totals.totalCgst > 0 || totals.totalSgst > 0) {
    totalLines.push({
      label: `CGST (${totals.effCgstRate.toFixed(1)}%)`,
      value: formatIndianNumber(totals.totalCgst, true),
    });
    totalLines.push({
      label: `SGST (${totals.effSgstRate.toFixed(1)}%)`,
      value: formatIndianNumber(totals.totalSgst, true),
    });
  }
  if (Math.abs(totals.roundingAdjustment) > 0.001) {
    totalLines.push({
      label: 'Rounding Adjustment',
      value: `${totals.roundingAdjustment > 0 ? '+' : ''}${totals.roundingAdjustment.toFixed(2)}`,
    });
  }

  const lineRowH = 5.4;
  const grandBarH = 8.4;
  const totalsCardH = 3.2 + totalLines.length * lineRowH + grandBarH + 1.5;

  // Measure left info card height cleanly
  const hasRemarks = Boolean(po.remarks && po.remarks.trim());
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  const wordsWrapped = doc.splitTextToSize(totals.fullInWords, leftSummaryW - 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  const remarksWrapped = hasRemarks
    ? doc.splitTextToSize(po.remarks!.trim(), leftSummaryW - 7)
    : [];
  const infoCardH = Math.max(
    totalsCardH,
    13 + wordsWrapped.length * 3.4 + (hasRemarks ? 6.5 + remarksWrapped.length * 3.2 : 0)
  );

  // Guard against splitting the summary block awkwardly across a page break
  if (cursorY + infoCardH + 26 > 286) {
    doc.addPage();
    cursorY = drawPoHeaderBanner(
      doc,
      marginX,
      contentW,
      companyName,
      'PURCHASE ORDER (CONTD.)',
      'Order Summary & Authorisation',
      po.poNumber,
      logoDataUrl
    );
  }

  // Left Info Card
  drawRoundedCard(doc, marginX, cursorY, leftSummaryW, infoCardH, SURFACE_TINT, BORDER_LIGHT, 1.5, 0.2);
  let infoY = cursorY + 4.4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.0);
  doc.setTextColor(...INK_MUTED);
  doc.text('AMOUNT CHARGEABLE (IN WORDS)', marginX + 3.5, infoY);
  infoY += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  doc.setTextColor(...INK_PRIMARY);
  wordsWrapped.forEach((wl: string) => {
    doc.text(wl, marginX + 3.5, infoY);
    infoY += 3.4;
  });

  infoY += 1.4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...INK_MUTED);
  doc.text(`Company PAN: `, marginX + 3.5, infoY);
  doc.setFont('courier', 'normal');
  doc.setTextColor(...INK_PRIMARY);
  doc.text(companyPan, marginX + 21.5, infoY);

  if (hasRemarks) {
    infoY += 4.2;
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.18);
    doc.line(marginX + 3.5, infoY - 1.8, marginX + leftSummaryW - 3.5, infoY - 1.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(...INK_MUTED);
    doc.text('ORDER REMARKS', marginX + 3.5, infoY + 1.4);
    infoY += 4.6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...INK_BODY);
    remarksWrapped.forEach((wl: string) => {
      doc.text(wl, marginX + 3.5, infoY);
      infoY += 3.2;
    });
  }

  // Right Totals Card (compact, print-friendly light tint Grand Total footer row)
  drawRoundedCard(doc, rightSummaryX, cursorY, rightSummaryW, totalsCardH, WHITE, BORDER_SUBTLE, 1.5, 0.22);
  let tY = cursorY + 5.2;
  totalLines.forEach((row) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...INK_BODY);
    doc.text(row.label, rightSummaryX + 3.5, tY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...INK_PRIMARY);
    doc.text(row.value, rightSummaryX + rightSummaryW - 3.5, tY, { align: 'right' });
    tY += lineRowH;
  });

  // Toner-friendly Grand Total strip anchored cleanly inside the bottom of the Totals Card
  const barY = cursorY + totalsCardH - grandBarH;
  doc.setFillColor(...SURFACE_ALT);
  doc.roundedRect(rightSummaryX + 0.22, barY, rightSummaryW - 0.44, grandBarH - 0.22, 1.2, 1.2, 'F');
  doc.rect(rightSummaryX + 0.22, barY, rightSummaryW - 0.44, 2.5, 'F');
  doc.setDrawColor(...BORDER_SUBTLE);
  doc.setLineWidth(0.28);
  doc.line(rightSummaryX, barY, rightSummaryX + rightSummaryW, barY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...INK_PRIMARY);
  doc.text('TOTAL (INR)', rightSummaryX + 3.5, barY + 5.3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(...INK_PRIMARY);
  doc.text(`INR ${formatIndianNumber(totals.roundedTotal, true)}`, rightSummaryX + rightSummaryW - 3.5, barY + 5.5, {
    align: 'right',
  });

  cursorY += Math.max(infoCardH, totalsCardH) + 6.5;

  // Compact Declaration & Authorised Signatory Block (clean hairline separator, no heavy box)
  doc.setDrawColor(...BORDER_SUBTLE);
  doc.setLineWidth(0.25);
  doc.line(marginX, cursorY, marginX + contentW, cursorY);

  const footerTopY = cursorY + 4.8;
  // Left: Declaration
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...INK_MUTED);
  doc.text('DECLARATION', marginX, footerTopY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...INK_BODY);
  const declLines = doc.splitTextToSize(
    'We declare that this purchase order shows the actual price of the goods described and that all particulars are true and correct. E. & O.E.',
    leftSummaryW
  );
  let dY = footerTopY + 3.5;
  declLines.forEach((wl: string) => {
    doc.text(wl, marginX, dY);
    dY += 3.2;
  });

  // Right: Authorised Signatory
  const sigRightX = marginX + contentW;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...INK_BODY);
  doc.text(`for ${companyName}`, sigRightX, footerTopY, { align: 'right' });

  if (verification.isApproved && po.approvedBy) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(...INK_MUTED);
    doc.text(`Approved by ${po.approvedBy}`, sigRightX, footerTopY + 9.2, { align: 'right' });
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...INK_PRIMARY);
  doc.text('Authorised Signatory', sigRightX, footerTopY + 13.5, { align: 'right' });

  // Quiet bottom document line
  const noteY = Math.max(dY + 5, footerTopY + 18.5);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.18);
  doc.line(marginX, noteY, marginX + contentW, noteY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...INK_MUTED);
  doc.text('This is a computer generated document.', marginX, noteY + 3.8);
  doc.setFont('courier', 'normal');
  doc.text(`Qty: ${formatIndianNumber(totals.totalQty)} ${totals.totalUnitLabel}  |  ${verification.authCode}`, sigRightX, noteY + 3.8, {
    align: 'right',
  });

  // =========================================================================
  // PAGE 2 — MODERN DELIVERY SCHEDULE ADDENDUM
  // =========================================================================
  doc.addPage();
  let page2Y = drawPoHeaderBanner(
    doc,
    marginX,
    contentW,
    companyName,
    'DELIVERY SCHEDULE ADDENDUM',
    'Supplier Dispatch & Schedule Compliance',
    po.poNumber,
    logoDataUrl
  );

  // Soft rounded metadata strip — render only filled cells
  const p2MetaFields = getFilledPoAddendumMetaFields(po);
  if (p2MetaFields.length > 0) {
    const p2MetaH = 11.5;
    const p2ColW = contentW / p2MetaFields.length;
    drawRoundedCard(doc, marginX, page2Y, contentW, p2MetaH, SURFACE_TINT, BORDER_LIGHT, 1.4, 0.2);
    p2MetaFields.forEach((field, idx) => {
      drawLabeledField(
        doc,
        field.label,
        field.value,
        marginX + idx * p2ColW + 3.5,
        page2Y + 4.1,
        p2ColW - 5
      );
    });
    page2Y += p2MetaH + 5.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...INK_BODY);
  doc.text(
    'Supplier shall deliver the material strictly as per the following delivery schedule.',
    marginX,
    page2Y
  );
  page2Y += 3.2;

  const scheduleRows = resolvePoScheduleRows(po);

  autoTable(doc, {
    startY: page2Y,
    margin: { left: marginX, right: marginX },
    tableWidth: contentW,
    theme: 'plain',
    head: [['ITEM CODE', 'ITEM NAME', 'DELIVERY DATE', 'SCHEDULED QTY']],
    body: scheduleRows.map((s) => [
      s.itemCode,
      s.itemName,
      formatPoDisplayDate(s.deliveryDate),
      formatIndianNumber(s.scheduledQty),
    ]),
    headStyles: {
      fillColor: SURFACE_ALT,
      textColor: INK_PRIMARY,
      fontStyle: 'bold',
      fontSize: 6.9,
      halign: 'center',
      lineColor: BORDER_SUBTLE,
      lineWidth: { top: 0.3, bottom: 0.35, left: 0, right: 0 },
      cellPadding: { top: 2.8, right: 2.5, bottom: 2.8, left: 2.5 },
    },
    styles: {
      font: 'helvetica',
      fontSize: 7.9,
      fontStyle: 'normal',
      textColor: INK_PRIMARY,
      cellPadding: { top: 2.6, right: 2.5, bottom: 2.6, left: 2.5 },
      valign: 'middle',
      lineColor: BORDER_LIGHT,
      lineWidth: { bottom: 0.2, top: 0, left: 0, right: 0 },
    },
    alternateRowStyles: {
      fillColor: SURFACE_TINT,
    },
    columnStyles: {
      0: { cellWidth: 42, halign: 'left' },
      1: { cellWidth: 70, halign: 'left', textColor: INK_BODY },
      2: { cellWidth: 35, halign: 'center', textColor: INK_BODY },
      3: { cellWidth: 35, halign: 'right' },
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page2Y = (doc as any).lastAutoTable.finalY + 6.5;

  // Modern Rounded Delivery Compliance Card
  const complianceH = 24;
  drawRoundedCard(doc, marginX, page2Y, contentW, complianceH, SURFACE_TINT, BORDER_LIGHT, 1.5, 0.2);
  let cY = page2Y + 4.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...INK_MUTED);
  doc.text('DELIVERY COMPLIANCE', marginX + 4, cY);
  cY += 4.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...INK_BODY);
  [
    '1. Supplier shall adhere strictly to the above delivery schedule.',
    '2. Any delay or constraint must be communicated in advance.',
    '3. Partial deliveries shall be accepted only as per this addendum.',
    '4. This Delivery Schedule Addendum forms an integral part of the Purchase Order.',
  ].forEach((rule) => {
    doc.text(rule, marginX + 4, cY);
    cY += 3.8;
  });

  page2Y += complianceH + 8;

  // Modern Signature Footer Strip with centered QR code
  const sigBoxH = 29;
  drawRoundedCard(doc, marginX, page2Y, contentW, sigBoxH, WHITE, BORDER_SUBTLE, 1.5, 0.22);

  // Left signature line
  const leftSigCenter = marginX + 36;
  doc.setDrawColor(...BORDER_SUBTLE);
  doc.setLineWidth(0.25);
  doc.line(leftSigCenter - 22, page2Y + 20.5, leftSigCenter + 22, page2Y + 20.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  doc.setTextColor(...INK_PRIMARY);
  doc.text('Purchase Manager', leftSigCenter, page2Y + 24.5, { align: 'center' });

  // Centered crisp QR verification badge
  const p2QrSize = 21.5;
  const p2QrBlockH = p2QrSize + (verification.isApproved ? 3.2 : 5.4);
  drawVectorQrBox(
    doc,
    verification.payload,
    verification.authCode,
    verification.isApproved,
    marginX + (contentW - p2QrSize) / 2,
    page2Y + (sigBoxH - p2QrBlockH) / 2,
    p2QrSize
  );

  // Right signature line
  const rightSigCenter = marginX + contentW - 36;
  doc.setDrawColor(...BORDER_SUBTLE);
  doc.setLineWidth(0.25);
  doc.line(rightSigCenter - 22, page2Y + 20.5, rightSigCenter + 22, page2Y + 20.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  doc.setTextColor(...INK_PRIMARY);
  doc.text('Supplier Acceptance', rightSigCenter, page2Y + 24.5, { align: 'center' });

  page2Y += sigBoxH + 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(...INK_MUTED);
  doc.text(`Delivery Schedule Addendum attached to Purchase Order ${po.poNumber}`, 105, page2Y, {
    align: 'center',
  });

  return doc;
}

export async function downloadPurchaseOrderPdf(po: PurchaseOrder): Promise<void> {
  const logoDataUrl = await preloadMasterLogoDataUrl();
  const doc = buildPurchaseOrderPdf(po, logoDataUrl);
  const safeName = po.poNumber.replace(/[^A-Za-z0-9_-]+/g, '_');
  doc.save(`${safeName}.pdf`);
}
