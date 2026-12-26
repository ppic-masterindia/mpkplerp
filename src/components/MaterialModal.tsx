import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, AlertCircle, AlertTriangle, Plus, Layers } from 'lucide-react';
import { BomItem, MaterialCategory, RawMaterial, UnitType } from '../types/inventory';
import { getMaterialCategory } from '../utils/locations';
import {
  normalizeItemCode,
  normalizeItemDescription,
} from '../utils/materialMismatches';

interface MaterialModalProps {
  isOpen: boolean;
  editingMaterial: RawMaterial | null;
  existingSkus: string[];
  existingMaterials?: RawMaterial[];
  bomItems?: BomItem[];
  onSave: (
    payload: {
      sku: string;
      name: string;
      grade: string;
      materialCategory: MaterialCategory;
      currentStock: number;
      unit: UnitType;
      binLocation: string;
      qualityInspectionQty: number;
      blocLocQty: number;
      mpkpUnrestrictedQty: number;
      mpkpQualInsQty: number;
      mpkpBlocLocQty: number;
      mpkwUnrestrictedQty: number;
      mpkwBlocLocQty: number;
      mpkwReturnQty: number;
      mpkwReworkQty: number;
      unitPrice: number;
      minReorderLevel?: number;
      hsnCode?: string;
      gstRate?: number;
    },
    overrideReason?: string,
    keepOpen?: boolean,
    bomQtyEdits?: Record<string, number>
  ) => void;
  onClose: () => void;
}

const UNITS: UnitType[] = ['Kg', 'Pcs', 'Nos', 'Sets'];

const LOCATION_BALANCE_FIELDS = [
  { field: 'mpkpUnrestrictedQty', label: 'MPKP / UNRESTRICTED' },
  { field: 'mpkpQualInsQty', label: 'MPKP / QUAL_INS (FG Only)' },
  { field: 'mpkpBlocLocQty', label: 'MPKP / BLOC_LOC' },
  { field: 'mpkwUnrestrictedQty', label: 'MPKW / UNRESTRICTED' },
  { field: 'mpkwBlocLocQty', label: 'MPKW / BLOC_LOC' },
  { field: 'mpkwReturnQty', label: 'MPKW / RETURN' },
  { field: 'mpkwReworkQty', label: 'MPKW / REWORK' },
] as const;
type LocationBalanceField = (typeof LOCATION_BALANCE_FIELDS)[number]['field'];

export const MaterialModal: React.FC<MaterialModalProps> = ({
  isOpen,
  editingMaterial,
  existingSkus,
  existingMaterials = [],
  bomItems = [],
  onSave,
  onClose,
}) => {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('');
  const [materialCategory, setMaterialCategory] = useState<MaterialCategory>('RM');
  const [currentStock, setCurrentStock] = useState('0');
  const [unit, setUnit] = useState<UnitType>('Kg');
  const [binLocation, setBinLocation] = useState('');
  const [qualityInspectionQty, setQualityInspectionQty] = useState('0');
  const [blocLocQty, setBlocLocQty] = useState('0');
  const [locationBalances, setLocationBalances] = useState<Record<LocationBalanceField, string>>({
    mpkpUnrestrictedQty: '0',
    mpkpQualInsQty: '0',
    mpkpBlocLocQty: '0',
    mpkwUnrestrictedQty: '0',
    mpkwBlocLocQty: '0',
    mpkwReturnQty: '0',
    mpkwReworkQty: '0',
  });
  const [unitPrice, setUnitPrice] = useState('0');
  const [minReorderLevel, setMinReorderLevel] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRate, setGstRate] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [bomQtyInputs, setBomQtyInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const skuInputRef = useRef<HTMLInputElement | null>(null);

  const linkedBomLines = useMemo(() => {
    if (!editingMaterial) return [];
    const targetSku = editingMaterial.sku.toUpperCase();
    return bomItems.filter(
      (b) =>
        b.rmMaterialId === editingMaterial.id ||
        b.fgMaterialId === editingMaterial.id ||
        b.rmCode.toUpperCase() === targetSku ||
        b.fgCode.toUpperCase() === targetSku
    );
  }, [editingMaterial, bomItems]);

  const liveMismatchWarnings = useMemo(() => {
    const cleanSku = normalizeItemCode(sku);
    const cleanDescNorm = normalizeItemDescription(name);
    const warnings: string[] = [];

    if (cleanDescNorm) {
      const sameDescOtherCodes = existingMaterials.filter(
        (m) =>
          m.id !== editingMaterial?.id &&
          normalizeItemCode(m.sku) !== cleanSku &&
          normalizeItemDescription(m.name) === cleanDescNorm
      );
      if (sameDescOtherCodes.length > 0) {
        const codesList = sameDescOtherCodes.map((m) => m.sku).join(', ');
        warnings.push(
          `Same Description · Different Code: "${name.trim()}" is already used by ${codesList}. Change the description or use the existing code.`
        );
      }
    }

    if (cleanSku && cleanDescNorm) {
      const differingBomDescriptions = new Set<string>();
      bomItems.forEach((b) => {
        if (
          normalizeItemCode(b.fgCode) === cleanSku &&
          normalizeItemDescription(b.fgDescription) !== cleanDescNorm
        ) {
          differingBomDescriptions.add(`BOM FG ${b.fgCode}: "${b.fgDescription}"`);
        }
        if (
          normalizeItemCode(b.rmCode) === cleanSku &&
          normalizeItemDescription(b.rmDescription) !== cleanDescNorm
        ) {
          differingBomDescriptions.add(`BOM RM ${b.rmCode}: "${b.rmDescription}"`);
        }
      });
      if (differingBomDescriptions.size > 0) {
        warnings.push(
          `BOM Description Differs for ${cleanSku} (${Array.from(differingBomDescriptions).slice(0, 2).join('; ')}) — saving will auto-sync BOM.`
        );
      }
    }

    return warnings;
  }, [sku, name, editingMaterial, existingMaterials, bomItems]);

  useEffect(() => {
    if (!isOpen) return;
    if (editingMaterial) {
      setSku(editingMaterial.sku);
      setName(editingMaterial.name);
      setGrade(editingMaterial.grade);
      setMaterialCategory(getMaterialCategory(editingMaterial));
      setCurrentStock(String(editingMaterial.currentStock));
      setUnit(editingMaterial.unit);
      setBinLocation(editingMaterial.binLocation);
      setQualityInspectionQty(String(editingMaterial.qualityInspectionQty || 0));
      setBlocLocQty(String(editingMaterial.blocLocQty || 0));
      setLocationBalances({
        mpkpUnrestrictedQty: String(editingMaterial.mpkpUnrestrictedQty || 0),
        mpkpQualInsQty: String(editingMaterial.mpkpQualInsQty || 0),
        mpkpBlocLocQty: String(editingMaterial.mpkpBlocLocQty || 0),
        mpkwUnrestrictedQty: String(editingMaterial.mpkwUnrestrictedQty || 0),
        mpkwBlocLocQty: String(editingMaterial.mpkwBlocLocQty || 0),
        mpkwReturnQty: String(editingMaterial.mpkwReturnQty || 0),
        mpkwReworkQty: String(editingMaterial.mpkwReworkQty || 0),
      });
      setUnitPrice(String(editingMaterial.unitPrice));
      setMinReorderLevel(
        typeof editingMaterial.minReorderLevel === 'number' && editingMaterial.minReorderLevel > 0
          ? String(editingMaterial.minReorderLevel)
          : ''
      );
      setHsnCode(editingMaterial.hsnCode || '');
      setGstRate(
        typeof editingMaterial.gstRate === 'number' ? String(editingMaterial.gstRate) : ''
      );
      setOverrideReason('');
      const initialBomMap: Record<string, string> = {};
      linkedBomLines.forEach((b) => {
        initialBomMap[b.id] = String(b.qtyPerUnit);
      });
      setBomQtyInputs(initialBomMap);
    } else {
      setSku('');
      setName('');
      setGrade('');
      setMaterialCategory('RM');
      setCurrentStock('0');
      setUnit('Kg');
      setBinLocation('Store Main');
      setQualityInspectionQty('0');
      setBlocLocQty('0');
      setLocationBalances({
        mpkpUnrestrictedQty: '0',
        mpkpQualInsQty: '0',
        mpkpBlocLocQty: '0',
        mpkwUnrestrictedQty: '0',
        mpkwBlocLocQty: '0',
        mpkwReturnQty: '0',
        mpkwReworkQty: '0',
      });
      setUnitPrice('0');
      setMinReorderLevel('');
      setHsnCode('');
      setGstRate('');
      setOverrideReason('');
      setBomQtyInputs({});
    }
    setError(null);
  }, [editingMaterial, isOpen, linkedBomLines]);

  if (!isOpen) return null;

  const parsedStock = Number(currentStock);
  const stockBalanceChanges = editingMaterial
    ? [
        {
          label: 'MPKS / UNRESTRICTED',
          previous: editingMaterial.currentStock,
          next: parsedStock,
        },
        {
          label: 'MPKS / QUAL_INS',
          previous: editingMaterial.qualityInspectionQty || 0,
          next: Number(qualityInspectionQty),
        },
        {
          label: 'MPKS / BLOC_LOC',
          previous: editingMaterial.blocLocQty || 0,
          next: Number(blocLocQty),
        },
        ...LOCATION_BALANCE_FIELDS.map(({ field, label }) => ({
          label,
          previous: editingMaterial[field] || 0,
          next: Number(locationBalances[field]),
        })),
      ]
    : [];
  const changedBalanceLines = stockBalanceChanges.filter(
    ({ previous, next }) => Number.isFinite(next) && next >= 0 && next !== previous
  );
  const stockChanged = changedBalanceLines.length > 0;
  const mpksUnrestrictedChanged = changedBalanceLines.some(
    ({ label }) => label === 'MPKS / UNRESTRICTED'
  );

  const saveCurrentForm = (keepOpen: boolean) => {
    const cleanSku = sku.trim().toUpperCase();
    const cleanName = name.trim();
    const cleanBin = binLocation.trim() || 'Store Main';
    const qiVal = Number(qualityInspectionQty);
    const blocVal = Number(blocLocQty);
    const priceVal = Number(unitPrice);

    if (!cleanSku || !cleanName) {
      setError('Material Code and Description are required.');
      return;
    }

    const skuConflict = existingSkus.some(
      (s) => s.toUpperCase() === cleanSku && (!editingMaterial || editingMaterial.sku.toUpperCase() !== cleanSku)
    );
    if (skuConflict) {
      setError(`Material Code "${cleanSku}" already exists in the master catalog.`);
      return;
    }

    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      setError('Stock quantity must be zero or a positive number.');
      return;
    }
    if (!Number.isFinite(qiVal) || qiVal < 0) {
      setError('Quality Inspection quantity must be zero or a positive number.');
      return;
    }
    if (!Number.isFinite(blocVal) || blocVal < 0) {
      setError('Bloc Loc (rejected) quantity must be zero or a positive number.');
      return;
    }
    const invalidLocationBalance = LOCATION_BALANCE_FIELDS.find(({ field }) => {
      const value = Number(locationBalances[field]);
      return !Number.isFinite(value) || value < 0;
    });
    if (invalidLocationBalance) {
      setError(`${invalidLocationBalance.label} quantity must be zero or a positive number.`);
      return;
    }
    if (Number.isNaN(priceVal) || priceVal < 0) {
      setError('Unit price must be zero or a positive number.');
      return;
    }
    if (stockChanged && overrideReason.trim().length < 5) {
      setError('Admin stock quantity overrides require an audit reason (minimum 5 characters).');
      return;
    }

    const parsedGst = gstRate.trim() === '' ? undefined : Number(gstRate);
    if (parsedGst !== undefined && (Number.isNaN(parsedGst) || parsedGst < 0 || parsedGst > 100)) {
      setError('GST Rate must be between 0 and 100%.');
      return;
    }

    const parsedMsl = minReorderLevel.trim() === '' ? undefined : Number(minReorderLevel);
    if (parsedMsl !== undefined && (Number.isNaN(parsedMsl) || parsedMsl < 0)) {
      setError('MSL (Minimum Stock Level) must be zero or a positive number.');
      return;
    }
    const normalizedMsl =
      parsedMsl !== undefined && parsedMsl > 0 ? Number(parsedMsl.toFixed(2)) : undefined;

    const parsedBomEdits: Record<string, number> = {};
    for (const line of linkedBomLines) {
      const raw = bomQtyInputs[line.id];
      if (raw !== undefined) {
        const val = Number(raw);
        if (!Number.isFinite(val) || val <= 0) {
          setError(`BOM consumption qty for ${line.fgCode} / ${line.rmCode} must be greater than zero.`);
          return;
        }
        if (val !== line.qtyPerUnit) {
          parsedBomEdits[line.id] = Number(val.toFixed(4));
        }
      }
    }

    setError(null);
    onSave(
      {
        sku: cleanSku,
        name: cleanName,
        grade: grade.trim(),
        materialCategory,
        currentStock: parsedStock,
        unit,
        binLocation: cleanBin,
        qualityInspectionQty: qiVal,
        blocLocQty: blocVal,
        mpkpUnrestrictedQty: Number(locationBalances.mpkpUnrestrictedQty),
        mpkpQualInsQty: Number(locationBalances.mpkpQualInsQty),
        mpkpBlocLocQty: Number(locationBalances.mpkpBlocLocQty),
        mpkwUnrestrictedQty: Number(locationBalances.mpkwUnrestrictedQty),
        mpkwBlocLocQty: Number(locationBalances.mpkwBlocLocQty),
        mpkwReturnQty: Number(locationBalances.mpkwReturnQty),
        mpkwReworkQty: Number(locationBalances.mpkwReworkQty),
        unitPrice: priceVal,
        minReorderLevel: normalizedMsl,
        hsnCode: hsnCode.trim() || undefined,
        gstRate: parsedGst,
      },
      stockChanged ? overrideReason.trim() : undefined,
      keepOpen,
      Object.keys(parsedBomEdits).length > 0 ? parsedBomEdits : undefined
    );

    if (keepOpen && !editingMaterial) {
      setSku('');
      setName('');
      setGrade('');
      setCurrentStock('0');
      setQualityInspectionQty('0');
      setBlocLocQty('0');
      setUnitPrice('0');
      setMinReorderLevel('');
      setHsnCode('');
      setGstRate('');
      setTimeout(() => skuInputRef.current?.focus(), 0);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveCurrentForm(false);
  };

  const renderLocationBalanceInput = ({
    field,
    label,
  }: (typeof LOCATION_BALANCE_FIELDS)[number]) => (
    <div key={field}>
      <label className="block text-xs font-medium text-slate-700 mb-1">
        {label} Qty ({unit})
      </label>
      <input
        type="number"
        step="0.0001"
        min="0"
        value={locationBalances[field]}
        onChange={(e) =>
          setLocationBalances((prev) => ({ ...prev, [field]: e.target.value }))
        }
        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
        required
      />
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="material-modal-title"
    >
      <div className={`bg-white border border-slate-200 rounded-lg ${editingMaterial ? 'max-w-6xl' : 'max-w-2xl'} w-full max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] p-4 sm:p-5 shadow-xl flex flex-col overflow-hidden`}>
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="material-modal-title" className="text-lg font-semibold text-slate-900">
              {editingMaterial ? 'Edit Master Item & Admin Stock Override' : 'Add Raw Material to Master'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingMaterial
                ? `Updating ${editingMaterial.sku} · Direct stock changes automatically create an OVERRIDE audit entry.`
                : 'Register a new approved cookware raw material into store control.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className={`mt-3 flex-1 min-h-0 overflow-y-auto pr-1 ${
            editingMaterial
              ? 'grid grid-cols-1 lg:grid-cols-2 gap-x-4 gap-y-3 content-start'
              : 'space-y-3'
          }`}
        >
          {error && (
            <div className="lg:col-span-2 p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Material Code</label>
              <input
                ref={skuInputRef}
                type="text"
                value={sku}
                onChange={(e) => {
                  const val = e.target.value;
                  setSku(val);
                  if (!editingMaterial && val.trim().toUpperCase().startsWith('FG')) {
                    setMaterialCategory('FG');
                  }
                }}
                placeholder="RM-ALU-3003-40 or FG-PC-5L"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Material Type</label>
              <select
                value={materialCategory}
                onChange={(e) => setMaterialCategory(e.target.value as MaterialCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
              >
                <option value="RM">RM · Raw Material (MPKS / MPKP)</option>
                <option value="SFG">SFG · Semi-Finished Good (MPKP WIP)</option>
                <option value="FG">FG · Finished Good (MPKP / MPKW)</option>
                <option value="CONSUMABLES">CONSUMABLES (MPKS / MPKP)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Aluminium Circle Extra Thick (4.0mm)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                required
              />
            </div>
          </div>

          {liveMismatchWarnings.length > 0 && (
            <div className="lg:col-span-2 p-3 bg-amber-50 border border-amber-300 rounded-md flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                {liveMismatchWarnings.map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {editingMaterial ? 'MPKS / UNRESTRICTED Qty' : 'Opening Stock Qty · MPKS'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={currentStock}
                onChange={(e) => setCurrentStock(e.target.value)}
                className={`w-full px-3 py-2 text-sm font-mono tabular-nums border rounded-md focus:outline-none focus:border-[#0070F2] ${
                  mpksUnrestrictedChanged ? 'border-amber-500 bg-amber-50/40' : 'border-slate-300'
                }`}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit of Measure</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as UnitType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                MSL · Minimum Stock ({unit}, Optional)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={minReorderLevel}
                onChange={(e) => setMinReorderLevel(e.target.value)}
                placeholder="Optional (leave blank)"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
              />
              <div className="mt-1 text-[10px] text-slate-500">
                {materialCategory === 'FG'
                  ? 'FG MSL tracks MPKW · Warehouse stock'
                  : materialCategory === 'SFG'
                    ? 'SFG tracks Pressed & Polished WIP stock in MPKP'
                    : materialCategory === 'CONSUMABLES'
                      ? 'Consumables MSL tracks MPKS · Store stock'
                      : 'RM MSL tracks MPKS · Store stock'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                MPKS / QUAL_INS Qty ({unit})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={qualityInspectionQty}
                onChange={(e) => setQualityInspectionQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                MPKS / BLOC_LOC Qty ({unit})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={blocLocQty}
                onChange={(e) => setBlocLocQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unit Cost Valuation (₹ / {unit})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                required
              />
            </div>
          </div>

          {editingMaterial && (
            <section className="lg:col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-md space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-800">
                  MPKP &amp; MPKW Physical Quantity Adjustments
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Enter counted balances by sub-location. RESERVE stays controlled by its
                  production-order or customer allocation workflow.
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  MPKS / RESERVE: {editingMaterial.mpksReserveQty || 0} {unit}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="p-3 bg-white border border-slate-200 rounded-md space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700">MPKP · Production</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {LOCATION_BALANCE_FIELDS.filter(({ field }) => field.startsWith('mpkp')).map(
                      renderLocationBalanceInput
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    MPKP / RESERVE: {editingMaterial.mpkpReserveQty || 0} {unit}
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-md space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700">MPKW · Warehouse</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {LOCATION_BALANCE_FIELDS.filter(({ field }) => field.startsWith('mpkw')).map(
                      renderLocationBalanceInput
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    MPKW / RESERVE: {editingMaterial.mpkwReserveQty || 0} {unit}
                  </p>
                </div>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HSN / SAC Code (Optional)
              </label>
              <input
                type="text"
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
                placeholder="e.g., 73211110"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SKU GST Rate % (Optional)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={gstRate}
                onChange={(e) => setGstRate(e.target.value)}
                placeholder="e.g., 5, 12, 18"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
              />
            </div>
          </div>

          {editingMaterial && linkedBomLines.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Layers className="w-3.5 h-3.5 text-indigo-700" />
                  <span>Linked BOM Consumption ({linkedBomLines.length}) — Auto-syncs to Bill of Material</span>
                </span>
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 border border-slate-200 rounded bg-white">
                {linkedBomLines.map((line) => {
                  const isFgTarget = line.fgMaterialId === editingMaterial.id || line.fgCode.toUpperCase() === editingMaterial.sku.toUpperCase();
                  return (
                    <div
                      key={line.id}
                      className="px-2.5 py-1.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-mono font-semibold text-slate-900">
                          {isFgTarget ? line.rmCode : line.fgCode}
                        </span>{' '}
                        <span className="text-slate-600">
                          {isFgTarget ? line.rmDescription : line.fgDescription}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          step="0.0001"
                          min="0.0001"
                          value={bomQtyInputs[line.id] ?? String(line.qtyPerUnit)}
                          onChange={(e) =>
                            setBomQtyInputs((prev) => ({
                              ...prev,
                              [line.id]: e.target.value,
                            }))
                          }
                          aria-label={`BOM qty for ${line.fgCode} ${line.rmCode}`}
                          className="w-24 px-2 py-1 text-xs font-mono text-right tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#0070F2]"
                        />
                        <span className="font-mono text-[11px] text-slate-500 w-9">
                          {isFgTarget ? line.uom : unit}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {stockChanged && editingMaterial && (
            <div className="lg:col-span-2 p-3.5 bg-amber-50 border border-amber-200 rounded-md space-y-2">
              <div className="text-xs font-semibold text-amber-900">
                Physical Count Adjustment
              </div>
              <ul className="text-xs text-amber-900 list-disc pl-5">
                {changedBalanceLines.map(({ label, previous, next }) => (
                  <li key={label}>
                    {label}: {previous} → {next} {unit}
                  </li>
                ))}
              </ul>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Required audit reason (e.g., Physical cycle count reconciliation)"
                className="w-full px-3 py-2 text-sm bg-white border border-amber-300 rounded-md focus:outline-none focus:border-amber-600"
                required
              />
            </div>
          )}

          <div className="lg:col-span-2 sticky bottom-0 pt-3 pb-1 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            {!editingMaterial && (
              <button
                type="button"
                onClick={() => saveCurrentForm(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Save &amp; Add Another</span>
              </button>
            )}
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-[#0070F2] rounded-md hover:bg-[#0057D2] transition-colors whitespace-nowrap"
            >
              {editingMaterial ? 'Save Master Changes' : 'Create Material'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
