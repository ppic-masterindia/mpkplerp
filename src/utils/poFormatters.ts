import { PoDeliveryScheduleLine, PurchaseOrder } from '../types/inventory';
import { amountToInrWords, detectStateFromGstin } from './gstUtils';

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatPoDisplayDate(isoDate?: string): string {
  if (!isoDate) return '';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const [, yyyy, mm, dd] = match;
  const monthIdx = Number(mm) - 1;
  const mon = MONTHS_SHORT[monthIdx] || mm;
  return `${dd}-${mon}-${yyyy.slice(-2)}`;
}

export function formatIndianNumber(val: number, forceDecimals = false): string {
  if (!Number.isFinite(val)) return '0';
  const hasFraction = Math.abs(val - Math.round(val)) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: forceDecimals || hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatStateLine(stateStr?: string, gstin?: string): string {
  const resolved = (stateStr || '').trim() || (gstin ? detectStateFromGstin(gstin) || '' : '');
  if (!resolved) return '';
  const parts = resolved.match(/^(\d{2})-(.+)$/);
  if (parts) {
    return `State Name : ${parts[2].trim()}, Code : ${parts[1]}`;
  }
  return `State Name : ${resolved}`;
}

export function resolvePoScheduleRows(po: PurchaseOrder): PoDeliveryScheduleLine[] {
  if (po.deliverySchedule && po.deliverySchedule.length > 0) {
    return po.deliverySchedule;
  }
  return po.items.map((item, idx) => ({
    id: `auto-sch-${idx}`,
    itemCode: item.sku,
    itemName: item.materialName,
    deliveryDate: item.dueDate || po.expectedDate,
    scheduledQty: item.orderedQty,
    unit: item.unit,
  }));
}

export interface PoMetaField {
  label: string;
  value: string;
  mono?: boolean;
}

function isFilledMetaValue(value?: string): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return Boolean(trimmed && trimmed !== '—' && trimmed !== '-');
}

export function getFilledPoMetaFields(po: PurchaseOrder): PoMetaField[] {
  const candidates: PoMetaField[] = [
    { label: 'Voucher No.', value: po.poNumber, mono: true },
    { label: 'Reference No. & Date', value: po.referenceNo || '', mono: true },
    { label: 'Order Date', value: formatPoDisplayDate(po.orderDate), mono: true },
    { label: 'Payment Terms', value: po.paymentTerms || '' },
    { label: 'Dispatched Through', value: po.dispatchedThrough || '' },
    { label: 'Destination', value: po.destination || '' },
    { label: 'Terms of Delivery', value: po.termsOfDelivery || '' },
  ];
  return candidates
    .filter((f) => isFilledMetaValue(f.value))
    .map((f) => ({ ...f, value: f.value.trim() }));
}

export function getFilledPoAddendumMetaFields(po: PurchaseOrder): PoMetaField[] {
  const candidates: PoMetaField[] = [
    { label: 'Purchase Order No.', value: po.poNumber, mono: true },
    { label: 'Supplier', value: po.supplier },
    { label: 'PO Date', value: formatPoDisplayDate(po.orderDate), mono: true },
  ];
  return candidates
    .filter((f) => isFilledMetaValue(f.value))
    .map((f) => ({ ...f, value: f.value.trim() }));
}

export function computePoDisplayTotals(po: PurchaseOrder) {
  const subtotal =
    typeof po.taxableTotal === 'number'
      ? po.taxableTotal
      : po.items.reduce((sum, item) => {
          const disc = item.discountPercent || 0;
          const lineAmt =
            typeof item.taxableAmount === 'number'
              ? item.taxableAmount
              : item.orderedQty * item.unitPrice * (1 - disc / 100);
          return sum + lineAmt;
        }, 0);

  const totalCgst =
    typeof po.totalCgst === 'number'
      ? po.totalCgst
      : po.items.reduce((s, i) => s + (i.cgstAmount || 0), 0);
  const totalSgst =
    typeof po.totalSgst === 'number'
      ? po.totalSgst
      : po.items.reduce((s, i) => s + (i.sgstAmount || 0), 0);
  const totalIgst =
    typeof po.totalIgst === 'number'
      ? po.totalIgst
      : po.items.reduce((s, i) => s + (i.igstAmount || 0), 0);
  const totalTax =
    typeof po.totalTaxAmount === 'number'
      ? po.totalTaxAmount
      : Number((totalCgst + totalSgst + totalIgst).toFixed(2));
  const grandTotal =
    typeof po.grandTotal === 'number'
      ? po.grandTotal
      : Number((subtotal + totalTax).toFixed(2));
  const roundedTotal =
    typeof po.roundedTotal === 'number' ? po.roundedTotal : Math.round(grandTotal);
  const roundingAdjustment =
    typeof po.roundingAdjustment === 'number'
      ? po.roundingAdjustment
      : Number((roundedTotal - grandTotal).toFixed(2));
  const totalQty = po.items.reduce((s, i) => s + i.orderedQty, 0);
  const uniqueUnits = Array.from(new Set(po.items.map((i) => i.unit)));
  const totalUnitLabel = uniqueUnits.length === 1 ? uniqueUnits[0] : 'Units';

  const effIgstRate = subtotal > 0 ? Number(((totalIgst / subtotal) * 100).toFixed(1)) : 0;
  const effCgstRate = subtotal > 0 ? Number(((totalCgst / subtotal) * 100).toFixed(1)) : 0;
  const effSgstRate = subtotal > 0 ? Number(((totalSgst / subtotal) * 100).toFixed(1)) : 0;

  const rawWords = (po.amountInWords || amountToInrWords(roundedTotal)).trim();
  const normalizedWords = rawWords.replace(/^INR\s+/i, '');
  const fullInWords = normalizedWords.startsWith('Indian Rupees')
    ? normalizedWords
    : `Indian Rupees ${normalizedWords}`;

  return {
    subtotal: Number(subtotal.toFixed(2)),
    totalCgst: Number(totalCgst.toFixed(2)),
    totalSgst: Number(totalSgst.toFixed(2)),
    totalIgst: Number(totalIgst.toFixed(2)),
    totalTax: Number(totalTax.toFixed(2)),
    grandTotal: Number(grandTotal.toFixed(2)),
    roundingAdjustment,
    roundedTotal,
    totalQty: Number(totalQty.toFixed(2)),
    totalUnitLabel,
    effIgstRate,
    effCgstRate,
    effSgstRate,
    fullInWords,
  };
}

export interface PoVerificationInfo {
  authCode: string;
  isApproved: boolean;
  payload: string;
}

function computeVerificationHex(input: string): string {
  // Dual independent 32-bit FNV-1a / avalanche mix for a stable 8-char hex verification tag
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h1 >>> 5) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  const combined = ((h1 >>> 0) ^ (h2 >>> 0)) >>> 0;
  return combined.toString(16).toUpperCase().padStart(8, '0');
}

export function buildPoVerificationInfo(po: PurchaseOrder): PoVerificationInfo {
  const totals = computePoDisplayTotals(po);
  const isApproved = po.approvalStatus !== 'PENDING_ADMIN';
  const itemsDigest = po.items
    .map((item) => `${item.sku}:${item.orderedQty}:${item.unitPrice}`)
    .join(';');

  const canonical = [
    'MPEE-PO-V1',
    po.poNumber,
    po.orderDate,
    po.supplier.trim(),
    (po.supplierGstin || '').trim().toUpperCase(),
    (po.companyGstin || '').trim().toUpperCase(),
    totals.roundedTotal.toFixed(2),
    itemsDigest,
    isApproved ? 'APPROVED' : 'PENDING',
    (po.approvedBy || '').trim(),
    (po.approvedAt || '').trim(),
  ].join('|');

  const authCode = `MK-${computeVerificationHex(canonical)}`;
  const dateLabel = formatPoDisplayDate(po.orderDate) || po.orderDate;
  const companyLine = (po.companyName || 'MPee Kitchenette Pvt. Ltd.').trim();
  const vendorGstin = (po.supplierGstin || '').trim().toUpperCase();

  const lines = isApproved
    ? [
        companyLine,
        'ORIGINAL PURCHASE ORDER',
        `PO: ${po.poNumber}`,
        `Date: ${dateLabel}`,
        `Vendor: ${po.supplier.trim()}`,
        ...(vendorGstin ? [`GSTIN: ${vendorGstin}`] : []),
        `Items: ${po.items.length} | Qty: ${formatIndianNumber(totals.totalQty)}`,
        `Total: INR ${formatIndianNumber(totals.roundedTotal, true)}`,
        'Status: APPROVED',
        ...(po.approvedBy ? [`Approved By: ${po.approvedBy}`] : []),
        `Auth: ${authCode}`,
      ]
    : [
        companyLine,
        'DRAFT PO - PENDING APPROVAL',
        `PO: ${po.poNumber}`,
        `Date: ${dateLabel}`,
        `Vendor: ${po.supplier.trim()}`,
        `Items: ${po.items.length} | Qty: ${formatIndianNumber(totals.totalQty)}`,
        `Total: INR ${formatIndianNumber(totals.roundedTotal, true)}`,
        'Status: NOT APPROVED',
        `Ref: ${authCode}`,
      ];

  return {
    authCode,
    isApproved,
    payload: lines.join('\n'),
  };
}

