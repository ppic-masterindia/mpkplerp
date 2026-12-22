import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  Link2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BomItem, RawMaterial, Role, SfgBomItem, UnitType } from '../types/inventory';
import { hasRoleOrAdmin, resolveRoles } from '../utils/accessControl';
import { isFinishedGood, isSemiFinishedGood } from '../utils/locations';
import {
  compareSfgBomWithMasterBom,
  isPressedSfgRow,
  SfgBomDiscrepancy,
  SfgCodeValidationResult,
  validateUniqueSfgCodes,
} from '../utils/sfgBom';
import { exportSfgBomExcel, formatNumber } from '../utils/storage';
import { PaginationBar } from './PaginationBar';
import { SuggestionInput, SuggestionOption } from './SuggestionInput';

export interface SaveSfgBomRowPayload {
  id?: string;
  fgCode: string;
  fgDescription: string;
  polishedSfgCode: string;
  polishedSfgDescription: string;
  polishedQtyPerPiece: number;
  polishedUnit: UnitType;
  pressedSfgCode: string;
  pressedSfgDescription: string;
  pressedQtyPerPiece: number;
  pressedUnit: UnitType;
  rmCode?: string;
  rmDescription?: string;
  rmQtyPerPiece?: number;
  rmUnit?: UnitType;
}

interface SfgBillOfMaterialPanelProps {
  role: Role;
  roles?: Role[];
  materials: RawMaterial[];
  bomItems: BomItem[];
  sfgBomItems: SfgBomItem[];
  onSaveSfgBomItem: (
    payload: SaveSfgBomRowPayload
  ) => { ok: boolean; error?: string; masterBomSynced?: number };
  onDeleteSfgBomItem: (id: string) => void;
  onDeleteSfgBomByFg: (fgCode: string) => void;
  onBulkImportSfgBom: (
    rows: SaveSfgBomRowPayload[],
    fileName: string,
    options?: { mode?: 'add_new' | 'upsert'; syncToMasterBom?: boolean }
  ) => {
    ok: boolean;
    error?: string;
    added?: number;
    updated?: number;
    materialsCreated?: number;
    masterBomSynced?: number;
  };
}

interface ExcelUploadPreviewState {
  mode: 'add_new' | 'upsert';
  fileName: string;
  parsedRows: SaveSfgBomRowPayload[];
  skippedCount: number;
  validation: SfgCodeValidationResult;
  discrepancies: SfgBomDiscrepancy[];
  syncToMasterBom: boolean;
}

const VALID_UNITS: UnitType[] = ['Nos', 'Pcs', 'Kg', 'Sets'];

function normalizeUnitValue(raw: unknown, fallback: UnitType = 'Nos'): UnitType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return fallback;
  if (s === 'kg' || s === 'kgs' || s === 'kilogram' || s === 'kilograms') return 'Kg';
  if (s === 'nos' || s === 'no' || s === 'number' || s === 'numbers') return 'Nos';
  if (s === 'set' || s === 'sets') return 'Sets';
  if (s === 'pcs' || s === 'pc' || s === 'piece' || s === 'pieces') return 'Pcs';
  return fallback;
}

function parsePositiveNumber(raw: unknown): number {
  const cleaned = String(raw ?? '')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(4)) : 0;
}

function downloadSfgBomTemplateExcel(): void {
  void (async () => {
    const XLSX = await import('xlsx');
    const headers = [
    'FG CODE',
    'DESCRIPTION',
    'POLISHED SFG CODE',
    'POLISHED SFG DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
    'PRESSED SFG CODE',
    'PRESSED SFG DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
    'RM CODE',
    'RM DESCRIPTION',
    'REQ PER PIECE',
    'UOM',
  ];
  const sampleRows = [
    [
      '10110',
      'Smart SS PC 2 Ltr',
      'SF100',
      'SS 3 Ltr Lid-Polished',
      1,
      'NOS',
      'SF103',
      'SS 3 Ltr Lid-Pressed',
      1,
      'NOS',
      'SC326',
      'Circle SS 204 DD 240X1',
      0.3617,
      'Kg',
    ],
    [
      '10110',
      'Smart SS PC 2 Ltr',
      'SF009',
      'SS 2 Ltr Body-Polished',
      1,
      'NOS',
      'SF403',
      'SS 2 Ltr Body-Pressed',
      1,
      'NOS',
      'SC327',
      'Circle SS 204 DD 285X1',
      0.5101,
      'Kg',
    ],
    [
      '10110',
      'Smart SS PC 2 Ltr',
      'SF009',
      'SS 2 Ltr Body-Polished',
      1,
      'NOS',
      'SC611',
      'Circle SS 430 153x0.6',
      0.088,
      'Kg',
      '',
      '',
      '',
      '',
    ],
    [
      '10110',
      'Smart SS PC 2 Ltr',
      'SF009',
      'SS 2 Ltr Body-Polished',
      1,
      'NOS',
      'CC207',
      'Circle AL CL 136x2',
      0.079,
      'Kg',
      '',
      '',
      '',
      '',
    ],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 24 },
    { wch: 18 },
    { wch: 26 },
    { wch: 14 },
    { wch: 8 },
    { wch: 18 },
    { wch: 26 },
    { wch: 14 },
    { wch: 8 },
    { wch: 14 },
    { wch: 26 },
    { wch: 14 },
    { wch: 8 },
  ];
    XLSX.utils.book_append_sheet(wb, ws, 'SFG BOM Template');
    XLSX.writeFile(wb, 'mpee-sfg-bom-template.xlsx');
  })();
}

export const SfgBillOfMaterialPanel: React.FC<SfgBillOfMaterialPanelProps> = ({
  role,
  roles,
  materials,
  bomItems,
  sfgBomItems,
  onSaveSfgBomItem,
  onDeleteSfgBomItem,
  onDeleteSfgBomByFg,
  onBulkImportSfgBom,
}) => {
  const userRoles = resolveRoles(role, roles);
  const canEdit = hasRoleOrAdmin(userRoles, 'planning', 'director');

  const materialBySkuUpper = useMemo(() => {
    const map = new Map<string, RawMaterial>();
    materials.forEach((m) => map.set(m.sku.trim().toUpperCase(), m));
    return map;
  }, [materials]);

  // Suggestions for codes
  const fgSuggestions = useMemo<SuggestionOption[]>(() => {
    return materials
      .filter((m) => isFinishedGood(m))
      .map((m) => ({
        value: m.sku,
        label: `${m.sku} · ${m.name}`,
        meta: `FG · ${m.unit}`,
      }));
  }, [materials]);

  const sfgSuggestions = useMemo<SuggestionOption[]>(() => {
    const seen = new Set<string>();
    const opts: SuggestionOption[] = [];
    materials
      .filter((m) => isSemiFinishedGood(m))
      .forEach((m) => {
        const key = m.sku.trim().toUpperCase();
        if (seen.has(key)) return;
        seen.add(key);
        opts.push({
          value: m.sku,
          label: `${m.sku} · ${m.name}`,
          meta: `SFG · ${m.unit}`,
        });
      });
    return opts;
  }, [materials]);

  const rmSuggestions = useMemo<SuggestionOption[]>(() => {
    return materials
      .filter((m) => !isFinishedGood(m) && !isSemiFinishedGood(m))
      .map((m) => ({
        value: m.sku,
        label: `${m.sku} · ${m.name}`,
        meta: `RM · ${m.unit} · MPKP ${formatNumber(m.mpkpUnrestrictedQty || 0)}`,
      }));
  }, [materials]);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fgCode, setFgCode] = useState('');
  const [fgDescription, setFgDescription] = useState('');
  const [polishedSfgCode, setPolishedSfgCode] = useState('');
  const [polishedSfgDescription, setPolishedSfgDescription] = useState('');
  const [polishedQtyPerPiece, setPolishedQtyPerPiece] = useState('1');
  const [polishedUnit, setPolishedUnit] = useState<UnitType>('Nos');

  const [hasPressedStage, setHasPressedStage] = useState(true);
  const [pressedSfgCode, setPressedSfgCode] = useState('');
  const [pressedSfgDescription, setPressedSfgDescription] = useState('');
  const [pressedQtyPerPiece, setPressedQtyPerPiece] = useState('1');
  const [pressedUnit, setPressedUnit] = useState<UnitType>('Nos');

  const [rmCode, setRmCode] = useState('');
  const [rmDescription, setRmDescription] = useState('');
  const [rmQtyPerPiece, setRmQtyPerPiece] = useState('');
  const [rmUnit, setRmUnit] = useState<UnitType>('Kg');

  const [keepHeaderOnSave, setKeepHeaderOnSave] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  // Filter / Table state
  const [selectedFgFilter, setSelectedFgFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const addNewFileInputRef = useRef<HTMLInputElement | null>(null);
  const upsertFileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadPreview, setUploadPreview] = useState<ExcelUploadPreviewState | null>(null);
  const [recentDiscrepancies, setRecentDiscrepancies] = useState<{
    sourceLabel: string;
    items: SfgBomDiscrepancy[];
  } | null>(null);

  const fgSummaryList = useMemo(() => {
    const map = new Map<string, { fgCode: string; fgDescription: string; rowCount: number }>();
    sfgBomItems.forEach((item) => {
      const code = item.fgCode.trim().toUpperCase();
      const existing = map.get(code);
      if (existing) {
        existing.rowCount += 1;
      } else {
        map.set(code, {
          fgCode: code,
          fgDescription: item.fgDescription,
          rowCount: 1,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.fgCode.localeCompare(b.fgCode));
  }, [sfgBomItems]);

  const kpis = useMemo(() => {
    const fgSet = new Set<string>();
    const polishedSet = new Set<string>();
    const pressedSet = new Set<string>();
    const rmSet = new Set<string>();

    sfgBomItems.forEach((item) => {
      fgSet.add(item.fgCode.trim().toUpperCase());
      polishedSet.add(item.polishedSfgCode.trim().toUpperCase());
      if (isPressedSfgRow(item)) {
        pressedSet.add(item.pressedSfgCode.trim().toUpperCase());
        if (item.rmCode) rmSet.add(item.rmCode.trim().toUpperCase());
      } else {
        rmSet.add(item.pressedSfgCode.trim().toUpperCase());
      }
    });

    return {
      fgCount: fgSet.size,
      polishedCount: polishedSet.size,
      pressedCount: pressedSet.size,
      rmCount: rmSet.size,
      totalRows: sfgBomItems.length,
    };
  }, [sfgBomItems]);

  const filteredItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return sfgBomItems.filter((item) => {
      if (
        selectedFgFilter !== 'ALL' &&
        item.fgCode.trim().toUpperCase() !== selectedFgFilter.toUpperCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.fgCode.toLowerCase().includes(q) ||
        item.fgDescription.toLowerCase().includes(q) ||
        item.polishedSfgCode.toLowerCase().includes(q) ||
        item.polishedSfgDescription.toLowerCase().includes(q) ||
        item.pressedSfgCode.toLowerCase().includes(q) ||
        item.pressedSfgDescription.toLowerCase().includes(q) ||
        (item.rmCode || '').toLowerCase().includes(q) ||
        (item.rmDescription || '').toLowerCase().includes(q)
      );
    });
  }, [sfgBomItems, selectedFgFilter, deferredSearch]);

  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, currentPage, pageSize]);

  const resetForm = (keepFgAndPolished = false) => {
    setEditingId(null);
    if (!keepFgAndPolished) {
      setFgCode('');
      setFgDescription('');
      setPolishedSfgCode('');
      setPolishedSfgDescription('');
      setPolishedQtyPerPiece('1');
      setPolishedUnit('Nos');
    }
    setPressedSfgCode('');
    setPressedSfgDescription('');
    setPressedQtyPerPiece(hasPressedStage ? '1' : '');
    setPressedUnit(hasPressedStage ? 'Nos' : 'Kg');
    setRmCode('');
    setRmDescription('');
    setRmQtyPerPiece('');
    setRmUnit('Kg');
    setFormError(null);
  };

  const handleFgCodeChange = (val: string) => {
    setFgCode(val);
    const mat = materialBySkuUpper.get(val.trim().toUpperCase());
    if (mat) {
      setFgDescription(mat.name);
    }
  };

  const handlePolishedCodeChange = (val: string) => {
    setPolishedSfgCode(val);
    const mat = materialBySkuUpper.get(val.trim().toUpperCase());
    if (mat) {
      setPolishedSfgDescription(mat.name);
      setPolishedUnit(mat.unit);
    }
  };

  const handlePressedCodeChange = (val: string) => {
    setPressedSfgCode(val);
    const mat = materialBySkuUpper.get(val.trim().toUpperCase());
    if (mat) {
      setPressedSfgDescription(mat.name);
      setPressedUnit(mat.unit);
    }
  };

  const handleRmCodeChange = (val: string) => {
    setRmCode(val);
    const mat = materialBySkuUpper.get(val.trim().toUpperCase());
    if (mat) {
      setRmDescription(mat.name);
      setRmUnit(mat.unit);
    }
  };

  const handleEditRow = (item: SfgBomItem) => {
    setEditingId(item.id);
    setFgCode(item.fgCode);
    setFgDescription(item.fgDescription);
    setPolishedSfgCode(item.polishedSfgCode);
    setPolishedSfgDescription(item.polishedSfgDescription);
    setPolishedQtyPerPiece(String(item.polishedQtyPerPiece));
    setPolishedUnit(item.polishedUnit);

    const hasRm = isPressedSfgRow(item);
    setHasPressedStage(hasRm);
    setPressedSfgCode(item.pressedSfgCode);
    setPressedSfgDescription(item.pressedSfgDescription);
    setPressedQtyPerPiece(String(item.pressedQtyPerPiece));
    setPressedUnit(item.pressedUnit);

    setRmCode(item.rmCode || '');
    setRmDescription(item.rmDescription || '');
    setRmQtyPerPiece(item.rmQtyPerPiece ? String(item.rmQtyPerPiece) : '');
    setRmUnit(item.rmUnit || 'Kg');
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    const cleanFg = fgCode.trim().toUpperCase();
    const cleanPolished = polishedSfgCode.trim().toUpperCase();
    const cleanPressed = pressedSfgCode.trim().toUpperCase();
    const cleanRm = hasPressedStage ? rmCode.trim().toUpperCase() : '';

    const pQty = Number(polishedQtyPerPiece);
    const prQty = Number(pressedQtyPerPiece);
    const rQty = hasPressedStage ? Number(rmQtyPerPiece) : 0;

    if (!cleanFg || !fgDescription.trim()) {
      setFormError('FG Code and FG Description are required.');
      return;
    }
    if (!cleanPolished || !polishedSfgDescription.trim()) {
      setFormError('Polished SFG Code and Description are required.');
      return;
    }
    if (!Number.isFinite(pQty) || pQty <= 0) {
      setFormError('Polished SFG Req per Piece must be greater than zero.');
      return;
    }
    if (!cleanPressed || !pressedSfgDescription.trim()) {
      setFormError(
        hasPressedStage
          ? 'Pressed SFG Code and Description are required.'
          : 'Direct Polishing RM Code and Description are required.'
      );
      return;
    }
    if (!Number.isFinite(prQty) || prQty <= 0) {
      setFormError('Stage-2 Input Req per Piece must be greater than zero.');
      return;
    }
    if (hasPressedStage) {
      if (!cleanRm || !rmDescription.trim()) {
        setFormError(
          'Circle / RM Code and Description are required for a Pressed SFG row (or uncheck "Pressed SFG from Circle RM" for a direct polishing RM).'
        );
        return;
      }
      if (!Number.isFinite(rQty) || rQty <= 0) {
        setFormError('Circle / RM Req per Piece must be greater than zero.');
        return;
      }
    }

    const candidatePayload: SaveSfgBomRowPayload = {
      id: editingId || undefined,
      fgCode: cleanFg,
      fgDescription: fgDescription.trim(),
      polishedSfgCode: cleanPolished,
      polishedSfgDescription: polishedSfgDescription.trim(),
      polishedQtyPerPiece: Number(pQty.toFixed(4)),
      polishedUnit,
      pressedSfgCode: cleanPressed,
      pressedSfgDescription: pressedSfgDescription.trim(),
      pressedQtyPerPiece: Number(prQty.toFixed(4)),
      pressedUnit,
      ...(hasPressedStage
        ? {
            rmCode: cleanRm,
            rmDescription: rmDescription.trim(),
            rmQtyPerPiece: Number(rQty.toFixed(4)),
            rmUnit,
          }
        : {}),
    };

    const uniqueness = validateUniqueSfgCodes([candidatePayload], sfgBomItems, {
      editingId: editingId || undefined,
      mode: 'upsert',
    });
    if (!uniqueness.ok) {
      setFormError(uniqueness.errors[0] || 'Duplicate SFG code is not allowed.');
      return;
    }

    // Check RM discrepancies against old FG Master BOM before saving (informational alert)
    const simulatedFgRows = [
      ...sfgBomItems.filter(
        (r) => r.fgCode.trim().toUpperCase() === cleanFg && r.id !== editingId
      ),
      candidatePayload,
    ];
    const rowDiscrepancies = compareSfgBomWithMasterBom(simulatedFgRows, bomItems).filter(
      (d) => d.kind !== 'NO_OLD_FG_BOM'
    );

    const res = onSaveSfgBomItem(candidatePayload);

    if (!res.ok) {
      setFormError(res.error || 'Unable to save SFG BOM line.');
      return;
    }

    if (rowDiscrepancies.length > 0) {
      setRecentDiscrepancies({
        sourceLabel: `Manual SFG BOM update (${cleanFg})`,
        items: rowDiscrepancies,
      });
    }

    const syncSuffix =
      res.masterBomSynced && res.masterBomSynced > 0
        ? ` · Auto-synced ${res.masterBomSynced} Master BOM RM line(s).`
        : '';

    setFeedback({
      kind: 'success',
      text: editingId
        ? `Updated SFG BOM row for ${cleanFg} → ${cleanPolished}.${syncSuffix}`
        : `Added SFG BOM row for ${cleanFg} → ${cleanPolished} and synced all codes to Materials List.${syncSuffix}`,
    });
    resetForm(keepHeaderOnSave && !editingId);
  };

  const handleExcelFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'add_new' | 'upsert'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setFeedback(null);

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        setFeedback({ kind: 'error', text: 'Excel file has no readable worksheet.' });
        return;
      }

      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
        header: 1,
        raw: true,
        defval: '',
      });

      if (rawRows.length < 2) {
        setFeedback({
          kind: 'error',
          text: 'File must contain the 14-column header row and at least one SFG BOM data row.',
        });
        return;
      }

      // Detect header row (first row containing FG and POLISHED or SFG)
      let headerIdx = 0;
      for (let i = 0; i < Math.min(rawRows.length, 6); i += 1) {
        const joined = rawRows[i].map((c) => String(c ?? '').toUpperCase()).join(' ');
        if (joined.includes('FG') && (joined.includes('POLISHED') || joined.includes('PRESSED'))) {
          headerIdx = i;
          break;
        }
      }

      const parsedRows: SaveSfgBomRowPayload[] = [];
      let skipped = 0;
      let lastFgCode = '';
      let lastFgDesc = '';
      let lastPolCode = '';
      let lastPolDesc = '';
      let lastPolQty = 1;
      let lastPolUnit: UnitType = 'Nos';

      for (let r = headerIdx + 1; r < rawRows.length; r += 1) {
        const row = rawRows[r];
        if (!Array.isArray(row)) continue;
        const nonEmpty = row.some((cell) => String(cell ?? '').trim().length > 0);
        if (!nonEmpty) continue;

        // Exact 14-column layout from reference sheet:
        // 0: FG CODE, 1: DESCRIPTION,
        // 2: POLISHED SFG CODE, 3: POLISHED SFG DESCRIPTION, 4: REQ PER PIECE, 5: UOM,
        // 6: PRESSED SFG CODE, 7: PRESSED SFG DESCRIPTION, 8: REQ PER PIECE, 9: UOM,
        // 10: RM CODE, 11: RM DESCRIPTION, 12: REQ PER PIECE, 13: UOM
        const rawFg = String(row[0] ?? '').trim().toUpperCase();
        const rawFgDesc = String(row[1] ?? '').trim();
        const rawPol = String(row[2] ?? '').trim().toUpperCase();
        const rawPolDesc = String(row[3] ?? '').trim();
        const rawPolQty = parsePositiveNumber(row[4]);
        const rawPolUnit = normalizeUnitValue(row[5], 'Nos');

        const cFg = rawFg || lastFgCode;
        const cFgDesc = rawFgDesc || (rawFg ? rawFg : lastFgDesc);
        const cPol = rawPol || lastPolCode;
        const cPolDesc = rawPolDesc || (rawPol ? rawPol : lastPolDesc);
        const cPolQty = rawPolQty || lastPolQty || 1;
        const cPolUnit: UnitType = String(row[5] ?? '').trim() ? rawPolUnit : lastPolUnit;

        if (rawFg) {
          lastFgCode = cFg;
          lastFgDesc = cFgDesc;
        }
        if (rawPol) {
          lastPolCode = cPol;
          lastPolDesc = cPolDesc;
          lastPolQty = cPolQty;
          lastPolUnit = cPolUnit;
        }

        const cPressed = String(row[6] ?? '').trim().toUpperCase();
        const cPressedDesc = String(row[7] ?? '').trim() || cPressed;
        const cPressedQty = parsePositiveNumber(row[8]);
        const cPressedUnit = normalizeUnitValue(row[9], 'Nos');

        const cRm = String(row[10] ?? '').trim().toUpperCase();
        const cRmDesc = String(row[11] ?? '').trim() || cRm;
        const cRmQty = parsePositiveNumber(row[12]);
        const cRmUnit = normalizeUnitValue(row[13], 'Kg');

        if (!cFg || !cPol || !cPressed || cPressedQty <= 0) {
          skipped += 1;
          continue;
        }
        if (cRm && cRmQty <= 0) {
          skipped += 1;
          continue;
        }

        parsedRows.push({
          fgCode: cFg,
          fgDescription: cFgDesc,
          polishedSfgCode: cPol,
          polishedSfgDescription: cPolDesc,
          polishedQtyPerPiece: cPolQty,
          polishedUnit: cPolUnit,
          pressedSfgCode: cPressed,
          pressedSfgDescription: cPressedDesc,
          pressedQtyPerPiece: cPressedQty,
          pressedUnit: cPressedUnit,
          ...(cRm
            ? {
                rmCode: cRm,
                rmDescription: cRmDesc,
                rmQtyPerPiece: cRmQty,
                rmUnit: cRmUnit,
              }
            : {}),
        });
      }

      if (parsedRows.length === 0) {
        setFeedback({
          kind: 'error',
          text: 'No valid SFG BOM rows found. Please check the 14-column template format.',
        });
        return;
      }

      const validation = validateUniqueSfgCodes(parsedRows, sfgBomItems, { mode });
      const discrepancies = compareSfgBomWithMasterBom(parsedRows, bomItems);

      setUploadPreview({
        mode,
        fileName: file.name,
        parsedRows,
        skippedCount: skipped,
        validation,
        discrepancies,
        syncToMasterBom: true,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to read Excel file.',
      });
    }
  };

  const handleConfirmExcelImport = () => {
    if (!uploadPreview) return;
    if (!uploadPreview.validation.ok) return;

    const res = onBulkImportSfgBom(uploadPreview.parsedRows, uploadPreview.fileName, {
      mode: uploadPreview.mode,
      syncToMasterBom: uploadPreview.syncToMasterBom,
    });
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.error || 'Import failed.' });
      setUploadPreview(null);
      return;
    }

    const alertableDiscrepancies = uploadPreview.discrepancies.filter(
      (d) => d.kind !== 'NO_OLD_FG_BOM'
    );
    if (alertableDiscrepancies.length > 0) {
      setRecentDiscrepancies({
        sourceLabel: `${uploadPreview.fileName} (${uploadPreview.mode === 'add_new' ? 'Add New SFG BOM' : 'Upsert SFG BOM'})`,
        items: alertableDiscrepancies,
      });
    }

    const syncNote =
      res.masterBomSynced && res.masterBomSynced > 0
        ? `, ${res.masterBomSynced} Master BOM RM line(s) synced`
        : '';

    setFeedback({
      kind: 'success',
      text: `Imported ${uploadPreview.parsedRows.length} SFG BOM rows from ${uploadPreview.fileName} (${res.added || 0} added, ${res.updated || 0} updated, ${res.materialsCreated || 0} new material codes registered in Materials List${syncNote}${uploadPreview.skippedCount > 0 ? `, ${uploadPreview.skippedCount} skipped` : ''}).`,
    });
    setUploadPreview(null);
  };

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between">
          <div>
            <div className="text-[11px] font-medium text-slate-500">FG Models Mapped</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {kpis.fgCount}
            </div>
          </div>
          <span className="text-[11px] font-mono text-emerald-700">SFG-active</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Polished SFG Codes</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-violet-700">
              {kpis.polishedCount}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">Stage 2</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Pressed SFG Codes</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-sky-700">
              {kpis.pressedCount}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">Stage 1</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 flex items-baseline justify-between">
          <div>
            <div className="text-[11px] font-medium text-slate-500">SFG BOM Lines</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {kpis.totalRows}
            </div>
          </div>
          <span className="text-[11px] font-mono text-amber-700">{kpis.rmCount} RMs</span>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-md border flex items-center justify-between gap-2 text-xs ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 hover:bg-black/5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Persistent RM Discrepancy Alert Panel (compared vs Old FG Master BOM) */}
      {recentDiscrepancies && recentDiscrepancies.items.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-md overflow-hidden">
          <div className="px-4 py-2.5 bg-amber-100/80 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                RM Discrepancy Alert ({recentDiscrepancies.items.length} item
                {recentDiscrepancies.items.length > 1 ? 's' : ''}) vs Old FG Master BOM ·{' '}
                <span className="font-mono font-normal">{recentDiscrepancies.sourceLabel}</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRecentDiscrepancies(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-200/70 rounded"
            >
              <X className="w-3.5 h-3.5" />
              <span>Dismiss</span>
            </button>
          </div>
          <div className="overflow-x-auto max-h-56">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-amber-50 border-b border-amber-200 text-[10px] font-semibold text-amber-900 uppercase">
                  <th className="py-1.5 px-3">FG Code</th>
                  <th className="py-1.5 px-3">RM Code &amp; Description</th>
                  <th className="py-1.5 px-3">Discrepancy</th>
                  <th className="py-1.5 px-3 text-right">Old FG BOM</th>
                  <th className="py-1.5 px-3 text-right">SFG BOM</th>
                  <th className="py-1.5 px-3 text-right">Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/70 bg-white/80">
                {recentDiscrepancies.items.map((d) => (
                  <tr key={d.id}>
                    <td className="py-1.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {d.fgCode}
                    </td>
                    <td className="py-1.5 px-3">
                      <span className="font-mono font-semibold text-slate-900">{d.rmCode}</span>{' '}
                      <span className="text-slate-600">{d.rmDescription}</span>
                    </td>
                    <td className="py-1.5 px-3 whitespace-nowrap">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded ${
                          d.kind === 'QTY_MISMATCH' || d.kind === 'UOM_MISMATCH'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {d.kind === 'QTY_MISMATCH'
                          ? 'QTY MISMATCH'
                          : d.kind === 'UOM_MISMATCH'
                            ? 'UOM MISMATCH'
                            : 'NOT IN OLD FG BOM'}
                      </span>
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {typeof d.oldBomQty === 'number'
                        ? `${formatNumber(d.oldBomQty)} ${d.oldBomUnit || ''}`
                        : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {typeof d.sfgBomQty === 'number'
                        ? `${formatNumber(d.sfgBomQty)} ${d.sfgBomUnit || ''}`
                        : '—'}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                      {typeof d.deltaQty === 'number' ? (
                        <span className={d.deltaQty > 0 ? 'text-red-700' : 'text-amber-800'}>
                          {d.deltaQty > 0 ? `+${formatNumber(d.deltaQty)}` : formatNumber(d.deltaQty)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit SFG BOM Row Form */}
      {canEdit && (
        <div className="bg-white border border-slate-200 rounded-md">
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-violet-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                {editingId ? 'Edit SFG BOM Line' : 'Create SFG Bill of Material Entry'}
              </h2>
              <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono bg-slate-100 text-slate-600 rounded">
                <Link2 className="w-3 h-3 text-violet-700" />
                Interconnected with Master BOM (CS03)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadSfgBomTemplateExcel}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>14-Col Template</span>
              </button>
              <input
                ref={addNewFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => handleExcelFileUpload(e, 'add_new')}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => addNewFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                title="Upload new SFG BOM Excel (strictly blocks existing/duplicate SFG codes and compares RMs with old FG BOM)"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Add New SFG BOM (Upload Excel)</span>
              </button>
              <input
                ref={upsertFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => handleExcelFileUpload(e, 'upsert')}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => upsertFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-md whitespace-nowrap"
                title="Update existing or append SFG BOM rows from Excel (enforces unique SFG codes & compares with Master BOM)"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Update SFG BOM Excel</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-4 space-y-4">
            {formError && (
              <div className="px-3 py-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
                {formError}
              </div>
            )}

            {/* Stage 4 & Stage 3 Row: Final FG + Polished SFG */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Final FG */}
              <div className="border border-emerald-200 bg-emerald-50/30 rounded-md p-3 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                  Final FG (Output Model)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      FG Code <span className="text-red-600">*</span>
                    </label>
                    <SuggestionInput
                      value={fgCode}
                      onChange={handleFgCodeChange}
                      suggestions={fgSuggestions}
                      onSelectOption={(opt) => handleFgCodeChange(opt.value)}
                      placeholder="e.g. 10110"
                      mono
                      required
                      ariaLabel="FG Code"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      FG Description <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={fgDescription}
                      onChange={(e) => setFgDescription(e.target.value)}
                      placeholder="e.g. Smart SS PC 2 Ltr"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Polished SFG */}
              <div className="border border-violet-200 bg-violet-50/30 rounded-md p-3 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-800">
                  Stage 2 Output · Polished SFG (Consumed in Final FG)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_90px_76px] gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Polished Code <span className="text-red-600">*</span>
                    </label>
                    <SuggestionInput
                      value={polishedSfgCode}
                      onChange={handlePolishedCodeChange}
                      suggestions={sfgSuggestions}
                      onSelectOption={(opt) => handlePolishedCodeChange(opt.value)}
                      placeholder="SF100"
                      mono
                      required
                      ariaLabel="Polished SFG Code"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Polished SFG Description <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={polishedSfgDescription}
                      onChange={(e) => setPolishedSfgDescription(e.target.value)}
                      placeholder="e.g. SS 3 Ltr Lid-Polished"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Req/FG <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      value={polishedQtyPerPiece}
                      onChange={(e) => setPolishedQtyPerPiece(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs font-mono text-right border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">UOM</label>
                    <select
                      value={polishedUnit}
                      onChange={(e) => setPolishedUnit(e.target.value as UnitType)}
                      className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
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
            </div>

            {/* Stage 2 Input (Pressed SFG or Direct Polishing RM) + Stage 1 Input (Circle RM) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Pressed SFG OR Direct Polishing RM */}
              <div className="border border-sky-200 bg-sky-50/30 rounded-md p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-900">
                    {hasPressedStage
                      ? 'Stage 1 Output · Pressed SFG (Input to Polished SFG)'
                      : 'Direct RM Consumed at Polishing Stage (No Pressed SFG)'}
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasPressedStage}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setHasPressedStage(checked);
                        if (!checked) {
                          setRmCode('');
                          setRmDescription('');
                          setRmQtyPerPiece('');
                          setPressedUnit('Kg');
                        } else {
                          setPressedUnit('Nos');
                          if (!pressedQtyPerPiece) setPressedQtyPerPiece('1');
                        }
                      }}
                      className="rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                    />
                    <span>Has Circle RM Stage (Pressed SFG)</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_90px_76px] gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {hasPressedStage ? 'Pressed Code' : 'Direct RM Code'}{' '}
                      <span className="text-red-600">*</span>
                    </label>
                    <SuggestionInput
                      value={pressedSfgCode}
                      onChange={handlePressedCodeChange}
                      suggestions={hasPressedStage ? sfgSuggestions : rmSuggestions}
                      onSelectOption={(opt) => handlePressedCodeChange(opt.value)}
                      placeholder={hasPressedStage ? 'SF103' : 'SC611'}
                      mono
                      required
                      ariaLabel="Pressed SFG or Direct RM Code"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {hasPressedStage ? 'Pressed SFG Description' : 'Direct RM Description'}{' '}
                      <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={pressedSfgDescription}
                      onChange={(e) => setPressedSfgDescription(e.target.value)}
                      placeholder={
                        hasPressedStage ? 'e.g. SS 3 Ltr Lid-Pressed' : 'e.g. Circle SS 430 153x0.6'
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Req/Pol <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      value={pressedQtyPerPiece}
                      onChange={(e) => setPressedQtyPerPiece(e.target.value)}
                      placeholder={hasPressedStage ? '1' : '0.088'}
                      className="w-full px-2 py-1.5 text-xs font-mono text-right border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">UOM</label>
                    <select
                      value={pressedUnit}
                      onChange={(e) => setPressedUnit(e.target.value as UnitType)}
                      className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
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

              {/* Circle / RM Stage 1 */}
              <div
                className={`border rounded-md p-3 space-y-2.5 transition-opacity ${
                  hasPressedStage
                    ? 'border-amber-200 bg-amber-50/30'
                    : 'border-slate-200 bg-slate-50 opacity-60'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                  Stage 1 Input · Circle / Raw Material (Consumed to Make Pressed SFG)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_90px_76px] gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      RM Code {hasPressedStage && <span className="text-red-600">*</span>}
                    </label>
                    <SuggestionInput
                      value={rmCode}
                      onChange={handleRmCodeChange}
                      suggestions={rmSuggestions}
                      onSelectOption={(opt) => handleRmCodeChange(opt.value)}
                      placeholder={hasPressedStage ? 'SC326' : 'Blank (Direct RM)'}
                      mono
                      disabled={!hasPressedStage}
                      required={hasPressedStage}
                      ariaLabel="Circle RM Code"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      RM Description {hasPressedStage && <span className="text-red-600">*</span>}
                    </label>
                    <input
                      type="text"
                      value={rmDescription}
                      onChange={(e) => setRmDescription(e.target.value)}
                      disabled={!hasPressedStage}
                      placeholder={hasPressedStage ? 'e.g. Circle SS 204 DD 240X1' : 'Not applicable'}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-100 focus:outline-none focus:border-[#0070F2]"
                      required={hasPressedStage}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Req/Prs {hasPressedStage && <span className="text-red-600">*</span>}
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      value={rmQtyPerPiece}
                      onChange={(e) => setRmQtyPerPiece(e.target.value)}
                      disabled={!hasPressedStage}
                      placeholder="0.3617"
                      className="w-full px-2 py-1.5 text-xs font-mono text-right border border-slate-300 rounded-md bg-white disabled:bg-slate-100 focus:outline-none focus:border-[#0070F2]"
                      required={hasPressedStage}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">UOM</label>
                    <select
                      value={rmUnit}
                      onChange={(e) => setRmUnit(e.target.value as UnitType)}
                      disabled={!hasPressedStage}
                      className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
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
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepHeaderOnSave}
                  onChange={(e) => setKeepHeaderOnSave(e.target.checked)}
                  className="rounded border-slate-300 text-violet-700"
                />
                <span>Keep FG &amp; Polished SFG selected after adding line (faster multi-input entry)</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => resetForm(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md"
                >
                  {editingId ? 'Cancel Edit' : 'Clear'}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-md whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{editingId ? 'Save Changes' : 'Add SFG BOM Line'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 14-Column Master SFG BOM Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              SFG Bill of Material Master ({filteredItems.length} rows)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedFgFilter}
              onChange={(e) => {
                setSelectedFgFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0070F2]"
            >
              <option value="ALL">All FG Models ({fgSummaryList.length})</option>
              {fgSummaryList.map((fg) => (
                <option key={fg.fgCode} value={fg.fgCode}>
                  {fg.fgCode} · {fg.fgDescription} ({fg.rowCount})
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search FG, SFG, RM..."
                className="pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded-md w-48 focus:outline-none focus:border-[#0070F2]"
              />
            </div>

            {selectedFgFilter !== 'ALL' && canEdit && (
              <button
                type="button"
                onClick={() => {
                  onDeleteSfgBomByFg(selectedFgFilter);
                  setSelectedFgFilter('ALL');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete {selectedFgFilter} SFG BOM</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => exportSfgBomExcel(filteredItems)}
              disabled={filteredItems.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-300 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              {/* Stage Group Band */}
              <tr className="text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                <th colSpan={2} className="py-1.5 px-3 bg-emerald-50 text-emerald-900 border-r border-slate-200">
                  Final FG
                </th>
                <th colSpan={4} className="py-1.5 px-3 bg-violet-50 text-violet-900 border-r border-slate-200">
                  Stage 2 · Polished SFG
                </th>
                <th colSpan={4} className="py-1.5 px-3 bg-sky-50 text-sky-900 border-r border-slate-200">
                  Stage 1 · Pressed SFG / Direct Polishing RM
                </th>
                <th colSpan={4} className="py-1.5 px-3 bg-amber-50 text-amber-900 border-r border-slate-200">
                  Circle / Raw Material
                </th>
                {canEdit && <th className="py-1.5 px-2 bg-slate-100 text-slate-600 text-right">Actions</th>}
              </tr>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-2 px-2.5 whitespace-nowrap">FG Code</th>
                <th className="py-2 px-2.5 whitespace-nowrap border-r border-slate-200">Description</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Polished SFG Code</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Polished SFG Description</th>
                <th className="py-2 px-2 text-right whitespace-nowrap">Req/Pc</th>
                <th className="py-2 px-2 whitespace-nowrap border-r border-slate-200">UOM</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Pressed SFG Code</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Pressed SFG Description</th>
                <th className="py-2 px-2 text-right whitespace-nowrap">Req/Pc</th>
                <th className="py-2 px-2 whitespace-nowrap border-r border-slate-200">UOM</th>
                <th className="py-2 px-2.5 whitespace-nowrap">RM Code</th>
                <th className="py-2 px-2.5 whitespace-nowrap">RM Description</th>
                <th className="py-2 px-2 text-right whitespace-nowrap">Req/Pc</th>
                <th className="py-2 px-2 whitespace-nowrap border-r border-slate-200">UOM</th>
                {canEdit && <th className="py-2 px-2 text-right whitespace-nowrap">Edit / Del</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 15 : 14}
                    className="py-10 px-4 text-center text-xs text-slate-500"
                  >
                    {sfgBomItems.length === 0
                      ? 'No SFG Bill of Material defined yet. Add a row above or upload the 14-column Excel template to activate multi-stage SFG production flow.'
                      : 'No SFG BOM rows match the current filter.'}
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const hasRm = isPressedSfgRow(item);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {item.fgCode}
                      </td>
                      <td className="py-2 px-2.5 text-slate-700 border-r border-slate-100 max-w-[170px] truncate">
                        {item.fgDescription}
                      </td>
                      <td className="py-2 px-2.5 font-mono font-semibold text-violet-800 whitespace-nowrap">
                        {item.polishedSfgCode}
                      </td>
                      <td className="py-2 px-2.5 text-slate-800 max-w-[180px] truncate">
                        {item.polishedSfgDescription}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatNumber(item.polishedQtyPerPiece)}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-600 border-r border-slate-100 whitespace-nowrap">
                        {item.polishedUnit}
                      </td>
                      <td className="py-2 px-2.5 font-mono font-semibold whitespace-nowrap">
                        <span className={hasRm ? 'text-sky-800' : 'text-amber-800'}>
                          {item.pressedSfgCode}
                        </span>
                        {!hasRm && (
                          <span className="ml-1 text-[9px] font-sans font-semibold px-1 py-0.5 rounded bg-amber-100 text-amber-800">
                            RM
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-slate-800 max-w-[180px] truncate">
                        {item.pressedSfgDescription}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatNumber(item.pressedQtyPerPiece)}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-600 border-r border-slate-100 whitespace-nowrap">
                        {item.pressedUnit}
                      </td>
                      <td className="py-2 px-2.5 font-mono font-semibold text-amber-900 whitespace-nowrap">
                        {item.rmCode || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2 px-2.5 text-slate-700 max-w-[180px] truncate">
                        {item.rmDescription || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {hasRm && typeof item.rmQtyPerPiece === 'number' ? (
                          formatNumber(item.rmQtyPerPiece)
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-600 border-r border-slate-100 whitespace-nowrap">
                        {hasRm ? item.rmUnit || 'Kg' : <span className="text-slate-300">—</span>}
                      </td>
                      {canEdit && (
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditRow(item)}
                              className="p-1 text-slate-500 hover:text-[#0070F2] hover:bg-slate-100 rounded"
                              title="Edit SFG BOM row"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSfgBomItem(item.id)}
                              className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded"
                              title="Delete SFG BOM row"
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

        {filteredItems.length > pageSize && (
          <PaginationBar
            currentPage={currentPage}
            totalItems={filteredItems.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setCurrentPage(1);
            }}
          />
        )}
      </div>

      {/* Excel Upload Validation & RM Discrepancy Review Modal */}
      {uploadPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full shadow-2xl my-4 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h3 className="text-sm sm:text-base font-semibold">
                    {uploadPreview.mode === 'add_new'
                      ? 'Add New SFG BOM (Excel Verification)'
                      : 'Update SFG BOM (Excel Verification)'}
                  </h3>
                  <span className="px-2 py-0.5 text-[10px] font-mono bg-slate-800 text-slate-200 rounded">
                    {uploadPreview.fileName}
                  </span>
                </div>
                <div className="mt-1 text-xs font-mono text-slate-300">
                  {uploadPreview.parsedRows.length} valid row(s) parsed
                  {uploadPreview.skippedCount > 0 ? ` · ${uploadPreview.skippedCount} skipped` : ''}
                  {' · '}
                  {new Set(uploadPreview.parsedRows.map((r) => r.fgCode)).size} FG model(s)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadPreview(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* 1. Strict Unique SFG Code Validation */}
              {!uploadPreview.validation.ok ? (
                <div className="bg-red-50 border border-red-300 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-red-900">
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                    <span>
                      Upload Blocked · Duplicate or Conflicting SFG Codes Found (
                      {uploadPreview.validation.conflictingCodes.join(', ')})
                    </span>
                  </div>
                  <p className="text-xs text-red-800">
                    Same SFG code is not allowed — every Pressed SFG and Polished SFG must have a
                    distinct SFG code. Fix the codes in Excel and upload again:
                  </p>
                  <ul className="list-disc pl-5 text-xs text-red-900 space-y-1 max-h-40 overflow-y-auto font-mono">
                    {uploadPreview.validation.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    <strong>Unique SFG Code Check Passed:</strong> All Pressed &amp; Polished SFG
                    codes are unique and valid.
                  </span>
                </div>
              )}

              {/* 2. RM Discrepancy Alert vs Old FG Master BOM */}
              {uploadPreview.discrepancies.length > 0 ? (
                <div className="border border-amber-300 rounded-md overflow-hidden">
                  <div className="px-3.5 py-2 bg-amber-100/80 border-b border-amber-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        RM Discrepancies Found vs Old FG Master BOM (
                        {uploadPreview.discrepancies.length})
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-amber-900">
                      Review before importing
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-60">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-amber-50 border-b border-amber-200 text-[10px] font-semibold text-amber-900 uppercase">
                          <th className="py-1.5 px-3">FG Code</th>
                          <th className="py-1.5 px-3">RM Code &amp; Description</th>
                          <th className="py-1.5 px-3">Issue</th>
                          <th className="py-1.5 px-3 text-right">Old FG BOM</th>
                          <th className="py-1.5 px-3 text-right">Uploaded SFG BOM</th>
                          <th className="py-1.5 px-3 text-right">Diff</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-200/60">
                        {uploadPreview.discrepancies.map((d) => (
                          <tr key={d.id} className="bg-white">
                            <td className="py-1.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {d.fgCode}
                            </td>
                            <td className="py-1.5 px-3">
                              <span className="font-mono font-semibold text-slate-900">
                                {d.rmCode}
                              </span>{' '}
                              <span className="text-slate-600">{d.rmDescription}</span>
                            </td>
                            <td className="py-1.5 px-3 whitespace-nowrap">
                              <span
                                className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded ${
                                  d.severity === 'critical'
                                    ? 'bg-red-100 text-red-800'
                                    : d.severity === 'warning'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {d.kind === 'QTY_MISMATCH'
                                  ? 'QTY MISMATCH'
                                  : d.kind === 'UOM_MISMATCH'
                                    ? 'UOM MISMATCH'
                                    : d.kind === 'RM_NOT_IN_OLD_BOM'
                                      ? 'RM NOT IN OLD BOM'
                                      : 'NO OLD FG BOM'}
                              </span>
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {typeof d.oldBomQty === 'number'
                                ? `${formatNumber(d.oldBomQty)} ${d.oldBomUnit || ''}`
                                : '—'}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {typeof d.sfgBomQty === 'number'
                                ? `${formatNumber(d.sfgBomQty)} ${d.sfgBomUnit || ''}`
                                : '—'}
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                              {typeof d.deltaQty === 'number' ? (
                                <span className={d.deltaQty > 0 ? 'text-red-700' : 'text-amber-800'}>
                                  {d.deltaQty > 0
                                    ? `+${formatNumber(d.deltaQty)}`
                                    : formatNumber(d.deltaQty)}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    <strong>Zero RM Discrepancies:</strong> Every RM quantity and UOM in the
                    uploaded SFG BOM matches the existing FG Master BOM (CS03).
                  </span>
                </div>
              )}

              {/* 3. Preview Sample Rows */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                  Preview ({Math.min(uploadPreview.parsedRows.length, 15)} of{' '}
                  {uploadPreview.parsedRows.length} rows)
                </div>
                <div className="overflow-x-auto max-h-48">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
                        <th className="py-1.5 px-2.5">FG</th>
                        <th className="py-1.5 px-2.5">Polished SFG</th>
                        <th className="py-1.5 px-2.5 text-right">Pol Qty</th>
                        <th className="py-1.5 px-2.5">Pressed SFG / Direct RM</th>
                        <th className="py-1.5 px-2.5 text-right">Qty</th>
                        <th className="py-1.5 px-2.5">Circle RM</th>
                        <th className="py-1.5 px-2.5 text-right">RM Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono">
                      {uploadPreview.parsedRows.slice(0, 15).map((r, i) => (
                        <tr key={i}>
                          <td className="py-1 px-2.5 font-semibold text-slate-900">{r.fgCode}</td>
                          <td className="py-1 px-2.5 text-violet-800">{r.polishedSfgCode}</td>
                          <td className="py-1 px-2.5 text-right">
                            {formatNumber(r.polishedQtyPerPiece)} {r.polishedUnit}
                          </td>
                          <td className="py-1 px-2.5 text-sky-800">{r.pressedSfgCode}</td>
                          <td className="py-1 px-2.5 text-right">
                            {formatNumber(r.pressedQtyPerPiece)} {r.pressedUnit}
                          </td>
                          <td className="py-1 px-2.5 text-amber-900">{r.rmCode || '—'}</td>
                          <td className="py-1 px-2.5 text-right">
                            {r.rmCode && r.rmQtyPerPiece
                              ? `${formatNumber(r.rmQtyPerPiece)} ${r.rmUnit || 'Kg'}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={uploadPreview.syncToMasterBom}
                  onChange={(e) =>
                    setUploadPreview((prev) =>
                      prev ? { ...prev, syncToMasterBom: e.target.checked } : null
                    )
                  }
                  className="rounded border-slate-300 text-violet-700"
                />
                <span>
                  Sync matching RM consumption changes to <strong>Master BOM (CS03)</strong>
                </span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUploadPreview(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmExcelImport}
                  disabled={!uploadPreview.validation.ok}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-red-300 disabled:text-red-950/60 disabled:cursor-not-allowed rounded-md whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploadPreview.validation.ok
                      ? `Confirm & Import ${uploadPreview.parsedRows.length} Row(s)`
                      : 'Blocked (Duplicate SFG Codes)'}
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
