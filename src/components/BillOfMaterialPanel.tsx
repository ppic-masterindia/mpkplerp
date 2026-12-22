import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BomItem, MaterialCategory, RawMaterial, Role, UnitType } from '../types/inventory';
import { hasRoleOrAdmin, resolveRoles } from '../utils/accessControl';
import { isFinishedGood } from '../utils/locations';
import {
  ImportMismatchSummary,
  detectExcelImportMismatches,
} from '../utils/materialMismatches';
import { exportBomExcel } from '../utils/storage';
import { sortRows, useTableSort } from '../utils/tableSort';
import { MaterialMismatchBanner } from './MaterialMismatchBanner';
import { MaterialSearchSelect } from './MaterialSearchSelect';
import { PaginationBar } from './PaginationBar';
import { SortableTh } from './SortableTh';

export interface SaveBomItemPayload {
  id?: string;
  fgMaterialId?: string;
  fgCode: string;
  fgDescription: string;
  rmMaterialId?: string;
  rmCode: string;
  rmDescription: string;
  qtyPerUnit: number;
  uom: UnitType;
}

export interface ImportedBomRowInput {
  fgCode: string;
  fgDescription: string;
  rmCode: string;
  rmDescription: string;
  qtyPerUnit: number;
  uom: UnitType;
}

export interface UpdateBomDescriptionPayload {
  targetType: 'FG' | 'RM';
  code: string;
  materialId?: string;
  newDescription: string;
}

interface BillOfMaterialPanelProps {
  role: Role;
  roles?: Role[];
  materials: RawMaterial[];
  bomItems: BomItem[];
  onSaveBomItem: (payload: SaveBomItemPayload) => { ok: boolean; error?: string };
  onUpdateBomDescription?: (payload: UpdateBomDescriptionPayload) => {
    ok: boolean;
    error?: string;
  };
  onDeleteBomItem: (bomId: string) => void;
  onBulkImportBom: (
    rows: ImportedBomRowInput[],
    fileName: string,
    options?: { mode?: 'upsert' | 'new_fg_only' }
  ) => { ok: boolean; error?: string; added?: number; updated?: number; materialsSynced?: number };
  onEditMaterial?: (material: RawMaterial) => void;
  onSyncMasterDescToBom?: (code: string) => void;
}

const VALID_UNITS: UnitType[] = ['Kg', 'Pcs', 'Nos', 'Sets'];

function normalizeHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeUnitValue(raw: unknown): UnitType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'kg' || s === 'kgs' || s === 'kilogram') return 'Kg';
  if (s === 'nos' || s === 'no' || s === 'number') return 'Nos';
  if (s === 'set' || s === 'sets') return 'Sets';
  return 'Pcs';
}

export const BillOfMaterialPanel: React.FC<BillOfMaterialPanelProps> = ({
  role,
  roles,
  materials,
  bomItems,
  onSaveBomItem,
  onUpdateBomDescription,
  onDeleteBomItem,
  onBulkImportBom,
  onEditMaterial,
  onSyncMasterDescToBom,
}) => {
  const userRoles = resolveRoles(role, roles);
  const isAdmin = userRoles.includes('admin');
  const canEdit = hasRoleOrAdmin(userRoles, 'planning', 'director');

  const fgMaterials = useMemo(
    () => materials.filter((m) => isFinishedGood(m)),
    [materials]
  );
  const rmMaterials = useMemo(
    () => materials.filter((m) => !isFinishedGood(m)),
    [materials]
  );

  const materialById = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );

  const [selectedFgFilter, setSelectedFgFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const { sort: bomSort, onSort: handleBomSort } = useTableSort<
    'fgCode' | 'fgDescription' | 'rmCode' | 'rmDescription' | 'qtyPerUnit' | 'uom'
  >(null);

  // Add / Edit Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fgMaterialId, setFgMaterialId] = useState('');
  const [customFgMode, setCustomFgMode] = useState(false);
  const [customFgCode, setCustomFgCode] = useState('');
  const [customFgDesc, setCustomFgDesc] = useState('');

  const [rmMaterialId, setRmMaterialId] = useState('');
  const [customRmMode, setCustomRmMode] = useState(false);
  const [customRmCode, setCustomRmCode] = useState('');
  const [customRmDesc, setCustomRmDesc] = useState('');

  const [qtyPerUnit, setQtyPerUnit] = useState('');
  const [uom, setUom] = useState<UnitType>('Kg');
  const [formError, setFormError] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [importMismatchWarning, setImportMismatchWarning] =
    useState<ImportMismatchSummary | null>(null);

  // Inline description editing state inside Master BOM Table (Admin only)
  const [inlineDescEdit, setInlineDescEdit] = useState<{
    bomId: string;
    field: 'FG' | 'RM';
    code: string;
    materialId?: string;
    value: string;
  } | null>(null);
  const [inlineDescError, setInlineDescError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Dedicated "Upload New FG Complete BOM (Add Only)" Modal State
  interface NewFgDraftLine {
    key: string;
    rmCode: string;
    rmDescription: string;
    qtyPerUnit: string;
    uom: UnitType;
  }
  const [isNewFgModalOpen, setIsNewFgModalOpen] = useState(false);
  const [newFgInputMode, setNewFgInputMode] = useState<'new' | 'master'>('new');
  const [newFgMasterId, setNewFgMasterId] = useState('');
  const [newFgCode, setNewFgCode] = useState('');
  const [newFgDescription, setNewFgDescription] = useState('');
  const [newFgFileName, setNewFgFileName] = useState('');
  const [newFgDraftLines, setNewFgDraftLines] = useState<NewFgDraftLine[]>([]);
  const [newFgModalError, setNewFgModalError] = useState<string | null>(null);
  const [newFgModalNote, setNewFgModalNote] = useState<string | null>(null);
  const newFgFileInputRef = useRef<HTMLInputElement | null>(null);

  const existingBomFgMap = useMemo(() => {
    const map = new Map<string, number>();
    bomItems.forEach((b) => {
      const code = b.fgCode.trim().toUpperCase();
      map.set(code, (map.get(code) || 0) + 1);
    });
    return map;
  }, [bomItems]);

  const fgMaterialsWithoutBom = useMemo(
    () => fgMaterials.filter((m) => !existingBomFgMap.has(m.sku.trim().toUpperCase())),
    [fgMaterials, existingBomFgMap]
  );

  const rmCodeLookup = useMemo(() => {
    const map = new Map<string, RawMaterial>();
    rmMaterials.forEach((m) => map.set(m.sku.trim().toUpperCase(), m));
    return map;
  }, [rmMaterials]);

  const resolvedNewFgCode = useMemo(() => {
    if (newFgInputMode === 'master' && newFgMasterId) {
      const mat = materialById.get(newFgMasterId);
      return mat ? mat.sku.trim().toUpperCase() : '';
    }
    return newFgCode.trim().toUpperCase();
  }, [newFgInputMode, newFgMasterId, materialById, newFgCode]);

  const resolvedNewFgDesc = useMemo(() => {
    if (newFgInputMode === 'master' && newFgMasterId) {
      const mat = materialById.get(newFgMasterId);
      return mat ? mat.name.trim() : '';
    }
    return newFgDescription.trim();
  }, [newFgInputMode, newFgMasterId, materialById, newFgDescription]);

  const existingLinesForNewFg = resolvedNewFgCode
    ? existingBomFgMap.get(resolvedNewFgCode) || 0
    : 0;

  const fgSummaryList = useMemo(() => {
    const map = new Map<
      string,
      { fgCode: string; fgDescription: string; lineCount: number }
    >();
    bomItems.forEach((b) => {
      const existing = map.get(b.fgCode);
      if (existing) {
        existing.lineCount += 1;
      } else {
        map.set(b.fgCode, {
          fgCode: b.fgCode,
          fgDescription: b.fgDescription,
          lineCount: 1,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.fgCode.localeCompare(b.fgCode));
  }, [bomItems]);

  const kpis = useMemo(() => {
    const uniqueFgs = new Set(bomItems.map((b) => b.fgCode));
    const uniqueRms = new Set(bomItems.map((b) => b.rmCode));
    return {
      fgRecipes: uniqueFgs.size,
      totalLines: bomItems.length,
      uniqueRms: uniqueRms.size,
    };
  }, [bomItems]);

  const filteredBomItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return bomItems.filter((item) => {
      if (selectedFgFilter !== 'ALL' && item.fgCode !== selectedFgFilter) return false;
      if (!q) return true;
      return (
        item.fgCode.toLowerCase().includes(q) ||
        item.fgDescription.toLowerCase().includes(q) ||
        item.rmCode.toLowerCase().includes(q) ||
        item.rmDescription.toLowerCase().includes(q) ||
        item.uom.toLowerCase().includes(q)
      );
    });
  }, [bomItems, selectedFgFilter, deferredSearch]);

  const sortedBomItems = useMemo(() => {
    return sortRows(filteredBomItems, bomSort, {
      fgCode: (item) => item.fgCode,
      fgDescription: (item) => item.fgDescription,
      rmCode: (item) => item.rmCode,
      rmDescription: (item) => item.rmDescription,
      qtyPerUnit: (item) => item.qtyPerUnit,
      uom: (item) => item.uom,
    });
  }, [filteredBomItems, bomSort]);

  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedBomItems.slice(start, start + pageSize);
  }, [sortedBomItems, currentPage, pageSize]);

  const resetForm = (keepFg = false) => {
    setEditingId(null);
    if (!keepFg) {
      setFgMaterialId('');
      setCustomFgMode(false);
      setCustomFgCode('');
      setCustomFgDesc('');
    }
    setRmMaterialId('');
    setCustomRmMode(false);
    setCustomRmCode('');
    setCustomRmDesc('');
    setQtyPerUnit('');
    setUom('Kg');
    setFormError(null);
  };

  const handleSelectFgFromMaster = (id: string) => {
    setFgMaterialId(id);
    const mat = materialById.get(id);
    if (mat) {
      setCustomFgDesc(mat.name);
    }
  };

  const handleSelectRmFromMaster = (id: string) => {
    setRmMaterialId(id);
    const mat = materialById.get(id);
    if (mat) {
      setUom(mat.unit);
      setCustomRmDesc(mat.name);
    }
  };

  const handleStartEdit = (item: BomItem) => {
    setEditingId(item.id);
    const fgMat =
      materialById.get(item.fgMaterialId) ||
      materials.find((m) => m.sku.toUpperCase() === item.fgCode.toUpperCase());
    if (fgMat) {
      setCustomFgMode(false);
      setFgMaterialId(fgMat.id);
      setCustomFgCode(fgMat.sku);
      setCustomFgDesc(item.fgDescription || fgMat.name);
    } else {
      setCustomFgMode(true);
      setFgMaterialId('');
      setCustomFgCode(item.fgCode);
      setCustomFgDesc(item.fgDescription);
    }

    const rmMat =
      materialById.get(item.rmMaterialId) ||
      materials.find((m) => m.sku.toUpperCase() === item.rmCode.toUpperCase());
    if (rmMat) {
      setCustomRmMode(false);
      setRmMaterialId(rmMat.id);
      setCustomRmCode(rmMat.sku);
      setCustomRmDesc(item.rmDescription || rmMat.name);
    } else {
      setCustomRmMode(true);
      setRmMaterialId('');
      setCustomRmCode(item.rmCode);
      setCustomRmDesc(item.rmDescription);
    }

    setQtyPerUnit(String(item.qtyPerUnit));
    setUom(item.uom);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let resolvedFgId: string | undefined;
    let resolvedFgCode = '';
    let resolvedFgDesc = '';

    if (customFgMode) {
      resolvedFgCode = customFgCode.trim().toUpperCase();
      resolvedFgDesc = customFgDesc.trim();
      if (!resolvedFgCode || !resolvedFgDesc) {
        setFormError('Enter both FG_Code and FG_Description.');
        return;
      }
    } else {
      const fgMat = materialById.get(fgMaterialId);
      if (!fgMat) {
        setFormError('Select a Finished Good (FG_Code / FG_Description).');
        return;
      }
      resolvedFgId = fgMat.id;
      resolvedFgCode = fgMat.sku;
      resolvedFgDesc =
        isAdmin && customFgDesc.trim() ? customFgDesc.trim() : fgMat.name;
    }

    let resolvedRmId: string | undefined;
    let resolvedRmCode = '';
    let resolvedRmDesc = '';

    if (customRmMode) {
      resolvedRmCode = customRmCode.trim().toUpperCase();
      resolvedRmDesc = customRmDesc.trim();
      if (!resolvedRmCode || !resolvedRmDesc) {
        setFormError('Enter both RM_Code and RM_Description.');
        return;
      }
    } else {
      const rmMat = materialById.get(rmMaterialId);
      if (!rmMat) {
        setFormError('Select a Raw Material (RM_Code / RM_Description).');
        return;
      }
      resolvedRmId = rmMat.id;
      resolvedRmCode = rmMat.sku;
      resolvedRmDesc =
        isAdmin && customRmDesc.trim() ? customRmDesc.trim() : rmMat.name;
    }

    const parsedQty = Number(qtyPerUnit);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setFormError('Consumption Qty per unit must be greater than zero.');
      return;
    }

    const res = onSaveBomItem({
      id: editingId || undefined,
      fgMaterialId: resolvedFgId,
      fgCode: resolvedFgCode,
      fgDescription: resolvedFgDesc,
      rmMaterialId: resolvedRmId,
      rmCode: resolvedRmCode,
      rmDescription: resolvedRmDesc,
      qtyPerUnit: Number(parsedQty.toFixed(4)),
      uom,
    });

    if (!res.ok) {
      setFormError(res.error || 'Unable to save BOM item.');
      return;
    }

    resetForm(!editingId);
  };

  const handleSaveInlineDescription = () => {
    if (!inlineDescEdit || !onUpdateBomDescription) return;
    const clean = inlineDescEdit.value.trim();
    if (!clean) {
      setInlineDescError('Description cannot be empty.');
      return;
    }
    const res = onUpdateBomDescription({
      targetType: inlineDescEdit.field,
      code: inlineDescEdit.code,
      materialId: inlineDescEdit.materialId,
      newDescription: clean,
    });
    if (!res.ok) {
      setInlineDescError(res.error || 'Failed to update description.');
      return;
    }
    setInlineDescEdit(null);
    setInlineDescError(null);
  };

  const handleEditBomCodeFromBanner = (target: {
    code: string;
    description: string;
    category: MaterialCategory;
    materialId?: string;
  }) => {
    const cleanCode = target.code.trim().toUpperCase();
    const matchingRow = bomItems.find((b) =>
      target.category === 'FG'
        ? b.fgCode.toUpperCase() === cleanCode
        : b.rmCode.toUpperCase() === cleanCode
    );
    if (matchingRow) {
      setSelectedFgFilter('ALL');
      setSearchQuery(cleanCode);
      setInlineDescError(null);
      setInlineDescEdit({
        bomId: matchingRow.id,
        field: target.category === 'FG' ? 'FG' : 'RM',
        code: cleanCode,
        materialId:
          target.category === 'FG' ? matchingRow.fgMaterialId : matchingRow.rmMaterialId,
        value: target.description,
      });
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);
    setImportMismatchWarning(null);

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      if (!firstSheet) {
        setImportFeedback({ kind: 'error', text: 'Workbook has no sheets.' });
        return;
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: '',
      });
      if (rawRows.length === 0) {
        setImportFeedback({ kind: 'error', text: 'Uploaded Excel sheet is empty.' });
        return;
      }

      const parsedRows: ImportedBomRowInput[] = [];
      for (let i = 0; i < rawRows.length; i += 1) {
        const raw = rawRows[i];
        const norm: Record<string, unknown> = {};
        Object.keys(raw).forEach((k) => {
          norm[normalizeHeaderKey(k)] = raw[k];
        });

        const fgCode = String(norm.fgcode ?? norm.fg ?? '').trim().toUpperCase();
        const fgDescription = String(
          norm.fgdescription ?? norm.fgdesc ?? norm.fgname ?? ''
        ).trim();
        const rmCode = String(norm.rmcode ?? norm.rm ?? '').trim().toUpperCase();
        const rmDescription = String(
          norm.rmdescription ?? norm.rmdesc ?? norm.rmname ?? ''
        ).trim();
        const qtyRaw = Number(norm.qty ?? norm.quantity ?? norm.consumption ?? 0);
        const uomVal = normalizeUnitValue(norm.uom ?? norm.unit ?? 'Pcs');

        if (!fgCode || !rmCode || !Number.isFinite(qtyRaw) || qtyRaw <= 0) {
          continue;
        }

        parsedRows.push({
          fgCode,
          fgDescription: fgDescription || fgCode,
          rmCode,
          rmDescription: rmDescription || rmCode,
          qtyPerUnit: Number(qtyRaw.toFixed(4)),
          uom: uomVal,
        });
      }

      if (parsedRows.length === 0) {
        setImportFeedback({
          kind: 'error',
          text: 'No valid BOM rows found. Expected columns: FG_Code, FG_Description, RM_Code, RM_Description, Qty, UOM.',
        });
        return;
      }

      const mismatchCheck = detectExcelImportMismatches(
        parsedRows.flatMap((r) => [
          { code: r.fgCode, description: r.fgDescription },
          { code: r.rmCode, description: r.rmDescription },
        ]),
        materials
      );
      if (
        mismatchCheck.sameCodeDiffDesc.length > 0 ||
        mismatchCheck.sameDescDiffCode.length > 0
      ) {
        setImportMismatchWarning(mismatchCheck);
      }

      const res = onBulkImportBom(parsedRows, file.name);
      if (!res.ok) {
        setImportFeedback({ kind: 'error', text: res.error || 'Failed to import BOM Excel.' });
      } else {
        setImportFeedback({
          kind: 'success',
          text: `Imported ${parsedRows.length} BOM row(s) (${res.added || 0} added, ${res.updated || 0} updated${
            res.materialsSynced ? `, ${res.materialsSynced} material(s) synced to Materials List` : ''
          }).`,
        });
      }
    } catch {
      setImportFeedback({
        kind: 'error',
        text: 'Unable to parse Excel file. Upload a valid .xlsx or .xls BOM file.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const openNewFgBomModal = () => {
    setNewFgInputMode('new');
    setNewFgMasterId('');
    setNewFgCode('');
    setNewFgDescription('');
    setNewFgFileName('');
    setNewFgDraftLines([]);
    setNewFgModalError(null);
    setNewFgModalNote(null);
    setIsNewFgModalOpen(true);
  };

  const handleDownloadNewFgTemplate = () => {
    void (async () => {
      const XLSX = await import('xlsx');
      const sampleFgCode = resolvedNewFgCode || 'FG-NEW-001';
      const sampleFgDesc = resolvedNewFgDesc || 'New Finished Good Description';
    const rows = [
      {
        FG_Code: sampleFgCode,
        FG_Description: sampleFgDesc,
        RM_Code: 'RM-SAMPLE-01',
        RM_Description: 'Sample Raw Material 1',
        Qty: 0.5,
        UOM: 'Kg',
      },
      {
        FG_Code: sampleFgCode,
        FG_Description: sampleFgDesc,
        RM_Code: 'RM-SAMPLE-02',
        RM_Description: 'Sample Packaging / Handle',
        Qty: 1,
        UOM: 'Pcs',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 32 },
      { wch: 16 },
      { wch: 32 },
      { wch: 10 },
      { wch: 10 },
    ];
    const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'New_FG_BOM');
      XLSX.writeFile(wb, `new-fg-bom-template-${sampleFgCode.toLowerCase()}.xlsx`);
    })();
  };

  const handleNewFgExcelSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNewFgModalError(null);
    setNewFgModalNote(null);

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      if (!firstSheet) {
        setNewFgModalError('Uploaded Excel workbook has no sheets.');
        return;
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: '',
      });
      if (rawRows.length === 0) {
        setNewFgModalError('Uploaded Excel sheet is empty.');
        return;
      }

      const detectedFgMap = new Map<string, string>();
      const parsedDrafts: NewFgDraftLine[] = [];
      let duplicateRmSkipped = 0;
      const seenRms = new Set<string>();

      for (let i = 0; i < rawRows.length; i += 1) {
        const raw = rawRows[i];
        const norm: Record<string, unknown> = {};
        Object.keys(raw).forEach((k) => {
          norm[normalizeHeaderKey(k)] = raw[k];
        });

        const rowFgCode = String(norm.fgcode ?? norm.fg ?? '').trim().toUpperCase();
        const rowFgDesc = String(
          norm.fgdescription ?? norm.fgdesc ?? norm.fgname ?? ''
        ).trim();
        if (rowFgCode && !detectedFgMap.has(rowFgCode)) {
          detectedFgMap.set(rowFgCode, rowFgDesc);
        }

        const rmCode = String(
          norm.rmcode ?? norm.rm ?? norm.materialcode ?? norm.itemcode ?? norm.sku ?? ''
        )
          .trim()
          .toUpperCase();
        const rmDescRaw = String(
          norm.rmdescription ??
            norm.rmdesc ??
            norm.rmname ??
            norm.materialdescription ??
            norm.itemdescription ??
            norm.description ??
            ''
        ).trim();
        const qtyRaw = Number(
          norm.qty ?? norm.quantity ?? norm.consumption ?? norm.qtyperunit ?? 0
        );
        const uomVal = normalizeUnitValue(norm.uom ?? norm.unit ?? 'Pcs');

        if (!rmCode || !Number.isFinite(qtyRaw) || qtyRaw <= 0) {
          continue;
        }

        if (seenRms.has(rmCode)) {
          duplicateRmSkipped += 1;
          continue;
        }
        seenRms.add(rmCode);

        const catalogRm = rmCodeLookup.get(rmCode);
        parsedDrafts.push({
          key: `nfg-${i}-${rmCode}-${Date.now()}`,
          rmCode,
          rmDescription: rmDescRaw || catalogRm?.name || rmCode,
          qtyPerUnit: String(Number(qtyRaw.toFixed(4))),
          uom: catalogRm && !norm.uom && !norm.unit ? catalogRm.unit : uomVal,
        });
      }

      if (parsedDrafts.length === 0) {
        setNewFgModalError(
          'No valid RM component rows found. Include columns: RM_Code, RM_Description, Qty, UOM (and optionally FG_Code, FG_Description).'
        );
        return;
      }

      const detectedFgCodes = Array.from(detectedFgMap.keys());
      if (detectedFgCodes.length > 1) {
        setNewFgModalError(
          `Found ${detectedFgCodes.length} different FG codes in this file (${detectedFgCodes
            .slice(0, 4)
            .join(', ')}${detectedFgCodes.length > 4 ? '...' : ''}). This tool uploads ONE complete new FG BOM at a time to protect existing BOMs.`
        );
        return;
      }

      if (detectedFgCodes.length === 1) {
        const sheetFgCode = detectedFgCodes[0];
        const sheetFgDesc = detectedFgMap.get(sheetFgCode) || '';
        if (resolvedNewFgCode && resolvedNewFgCode !== sheetFgCode) {
          setNewFgModalNote(
            `File contains FG_Code "${sheetFgCode}" — updated FG Code below to match the uploaded Excel.`
          );
        }
        const matchedMasterFg = fgMaterialsWithoutBom.find(
          (m) => m.sku.trim().toUpperCase() === sheetFgCode
        );
        if (matchedMasterFg) {
          setNewFgInputMode('master');
          setNewFgMasterId(matchedMasterFg.id);
          setNewFgCode(matchedMasterFg.sku);
          setNewFgDescription(matchedMasterFg.name);
        } else {
          setNewFgInputMode('new');
          setNewFgMasterId('');
          setNewFgCode(sheetFgCode);
          setNewFgDescription(sheetFgDesc || sheetFgCode);
        }
      }

      setNewFgFileName(file.name);
      setNewFgDraftLines(parsedDrafts);

      if (duplicateRmSkipped > 0) {
        setNewFgModalNote(
          `Loaded ${parsedDrafts.length} unique RM line(s) from ${file.name} (${duplicateRmSkipped} duplicate RM row(s) skipped).`
        );
      } else if (detectedFgCodes.length === 0 && !resolvedNewFgCode) {
        setNewFgModalNote(
          `Loaded ${parsedDrafts.length} RM line(s) from ${file.name}. Enter the New FG_Code and FG_Description above to complete.`
        );
      }
    } catch {
      setNewFgModalError('Unable to read Excel file. Upload a valid .xlsx or .xls workbook.');
    } finally {
      if (newFgFileInputRef.current) newFgFileInputRef.current.value = '';
    }
  };

  const handleConfirmAddNewFgBom = () => {
    setNewFgModalError(null);
    if (!resolvedNewFgCode || !resolvedNewFgDesc) {
      setNewFgModalError('Enter both FG_Code and FG_Description for the new Finished Good.');
      return;
    }
    if (existingBomFgMap.has(resolvedNewFgCode)) {
      setNewFgModalError(
        `FG_Code "${resolvedNewFgCode}" already has an existing BOM (${existingBomFgMap.get(
          resolvedNewFgCode
        )} lines). Old BOMs are protected and cannot be overwritten here.`
      );
      return;
    }
    if (newFgDraftLines.length === 0) {
      setNewFgModalError('Upload an Excel file or add at least one RM component row.');
      return;
    }

    const seenRms = new Set<string>();
    const payloadRows: ImportedBomRowInput[] = [];
    for (let i = 0; i < newFgDraftLines.length; i += 1) {
      const line = newFgDraftLines[i];
      const cleanRmCode = line.rmCode.trim().toUpperCase();
      const cleanRmDesc = line.rmDescription.trim();
      const parsedQty = Number(line.qtyPerUnit);
      if (!cleanRmCode) {
        setNewFgModalError(`Row #${i + 1}: RM_Code is required.`);
        return;
      }
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        setNewFgModalError(`Row #${i + 1} (${cleanRmCode}): Qty must be greater than zero.`);
        return;
      }
      if (seenRms.has(cleanRmCode)) {
        setNewFgModalError(
          `Duplicate RM_Code "${cleanRmCode}" found in preview. Remove or merge the duplicate row.`
        );
        return;
      }
      seenRms.add(cleanRmCode);

      payloadRows.push({
        fgCode: resolvedNewFgCode,
        fgDescription: resolvedNewFgDesc,
        rmCode: cleanRmCode,
        rmDescription: cleanRmDesc || cleanRmCode,
        qtyPerUnit: Number(parsedQty.toFixed(4)),
        uom: line.uom,
      });
    }

    const mismatchCheck = detectExcelImportMismatches(
      payloadRows.flatMap((r) => [
        { code: r.fgCode, description: r.fgDescription },
        { code: r.rmCode, description: r.rmDescription },
      ]),
      materials
    );
    if (
      mismatchCheck.sameCodeDiffDesc.length > 0 ||
      mismatchCheck.sameDescDiffCode.length > 0
    ) {
      setImportMismatchWarning(mismatchCheck);
    }

    const res = onBulkImportBom(
      payloadRows,
      newFgFileName || `${resolvedNewFgCode}_BOM`,
      { mode: 'new_fg_only' }
    );
    if (!res.ok) {
      setNewFgModalError(res.error || 'Failed to add new FG BOM.');
      return;
    }

    setIsNewFgModalOpen(false);
    setSelectedFgFilter(resolvedNewFgCode);
    setCurrentPage(1);
    setImportFeedback({
      kind: 'success',
      text: `Added complete BOM for new FG ${resolvedNewFgCode} (${resolvedNewFgDesc}) — ${
        res.added || payloadRows.length
      } RM line(s) added without disturbing any existing BOMs${
        res.materialsSynced ? ` · ${res.materialsSynced} material(s) synced to Materials List` : ''
      }.`,
    });
  };

  return (
    <div className="space-y-4">
      {/* Compact KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">FG Products with BOM</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {kpis.fgRecipes}
            </div>
          </div>
          <span className="text-[11px] font-mono text-indigo-700">Active Recipes</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total BOM Component Lines</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {kpis.totalLines}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">FG ↔ RM Links</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Unique RMs Consumed</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-700">
              {kpis.uniqueRms}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">Auto-synced w/ Catalog</span>
        </div>
      </div>

      {/* Live Admin Mismatch Alert Banner */}
      <MaterialMismatchBanner
        materials={materials}
        bomItems={bomItems}
        isAdmin={isAdmin}
        onEditMaterial={onEditMaterial}
        onSyncMasterDescToBom={onSyncMasterDescToBom}
        onEditBomCodeDescription={
          isAdmin && onUpdateBomDescription ? handleEditBomCodeFromBanner : undefined
        }
      />

      {importFeedback && (
        <div
          className={`px-3.5 py-2.5 rounded-md border flex items-center justify-between gap-2 text-xs ${
            importFeedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {importFeedback.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{importFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            className="text-slate-500 hover:text-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {importMismatchWarning &&
        (importMismatchWarning.sameCodeDiffDesc.length > 0 ||
          importMismatchWarning.sameDescDiffCode.length > 0) && (
          <div className="px-3.5 py-3 rounded-md border border-amber-300 bg-amber-50 text-xs text-amber-950 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>BOM Excel Import Mismatches Detected — Review &amp; Change Accordingly</span>
              </div>
              <button
                type="button"
                onClick={() => setImportMismatchWarning(null)}
                className="text-amber-800 hover:text-amber-950"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {importMismatchWarning.sameCodeDiffDesc.length > 0 && (
              <div>
                <span className="font-semibold text-red-800">Same Code · Diff Description:</span>{' '}
                {importMismatchWarning.sameCodeDiffDesc.slice(0, 4).join(' | ')}
                {importMismatchWarning.sameCodeDiffDesc.length > 4
                  ? ` (+${importMismatchWarning.sameCodeDiffDesc.length - 4} more)`
                  : ''}
              </div>
            )}
            {importMismatchWarning.sameDescDiffCode.length > 0 && (
              <div>
                <span className="font-semibold text-amber-900">Same Description · Diff Code:</span>{' '}
                {importMismatchWarning.sameDescDiffCode.slice(0, 4).join(' | ')}
                {importMismatchWarning.sameDescDiffCode.length > 4
                  ? ` (+${importMismatchWarning.sameDescDiffCode.length - 4} more)`
                  : ''}
              </div>
            )}
          </div>
        )}

      {/* Add / Edit BOM Entry Form */}
      {canEdit && (
        <div className="bg-white border border-slate-200 rounded-md">
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                {editingId ? 'Edit Bill of Material Line' : 'Add Bill of Material Component'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500">
              <span>
                {isAdmin
                  ? 'Admin can change FG/RM descriptions · Syncs to Materials List & all BOM rows'
                  : 'Updates automatically reflect in CO11N & Materials List'}
              </span>
              <button
                type="button"
                onClick={openNewFgBomModal}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-md whitespace-nowrap transition-colors"
                title="Upload a complete BOM Excel for one brand-new FG without disturbing any existing BOMs"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Upload New FG BOM</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmitForm} className="p-4 space-y-3">
            {formError && (
              <div className="px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              {/* FG Code + Description Split */}
              <div className="lg:col-span-5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-slate-600">
                    Finished Good (FG_Code &amp; FG_Description){' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomFgMode((v) => !v);
                      setFgMaterialId('');
                      setCustomFgCode('');
                      setCustomFgDesc('');
                    }}
                    className="text-[11px] font-medium text-red-700 hover:underline whitespace-nowrap"
                  >
                    {customFgMode ? 'Pick from Master' : '+ New FG Code'}
                  </button>
                </div>
                {customFgMode ? (
                  <div className="grid grid-cols-[120px_1fr] gap-2">
                    <input
                      type="text"
                      value={customFgCode}
                      onChange={(e) => setCustomFgCode(e.target.value)}
                      placeholder="FG_Code (e.g. 10402)"
                      className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                    <input
                      type="text"
                      value={customFgDesc}
                      onChange={(e) => setCustomFgDesc(e.target.value)}
                      placeholder="FG_Description"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-[130px_1fr] gap-2">
                      <MaterialSearchSelect
                        materials={fgMaterials}
                        value={fgMaterialId}
                        onChange={handleSelectFgFromMaster}
                        field="sku"
                        compact
                        placeholder="FG_Code..."
                      />
                      <MaterialSearchSelect
                        materials={fgMaterials}
                        value={fgMaterialId}
                        onChange={handleSelectFgFromMaster}
                        field="name"
                        compact
                        placeholder="FG_Description..."
                      />
                    </div>
                    {isAdmin && fgMaterialId && (
                      <input
                        type="text"
                        value={customFgDesc}
                        onChange={(e) => setCustomFgDesc(e.target.value)}
                        placeholder="Admin: Edit FG_Description..."
                        aria-label="Edit FG Description"
                        className="w-full px-2.5 py-1 text-xs border border-red-200 bg-red-50/40 rounded-md focus:outline-none focus:border-[#0070F2] focus:bg-white"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* RM Code + Description Split */}
              <div className="lg:col-span-5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-slate-600">
                    Raw Material (RM_Code &amp; RM_Description){' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomRmMode((v) => !v);
                      setRmMaterialId('');
                      setCustomRmCode('');
                      setCustomRmDesc('');
                    }}
                    className="text-[11px] font-medium text-red-700 hover:underline whitespace-nowrap"
                  >
                    {customRmMode ? 'Pick from Master' : '+ New RM Code'}
                  </button>
                </div>
                {customRmMode ? (
                  <div className="grid grid-cols-[120px_1fr] gap-2">
                    <input
                      type="text"
                      value={customRmCode}
                      onChange={(e) => setCustomRmCode(e.target.value)}
                      placeholder="RM_Code (e.g. SC330)"
                      className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                    <input
                      type="text"
                      value={customRmDesc}
                      onChange={(e) => setCustomRmDesc(e.target.value)}
                      placeholder="RM_Description"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-[130px_1fr] gap-2">
                      <MaterialSearchSelect
                        materials={rmMaterials}
                        value={rmMaterialId}
                        onChange={handleSelectRmFromMaster}
                        field="sku"
                        compact
                        placeholder="RM_Code..."
                      />
                      <MaterialSearchSelect
                        materials={rmMaterials}
                        value={rmMaterialId}
                        onChange={handleSelectRmFromMaster}
                        field="name"
                        compact
                        placeholder="RM_Description..."
                      />
                    </div>
                    {isAdmin && rmMaterialId && (
                      <input
                        type="text"
                        value={customRmDesc}
                        onChange={(e) => setCustomRmDesc(e.target.value)}
                        placeholder="Admin: Edit RM_Description..."
                        aria-label="Edit RM Description"
                        className="w-full px-2.5 py-1 text-xs border border-red-200 bg-red-50/40 rounded-md focus:outline-none focus:border-[#0070F2] focus:bg-white"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Qty & UOM */}
              <div className="lg:col-span-2 grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Qty / Unit <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={qtyPerUnit}
                    onChange={(e) => setQtyPerUnit(e.target.value)}
                    placeholder="0.418"
                    className="w-full px-2.5 py-1 text-xs font-mono text-right tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    UOM <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={uom}
                    onChange={(e) => setUom(e.target.value as UnitType)}
                    className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
                  >
                    {VALID_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetForm(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{editingId ? 'Update BOM Line' : 'Add to BOM'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* BOM Master Table matching exact Excel format */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search FG_Code, RM_Code, description..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
              />
            </div>

            <select
              value={selectedFgFilter}
              onChange={(e) => {
                setSelectedFgFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter by Finished Good"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2] max-w-xs"
            >
              <option value="ALL">All FG SKUs ({bomItems.length} lines)</option>
              {fgSummaryList.map((fg) => (
                <option key={fg.fgCode} value={fg.fgCode}>
                  {fg.fgCode} · {fg.fgDescription} ({fg.lineCount})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={openNewFgBomModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded-md whitespace-nowrap transition-colors"
                  title="Upload a complete BOM for one brand-new FG without touching existing BOMs"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Upload New FG BOM (Add Only)</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleExcelUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import BOM Excel</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => exportBomExcel(sortedBomItems)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Excel</span>
            </button>
          </div>
        </div>

        {inlineDescError && (
          <div className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs text-red-800 flex items-center justify-between">
            <span>{inlineDescError}</span>
            <button
              type="button"
              onClick={() => setInlineDescError(null)}
              className="text-red-700 hover:text-red-900"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-800 text-white text-xs font-semibold border-b border-slate-700">
                <SortableTh
                  sortKey="fgCode"
                  sort={bomSort}
                  onSort={handleBomSort}
                  defaultDirection="asc"
                  dark
                  className="py-2.5 px-3 whitespace-nowrap border-r border-slate-700"
                >
                  FG_Code
                </SortableTh>
                <SortableTh
                  sortKey="fgDescription"
                  sort={bomSort}
                  onSort={handleBomSort}
                  defaultDirection="asc"
                  dark
                  className="py-2.5 px-3 border-r border-slate-700"
                >
                  FG_Description
                </SortableTh>
                <SortableTh
                  sortKey="rmCode"
                  sort={bomSort}
                  onSort={handleBomSort}
                  defaultDirection="asc"
                  dark
                  className="py-2.5 px-3 whitespace-nowrap border-r border-slate-700"
                >
                  RM_Code
                </SortableTh>
                <SortableTh
                  sortKey="rmDescription"
                  sort={bomSort}
                  onSort={handleBomSort}
                  defaultDirection="asc"
                  dark
                  className="py-2.5 px-3 border-r border-slate-700"
                >
                  RM_Description
                </SortableTh>
                <SortableTh
                  sortKey="qtyPerUnit"
                  sort={bomSort}
                  onSort={handleBomSort}
                  align="right"
                  dark
                  className="py-2.5 px-3 text-right whitespace-nowrap border-r border-slate-700"
                >
                  Qty
                </SortableTh>
                <SortableTh
                  sortKey="uom"
                  sort={bomSort}
                  onSort={handleBomSort}
                  defaultDirection="asc"
                  dark
                  className="py-2.5 px-3 whitespace-nowrap border-r border-slate-700"
                >
                  UOM
                </SortableTh>
                {canEdit && (
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredBomItems.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="py-10 px-4 text-center text-slate-500">
                    <FileSpreadsheet className="w-6 h-6 mx-auto text-slate-300 mb-1.5" />
                    <div className="font-medium text-slate-700">No BOM entries found</div>
                    <div className="text-[11px] mt-0.5">
                      Add a component above or import a BOM Excel file (FG_Code, FG_Description,
                      RM_Code, RM_Description, Qty, UOM).
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {

                  const editingFgInline =
                    inlineDescEdit?.bomId === item.id && inlineDescEdit.field === 'FG';
                  const editingRmInline =
                    inlineDescEdit?.bomId === item.id && inlineDescEdit.field === 'RM';

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        editingId === item.id ? 'bg-red-50/50' : ''
                      }`}
                    >
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap border-r border-slate-100">
                        {item.fgCode}
                      </td>
                      <td className="py-2 px-3 text-slate-800 border-r border-slate-100 min-w-[210px]">
                        {editingFgInline ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={inlineDescEdit.value}
                              onChange={(e) =>
                                setInlineDescEdit({
                                  ...inlineDescEdit,
                                  value: e.target.value,
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineDescription();
                                } else if (e.key === 'Escape') {
                                  setInlineDescEdit(null);
                                  setInlineDescError(null);
                                }
                              }}
                              aria-label={`Edit description for ${item.fgCode}`}
                              className="flex-1 min-w-[140px] px-2 py-1 text-xs border border-red-500 rounded bg-white focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={handleSaveInlineDescription}
                              title="Save FG Description"
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setInlineDescEdit(null);
                                setInlineDescError(null);
                              }}
                              title="Cancel"
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 group">
                            <span>{item.fgDescription}</span>
                            {isAdmin && onUpdateBomDescription && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInlineDescError(null);
                                  setInlineDescEdit({
                                    bomId: item.id,
                                    field: 'FG',
                                    code: item.fgCode,
                                    materialId: item.fgMaterialId,
                                    value: item.fgDescription,
                                  });
                                }}
                                title="Admin: Change FG Description across Master BOM & Catalog"
                                className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded shrink-0"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-red-800 whitespace-nowrap border-r border-slate-100">
                        {item.rmCode}
                      </td>
                      <td className="py-2 px-3 text-slate-900 border-r border-slate-100 min-w-[210px]">
                        {editingRmInline ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={inlineDescEdit.value}
                              onChange={(e) =>
                                setInlineDescEdit({
                                  ...inlineDescEdit,
                                  value: e.target.value,
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineDescription();
                                } else if (e.key === 'Escape') {
                                  setInlineDescEdit(null);
                                  setInlineDescError(null);
                                }
                              }}
                              aria-label={`Edit description for ${item.rmCode}`}
                              className="flex-1 min-w-[140px] px-2 py-1 text-xs border border-red-500 rounded bg-white focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={handleSaveInlineDescription}
                              title="Save RM Description"
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setInlineDescEdit(null);
                                setInlineDescError(null);
                              }}
                              title="Cancel"
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 group">
                            <span>{item.rmDescription}</span>
                            {isAdmin && onUpdateBomDescription && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInlineDescError(null);
                                  setInlineDescEdit({
                                    bomId: item.id,
                                    field: 'RM',
                                    code: item.rmCode,
                                    materialId: item.rmMaterialId,
                                    value: item.rmDescription,
                                  });
                                }}
                                title="Admin: Change RM Description across Master BOM & Catalog"
                                className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded shrink-0"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap border-r border-slate-100">
                        {Number(item.qtyPerUnit.toFixed(4))}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap border-r border-slate-100">
                        {item.uom}
                      </td>
                      {canEdit && (
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(item)}
                              title="Edit BOM Line"
                              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBomItem(item.id)}
                              title="Delete BOM Line"
                              className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          totalItems={filteredBomItems.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="BOM lines"
        />
      </div>

      {/* Upload Complete New FG BOM (Add-Only, Old BOM Protected) Modal */}
      {isNewFgModalOpen && canEdit && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 truncate">
                    Upload Complete New FG BOM (Add Only)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Add one brand-new Finished Good&apos;s complete BOM additionally without
                    disturbing any existing BOMs.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewFgModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded-md"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Protection Banner */}
              <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-950">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <strong>Existing BOMs Protected (Strict Add-Only):</strong> Your existing{' '}
                  <strong className="font-mono">{kpis.fgRecipes}</strong> FG recipes (
                  <strong className="font-mono">{kpis.totalLines}</strong> lines) will remain 100%
                  untouched. If the uploaded FG_Code already has a BOM, the upload is automatically
                  blocked.
                </div>
              </div>

              {newFgModalError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-900">
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{newFgModalError}</span>
                </div>
              )}

              {newFgModalNote && !newFgModalError && (
                <div className="px-3.5 py-2 rounded-lg bg-indigo-50 border border-indigo-200 flex items-start gap-2 text-xs text-indigo-900">
                  <CheckCircle2 className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                  <span>{newFgModalNote}</span>
                </div>
              )}

              {/* Step 1: New FG Identity */}
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    1. New Finished Good (FG_Code &amp; FG_Description)
                  </div>
                  <div className="inline-flex border border-slate-300 rounded-md overflow-hidden text-[11px] bg-white">
                    <button
                      type="button"
                      onClick={() => {
                        setNewFgInputMode('new');
                        setNewFgMasterId('');
                        setNewFgModalError(null);
                      }}
                      className={`px-2.5 py-1 font-medium transition-colors ${
                        newFgInputMode === 'new'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      + Enter New FG
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewFgInputMode('master');
                        setNewFgModalError(null);
                      }}
                      className={`px-2.5 py-1 font-medium transition-colors ${
                        newFgInputMode === 'master'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Pick Master FG without BOM ({fgMaterialsWithoutBom.length})
                    </button>
                  </div>
                </div>

                {newFgInputMode === 'new' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        New FG_Code <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={newFgCode}
                        onChange={(e) => {
                          setNewFgCode(e.target.value);
                          setNewFgModalError(null);
                        }}
                        placeholder="e.g. FG-10505 (or auto-filled from Excel)"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-600"
                      />
                    </div>
                    <div className="sm:col-span-8">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        New FG_Description <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={newFgDescription}
                        onChange={(e) => {
                          setNewFgDescription(e.target.value);
                          setNewFgModalError(null);
                        }}
                        placeholder="e.g. 24cm Hard Anodised Frypan with SS Handle"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-600"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-2.5">
                    <MaterialSearchSelect
                      materials={fgMaterialsWithoutBom}
                      value={newFgMasterId}
                      onChange={(id) => {
                        setNewFgMasterId(id);
                        setNewFgModalError(null);
                      }}
                      field="sku"
                      compact
                      placeholder="Select FG_Code..."
                    />
                    <MaterialSearchSelect
                      materials={fgMaterialsWithoutBom}
                      value={newFgMasterId}
                      onChange={(id) => {
                        setNewFgMasterId(id);
                        setNewFgModalError(null);
                      }}
                      field="name"
                      compact
                      placeholder="Select FG_Description (only FGs without BOM)..."
                    />
                  </div>
                )}

                {existingLinesForNewFg > 0 && (
                  <div className="px-3 py-2 rounded-md bg-red-50 border border-red-300 text-xs text-red-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                    <span>
                      <strong className="font-mono">{resolvedNewFgCode}</strong> already exists in
                      Master BOM ({existingLinesForNewFg} component lines). Enter a brand-new
                      FG_Code so old BOMs are never disturbed.
                    </span>
                  </div>
                )}
              </div>

              {/* Step 2: Upload Excel File */}
              <div className="p-4 rounded-lg border border-slate-200 bg-white space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      2. Upload New FG Complete BOM Excel (.xlsx / .xls)
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Accepts either <span className="font-mono">RM_Code, RM_Description, Qty, UOM</span>{' '}
                      or full{' '}
                      <span className="font-mono">
                        FG_Code, FG_Description, RM_Code, RM_Description, Qty, UOM
                      </span>
                      .
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleDownloadNewFgTemplate}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-md whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Sample Template</span>
                    </button>
                    <input
                      ref={newFgFileInputRef}
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleNewFgExcelSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => newFgFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-md whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{newFgFileName ? 'Replace Excel File' : 'Select Excel File'}</span>
                    </button>
                  </div>
                </div>

                {newFgFileName && (
                  <div className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate">
                      Loaded file: <strong className="text-slate-900">{newFgFileName}</strong>
                    </span>
                    <span className="text-emerald-700 font-semibold whitespace-nowrap">
                      {newFgDraftLines.length} RM line(s) ready
                    </span>
                  </div>
                )}
              </div>

              {/* Step 3: Live Preview & Quick Adjustment Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    3. Preview Components for{' '}
                    <span className="font-mono text-indigo-700">
                      {resolvedNewFgCode || '(Enter FG_Code)'}
                    </span>{' '}
                    ({newFgDraftLines.length} RM lines)
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setNewFgDraftLines((prev) => [
                        ...prev,
                        {
                          key: `manual-${Date.now()}-${prev.length}`,
                          rmCode: '',
                          rmDescription: '',
                          qtyPerUnit: '1',
                          uom: 'Pcs',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add RM Row</span>
                  </button>
                </div>

                {newFgDraftLines.length === 0 ? (
                  <div className="py-8 px-4 text-center text-xs text-slate-500">
                    <FileSpreadsheet className="w-6 h-6 mx-auto text-slate-300 mb-1.5" />
                    <div>
                      Upload your new FG&apos;s BOM Excel above (or click &ldquo;Add RM Row&rdquo;)
                      to preview all components before saving.
                    </div>
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-slate-800 text-white text-[11px]">
                        <tr>
                          <th className="py-2 px-2.5 w-8">#</th>
                          <th className="py-2 px-2.5">RM_Code</th>
                          <th className="py-2 px-2.5">RM_Description</th>
                          <th className="py-2 px-2.5 w-24 text-right">Qty / Unit</th>
                          <th className="py-2 px-2.5 w-24">UOM</th>
                          <th className="py-2 px-2.5 w-24">Catalog</th>
                          <th className="py-2 px-2.5 w-10 text-right"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {newFgDraftLines.map((line, idx) => {
                          const existsInCatalog = rmCodeLookup.has(
                            line.rmCode.trim().toUpperCase()
                          );
                          return (
                            <tr key={line.key} className="hover:bg-slate-50">
                              <td className="py-1.5 px-2.5 font-mono text-slate-400">{idx + 1}</td>
                              <td className="py-1.5 px-2.5">
                                <input
                                  type="text"
                                  value={line.rmCode}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const matched = rmCodeLookup.get(val.trim().toUpperCase());
                                    setNewFgDraftLines((prev) =>
                                      prev.map((row) =>
                                        row.key === line.key
                                          ? {
                                              ...row,
                                              rmCode: val,
                                              rmDescription:
                                                !row.rmDescription && matched
                                                  ? matched.name
                                                  : row.rmDescription,
                                              uom: matched ? matched.unit : row.uom,
                                            }
                                          : row
                                      )
                                    );
                                  }}
                                  placeholder="RM_Code"
                                  className="w-full px-2 py-1 font-mono text-xs border border-slate-300 rounded focus:outline-none focus:border-indigo-600"
                                />
                              </td>
                              <td className="py-1.5 px-2.5">
                                <input
                                  type="text"
                                  value={line.rmDescription}
                                  onChange={(e) =>
                                    setNewFgDraftLines((prev) =>
                                      prev.map((row) =>
                                        row.key === line.key
                                          ? { ...row, rmDescription: e.target.value }
                                          : row
                                      )
                                    )
                                  }
                                  placeholder="RM_Description"
                                  className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:border-indigo-600"
                                />
                              </td>
                              <td className="py-1.5 px-2.5">
                                <input
                                  type="number"
                                  step="0.0001"
                                  min="0.0001"
                                  value={line.qtyPerUnit}
                                  onChange={(e) =>
                                    setNewFgDraftLines((prev) =>
                                      prev.map((row) =>
                                        row.key === line.key
                                          ? { ...row, qtyPerUnit: e.target.value }
                                          : row
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 text-xs font-mono text-right tabular-nums border border-slate-300 rounded focus:outline-none focus:border-indigo-600"
                                />
                              </td>
                              <td className="py-1.5 px-2.5">
                                <select
                                  value={line.uom}
                                  onChange={(e) =>
                                    setNewFgDraftLines((prev) =>
                                      prev.map((row) =>
                                        row.key === line.key
                                          ? { ...row, uom: e.target.value as UnitType }
                                          : row
                                      )
                                    )
                                  }
                                  className="w-full px-1.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-indigo-600"
                                >
                                  {VALID_UNITS.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-1.5 px-2.5 whitespace-nowrap">
                                {line.rmCode.trim() ? (
                                  existsInCatalog ? (
                                    <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                      In Master
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                                      New RM
                                    </span>
                                  )
                                ) : (
                                  <span className="text-[10px] text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-1.5 px-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNewFgDraftLines((prev) =>
                                      prev.filter((row) => row.key !== line.key)
                                    )
                                  }
                                  title="Remove row"
                                  className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500">
                Existing BOMs stay intact · New FG &amp; any new RMs are auto-added to Materials
                List.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsNewFgModalOpen(false)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    !resolvedNewFgCode ||
                    !resolvedNewFgDesc ||
                    existingLinesForNewFg > 0 ||
                    newFgDraftLines.length === 0
                  }
                  onClick={handleConfirmAddNewFgBom}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    Add Complete New FG BOM ({newFgDraftLines.length} Line
                    {newFgDraftLines.length === 1 ? '' : 's'})
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
