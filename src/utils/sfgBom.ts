import {
  BomItem,
  RawMaterial,
  SfgBomItem,
  SfgConfirmation,
  SfgProductionStage,
  UnitType,
} from '../types/inventory';

/**
 * Cookware Multi-Stage Production Flow:
 *   Circle (RM)  --->  Pressed Lid/Body (Pressed SFG)  --->  Polished Lid/Body (Polished SFG)  --->  Final FG
 *
 * A row in the 14-column SFG BOM table either:
 *   1. Defines a Pressed SFG produced from a Circle/RM (when `rmCode` is non-empty, e.g. SF103 <- SC326), OR
 *   2. Defines a direct RM consumed alongside the Pressed SFG at the Polishing/Brazing stage
 *      (when `rmCode` is empty, e.g. SC611 / CC207 consumed directly to make Polished SFG SF009).
 */
export function isPressedSfgRow(row: Pick<SfgBomItem, 'rmCode'>): boolean {
  return Boolean(row.rmCode && row.rmCode.trim().length > 0);
}

export function hasExplicitSfgMaster(
  sfgBomItems: SfgBomItem[],
  materials: RawMaterial[]
): boolean {
  return (
    sfgBomItems.length > 0 ||
    materials.some((m) => m.materialCategory === 'SFG')
  );
}

export function getSfgBomRowsForFg(
  sfgBomItems: SfgBomItem[],
  fgCode: string,
  fgMaterialId?: string
): SfgBomItem[] {
  const targetCode = fgCode.trim().toUpperCase();
  if (!targetCode && !fgMaterialId) return [];
  return sfgBomItems.filter(
    (row) =>
      (fgMaterialId && row.fgMaterialId === fgMaterialId) ||
      row.fgCode.trim().toUpperCase() === targetCode
  );
}

export interface PressedSfgRmInput {
  rmMaterialId?: string;
  rmCode: string;
  rmDescription: string;
  qtyPerPressed: number;
  unit: UnitType;
}

export interface PressedSfgRecipe {
  pressedSfgMaterialId: string;
  pressedSfgCode: string;
  pressedSfgDescription: string;
  unit: UnitType;
  /** Total Pressed SFG quantity required per 1 Final FG unit */
  qtyPerFg: number;
  /** Polished SFG codes that consume this Pressed SFG */
  usedInPolishedCodes: string[];
  /** Circle / Raw Material inputs required per 1 Pressed SFG unit */
  rmInputs: PressedSfgRmInput[];
}

export interface PolishedSfgInput {
  materialId?: string;
  code: string;
  description: string;
  qtyPerPolished: number;
  unit: UnitType;
  inputKind: 'PRESSED_SFG' | 'DIRECT_RM';
}

export interface PolishedSfgRecipe {
  polishedSfgMaterialId: string;
  polishedSfgCode: string;
  polishedSfgDescription: string;
  unit: UnitType;
  /** Polished SFG quantity required per 1 Final FG unit */
  qtyPerFg: number;
  /** Pressed SFG + any Direct Polishing RMs required per 1 Polished SFG unit */
  inputs: PolishedSfgInput[];
}

/**
 * Extract Stage 1 (Circle RM -> Pressed SFG) recipes for a specific FG's SFG BOM rows.
 */
export function getPressedSfgRecipesForFg(rows: SfgBomItem[]): PressedSfgRecipe[] {
  const recipeMap = new Map<
    string,
    PressedSfgRecipe & {
      polishedContributionByKey: Map<string, number>;
      rmInputMap: Map<string, PressedSfgRmInput>;
    }
  >();

  for (const row of rows) {
    if (!isPressedSfgRow(row)) continue;
    const pressedKey = row.pressedSfgCode.trim().toUpperCase();
    const polishedKey = row.polishedSfgCode.trim().toUpperCase();
    const rmKey = (row.rmCode || '').trim().toUpperCase();
    if (!pressedKey || !rmKey) continue;

    let entry = recipeMap.get(pressedKey);
    if (!entry) {
      entry = {
        pressedSfgMaterialId: row.pressedSfgMaterialId,
        pressedSfgCode: row.pressedSfgCode.trim().toUpperCase(),
        pressedSfgDescription: row.pressedSfgDescription.trim(),
        unit: row.pressedUnit,
        qtyPerFg: 0,
        usedInPolishedCodes: [],
        rmInputs: [],
        polishedContributionByKey: new Map<string, number>(),
        rmInputMap: new Map<string, PressedSfgRmInput>(),
      };
      recipeMap.set(pressedKey, entry);
    }

    if (polishedKey && !entry.polishedContributionByKey.has(polishedKey)) {
      const contrib = Number((row.polishedQtyPerPiece * row.pressedQtyPerPiece).toFixed(4));
      entry.polishedContributionByKey.set(polishedKey, contrib);
      entry.usedInPolishedCodes.push(polishedKey);
    }

    if (!entry.rmInputMap.has(rmKey)) {
      entry.rmInputMap.set(rmKey, {
        rmMaterialId: row.rmMaterialId,
        rmCode: rmKey,
        rmDescription: (row.rmDescription || '').trim() || rmKey,
        qtyPerPressed: Number((row.rmQtyPerPiece || 0).toFixed(4)),
        unit: row.rmUnit || 'Kg',
      });
    }
  }

  return Array.from(recipeMap.values()).map((entry) => {
    let totalQtyPerFg = 0;
    entry.polishedContributionByKey.forEach((v) => {
      totalQtyPerFg += v;
    });
    return {
      pressedSfgMaterialId: entry.pressedSfgMaterialId,
      pressedSfgCode: entry.pressedSfgCode,
      pressedSfgDescription: entry.pressedSfgDescription,
      unit: entry.unit,
      qtyPerFg: Number(totalQtyPerFg.toFixed(4)),
      usedInPolishedCodes: entry.usedInPolishedCodes,
      rmInputs: Array.from(entry.rmInputMap.values()),
    };
  });
}

/**
 * Extract Stage 2 (Pressed SFG + Direct Polishing RMs -> Polished SFG) recipes for a specific FG's SFG BOM rows.
 */
export function getPolishedSfgRecipesForFg(rows: SfgBomItem[]): PolishedSfgRecipe[] {
  const recipeMap = new Map<
    string,
    PolishedSfgRecipe & { inputMap: Map<string, PolishedSfgInput> }
  >();

  for (const row of rows) {
    const polishedKey = row.polishedSfgCode.trim().toUpperCase();
    const inputCode = row.pressedSfgCode.trim().toUpperCase();
    if (!polishedKey || !inputCode) continue;

    let entry = recipeMap.get(polishedKey);
    if (!entry) {
      entry = {
        polishedSfgMaterialId: row.polishedSfgMaterialId,
        polishedSfgCode: polishedKey,
        polishedSfgDescription: row.polishedSfgDescription.trim(),
        unit: row.polishedUnit,
        qtyPerFg: Number(row.polishedQtyPerPiece.toFixed(4)),
        inputs: [],
        inputMap: new Map<string, PolishedSfgInput>(),
      };
      recipeMap.set(polishedKey, entry);
    }

    if (!entry.inputMap.has(inputCode)) {
      entry.inputMap.set(inputCode, {
        materialId: row.pressedSfgMaterialId,
        code: inputCode,
        description: row.pressedSfgDescription.trim() || inputCode,
        qtyPerPolished: Number(row.pressedQtyPerPiece.toFixed(4)),
        unit: row.pressedUnit,
        inputKind: isPressedSfgRow(row) ? 'PRESSED_SFG' : 'DIRECT_RM',
      });
    }
  }

  return Array.from(recipeMap.values()).map((entry) => ({
    polishedSfgMaterialId: entry.polishedSfgMaterialId,
    polishedSfgCode: entry.polishedSfgCode,
    polishedSfgDescription: entry.polishedSfgDescription,
    unit: entry.unit,
    qtyPerFg: entry.qtyPerFg,
    inputs: Array.from(entry.inputMap.values()),
  }));
}

/**
 * Returns the uppercase set of all Raw Material (and Pressed SFG) codes consumed inside the
 * SFG stages so Final FG Entry excludes them and consumes the Polished SFGs instead —
 * strictly preventing double consumption.
 */
export function getSfgReplacedRmCodesForFg(rows: SfgBomItem[]): Set<string> {
  const replaced = new Set<string>();
  for (const row of rows) {
    if (isPressedSfgRow(row)) {
      const rm = (row.rmCode || '').trim().toUpperCase();
      if (rm) replaced.add(rm);
      const pressed = row.pressedSfgCode.trim().toUpperCase();
      if (pressed) replaced.add(pressed);
    } else {
      const directRm = row.pressedSfgCode.trim().toUpperCase();
      if (directRm) replaced.add(directRm);
    }
  }
  return replaced;
}

/**
 * Compute cumulative confirmed yield & scrap per (stage, sfgCode) for a Production Order.
 */
export function computeSfgProgressForOrder(
  productionOrderId: string,
  sfgConfirmations: SfgConfirmation[]
): Map<string, { yieldQty: number; scrapQty: number }> {
  const map = new Map<string, { yieldQty: number; scrapQty: number }>();
  for (const conf of sfgConfirmations) {
    if (conf.productionOrderId !== productionOrderId) continue;
    const key = `${conf.stage}:${conf.sfgCode.trim().toUpperCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.yieldQty = Number((existing.yieldQty + conf.yieldQty).toFixed(4));
      existing.scrapQty = Number((existing.scrapQty + conf.scrapQty).toFixed(4));
    } else {
      map.set(key, {
        yieldQty: Number(conf.yieldQty.toFixed(4)),
        scrapQty: Number(conf.scrapQty.toFixed(4)),
      });
    }
  }
  return map;
}

export function getSfgProgressKey(stage: SfgProductionStage, sfgCode: string): string {
  return `${stage}:${sfgCode.trim().toUpperCase()}`;
}

export interface SfgBomRowLike {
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

export interface SfgCodeValidationResult {
  ok: boolean;
  errors: string[];
  conflictingCodes: string[];
}

/**
 * Enforces strict SFG code uniqueness across the entire SFG BOM master:
 * - A Polished SFG code cannot be identical to any Pressed SFG code.
 * - Each Polished SFG code belongs exclusively to a single FG (it may repeat across multiple
 *   Stage-2 input rows under that same FG, e.g. SF009 <- SF403 + SC611 + CC207).
 * - Each Pressed SFG code belongs exclusively to a single (FG, Polished SFG).
 * - In 'add_new' mode (Upload New SFG BOM), any SFG code that already exists in the master
 *   is strictly blocked.
 */
export function validateUniqueSfgCodes(
  incomingRows: SfgBomRowLike[],
  existingItems: SfgBomItem[],
  options?: { editingId?: string; mode?: 'add_new' | 'upsert' }
): SfgCodeValidationResult {
  const mode = options?.mode ?? 'upsert';
  const editingId = options?.editingId;
  const errors: string[] = [];
  const conflictSet = new Set<string>();

  const existingFiltered = editingId
    ? existingItems.filter((item) => item.id !== editingId)
    : existingItems;

  const existingPolishedOwner = new Map<string, string>(); // polishedCode -> fgCode
  const existingPressedOwner = new Map<string, string>(); // pressedCode -> `${fgCode}|${polishedCode}`
  const existingAllSfgCodes = new Set<string>();

  for (const item of existingFiltered) {
    const fg = item.fgCode.trim().toUpperCase();
    const pol = item.polishedSfgCode.trim().toUpperCase();
    const prs = item.pressedSfgCode.trim().toUpperCase();
    if (pol) {
      existingPolishedOwner.set(pol, fg);
      existingAllSfgCodes.add(pol);
    }
    if (isPressedSfgRow(item) && prs) {
      existingPressedOwner.set(prs, `${fg}|${pol}`);
      existingAllSfgCodes.add(prs);
    }
  }

  const batchPolishedOwner = new Map<string, string>();
  const batchPressedOwner = new Map<string, string>();
  const batchPolishedCodes = new Set<string>();
  const batchPressedCodes = new Set<string>();
  const seenExactRows = new Set<string>();

  for (let i = 0; i < incomingRows.length; i += 1) {
    const row = incomingRows[i];
    const rowNum = i + 1;
    const fg = row.fgCode.trim().toUpperCase();
    const pol = row.polishedSfgCode.trim().toUpperCase();
    const prs = row.pressedSfgCode.trim().toUpperCase();
    const rm = (row.rmCode || '').trim().toUpperCase();
    const hasRm = rm.length > 0;

    if (!fg || !pol || !prs) continue;

    if (pol === fg) {
      conflictSet.add(pol);
      errors.push(`Row ${rowNum}: Polished SFG code "${pol}" cannot match FG code "${fg}".`);
    }
    if (hasRm && prs === fg) {
      conflictSet.add(prs);
      errors.push(`Row ${rowNum}: Pressed SFG code "${prs}" cannot match FG code "${fg}".`);
    }
    if (pol === prs) {
      conflictSet.add(pol);
      errors.push(
        `Row ${rowNum}: Polished SFG code "${pol}" and Pressed SFG code "${prs}" cannot be the same.`
      );
    }
    if (hasRm && (rm === pol || rm === prs)) {
      conflictSet.add(rm);
      errors.push(`Row ${rowNum}: RM code "${rm}" cannot be the same as an SFG code.`);
    }

    const exactKey = `${fg}|${pol}|${prs}|${rm}`;
    if (seenExactRows.has(exactKey)) {
      conflictSet.add(pol);
      errors.push(
        `Row ${rowNum}: Duplicate mapping line (${fg} → ${pol} ← ${prs}${rm ? ` ← ${rm}` : ''}).`
      );
    }
    seenExactRows.add(exactKey);

    // Cross-role collision: Polished code used as Pressed code or vice versa
    if (existingPressedOwner.has(pol) || batchPressedCodes.has(pol)) {
      conflictSet.add(pol);
      errors.push(
        `Row ${rowNum}: SFG code "${pol}" is already used as a Pressed SFG code. All SFG codes must be different.`
      );
    }
    if (hasRm && (existingPolishedOwner.has(prs) || batchPolishedCodes.has(prs))) {
      conflictSet.add(prs);
      errors.push(
        `Row ${rowNum}: SFG code "${prs}" is already used as a Polished SFG code. All SFG codes must be different.`
      );
    }

    // Add-New mode blocks ANY already-registered SFG code in the master
    if (mode === 'add_new') {
      if (existingAllSfgCodes.has(pol)) {
        conflictSet.add(pol);
        errors.push(
          `Row ${rowNum}: Polished SFG code "${pol}" already exists in SFG BOM Master (FG ${existingPolishedOwner.get(pol) || 'existing'}). Same SFG code is not allowed.`
        );
      }
      if (hasRm && existingAllSfgCodes.has(prs)) {
        conflictSet.add(prs);
        errors.push(
          `Row ${rowNum}: Pressed SFG code "${prs}" already exists in SFG BOM Master. Same SFG code is not allowed.`
        );
      }
    }

    // Polished code must belong to a single FG
    const prevPolFg = batchPolishedOwner.get(pol) || existingPolishedOwner.get(pol);
    if (prevPolFg && prevPolFg !== fg) {
      conflictSet.add(pol);
      errors.push(
        `Row ${rowNum}: Polished SFG code "${pol}" is already assigned to FG "${prevPolFg}" and cannot be reused under FG "${fg}".`
      );
    } else {
      batchPolishedOwner.set(pol, fg);
    }
    batchPolishedCodes.add(pol);

    // Pressed SFG code must belong to a single (FG, Polished SFG)
    if (hasRm) {
      const ownerKey = `${fg}|${pol}`;
      const prevPrsOwner = batchPressedOwner.get(prs) || existingPressedOwner.get(prs);
      if (prevPrsOwner && prevPrsOwner !== ownerKey) {
        conflictSet.add(prs);
        const [ownerFg, ownerPol] = prevPrsOwner.split('|');
        errors.push(
          `Row ${rowNum}: Pressed SFG code "${prs}" is already used under ${ownerFg} → ${ownerPol} and cannot be reused under ${fg} → ${pol}.`
        );
      } else {
        batchPressedOwner.set(prs, ownerKey);
      }
      batchPressedCodes.add(prs);
    }
  }

  return {
    ok: errors.length === 0,
    errors: Array.from(new Set(errors)),
    conflictingCodes: Array.from(conflictSet),
  };
}

export type SfgBomDiscrepancyKind =
  | 'RM_NOT_IN_OLD_BOM'
  | 'QTY_MISMATCH'
  | 'UOM_MISMATCH'
  | 'NO_OLD_FG_BOM';

export interface SfgBomDiscrepancy {
  id: string;
  fgCode: string;
  fgDescription: string;
  rmCode: string;
  rmDescription: string;
  kind: SfgBomDiscrepancyKind;
  severity: 'critical' | 'warning' | 'info';
  oldBomQty?: number;
  oldBomUnit?: UnitType;
  sfgBomQty?: number;
  sfgBomUnit?: UnitType;
  deltaQty?: number;
  message: string;
}

/**
 * Aggregates effective RM qty per 1 Final FG across a set of SFG BOM rows for a single FG.
 */
export function aggregateEffectiveRmPerFgFromSfgRows(
  rowsForFg: SfgBomRowLike[]
): Map<string, { rmCode: string; rmDescription: string; qtyPerFg: number; unit: UnitType }> {
  const map = new Map<
    string,
    { rmCode: string; rmDescription: string; qtyPerFg: number; unit: UnitType }
  >();

  for (const row of rowsForFg) {
    const hasRm = Boolean(row.rmCode && row.rmCode.trim().length > 0);
    const code = (hasRm ? row.rmCode! : row.pressedSfgCode).trim().toUpperCase();
    const desc = (hasRm ? row.rmDescription || code : row.pressedSfgDescription || code).trim();
    const unit: UnitType = hasRm ? row.rmUnit || 'Kg' : row.pressedUnit;
    const effectiveQty = hasRm
      ? row.polishedQtyPerPiece * row.pressedQtyPerPiece * (row.rmQtyPerPiece || 0)
      : row.polishedQtyPerPiece * row.pressedQtyPerPiece;

    if (!code || effectiveQty <= 0) continue;
    const prev = map.get(code);
    if (prev) {
      prev.qtyPerFg = Number((prev.qtyPerFg + effectiveQty).toFixed(4));
    } else {
      map.set(code, {
        rmCode: code,
        rmDescription: desc,
        qtyPerFg: Number(effectiveQty.toFixed(4)),
        unit,
      });
    }
  }

  return map;
}

/**
 * Compares uploaded SFG BOM rows against the existing FG Master BOM (store.bomItems)
 * and alerts every RM discrepancy (missing RM in old FG BOM, quantity mismatch, UOM mismatch).
 */
export function compareSfgBomWithMasterBom(
  incomingRows: SfgBomRowLike[],
  masterBomItems: BomItem[]
): SfgBomDiscrepancy[] {
  const discrepancies: SfgBomDiscrepancy[] = [];
  const rowsByFg = new Map<string, SfgBomRowLike[]>();

  for (const row of incomingRows) {
    const fg = row.fgCode.trim().toUpperCase();
    if (!fg) continue;
    const list = rowsByFg.get(fg) || [];
    list.push(row);
    rowsByFg.set(fg, list);
  }

  for (const [fgCode, rows] of rowsByFg.entries()) {
    const fgDesc = rows[0]?.fgDescription || fgCode;
    const oldFgBomLines = masterBomItems.filter(
      (b) => b.fgCode.trim().toUpperCase() === fgCode
    );

    if (oldFgBomLines.length === 0) {
      discrepancies.push({
        id: `NO-OLD-${fgCode}`,
        fgCode,
        fgDescription: fgDesc,
        rmCode: '—',
        rmDescription: 'No existing FG Master BOM found',
        kind: 'NO_OLD_FG_BOM',
        severity: 'info',
        message: `FG ${fgCode} has no prior Master BOM (CS03) lines to compare against.`,
      });
      continue;
    }

    const oldBomByRm = new Map<string, BomItem>();
    oldFgBomLines.forEach((b) => oldBomByRm.set(b.rmCode.trim().toUpperCase(), b));

    const sfgRmMap = aggregateEffectiveRmPerFgFromSfgRows(rows);

    for (const [rmCode, sfgInfo] of sfgRmMap.entries()) {
      const oldLine = oldBomByRm.get(rmCode);
      if (!oldLine) {
        discrepancies.push({
          id: `MISS-${fgCode}-${rmCode}`,
          fgCode,
          fgDescription: fgDesc,
          rmCode,
          rmDescription: sfgInfo.rmDescription,
          kind: 'RM_NOT_IN_OLD_BOM',
          severity: 'warning',
          sfgBomQty: sfgInfo.qtyPerFg,
          sfgBomUnit: sfgInfo.unit,
          message: `RM ${rmCode} (${sfgInfo.qtyPerFg} ${sfgInfo.unit}/FG) in SFG BOM is not listed in the old FG Master BOM for ${fgCode}.`,
        });
        continue;
      }

      const diff = Number((sfgInfo.qtyPerFg - oldLine.qtyPerUnit).toFixed(4));
      if (Math.abs(diff) > 0.0005) {
        discrepancies.push({
          id: `QTY-${fgCode}-${rmCode}`,
          fgCode,
          fgDescription: fgDesc,
          rmCode,
          rmDescription: oldLine.rmDescription || sfgInfo.rmDescription,
          kind: 'QTY_MISMATCH',
          severity: 'critical',
          oldBomQty: oldLine.qtyPerUnit,
          oldBomUnit: oldLine.uom,
          sfgBomQty: sfgInfo.qtyPerFg,
          sfgBomUnit: sfgInfo.unit,
          deltaQty: diff,
          message: `RM ${rmCode} qty differs for ${fgCode}: Old FG BOM = ${oldLine.qtyPerUnit} ${oldLine.uom}, Uploaded SFG BOM = ${sfgInfo.qtyPerFg} ${sfgInfo.unit} (${diff > 0 ? '+' : ''}${diff}).`,
        });
      }

      if (sfgInfo.unit.toLowerCase() !== oldLine.uom.toLowerCase()) {
        discrepancies.push({
          id: `UOM-${fgCode}-${rmCode}`,
          fgCode,
          fgDescription: fgDesc,
          rmCode,
          rmDescription: oldLine.rmDescription || sfgInfo.rmDescription,
          kind: 'UOM_MISMATCH',
          severity: 'critical',
          oldBomQty: oldLine.qtyPerUnit,
          oldBomUnit: oldLine.uom,
          sfgBomQty: sfgInfo.qtyPerFg,
          sfgBomUnit: sfgInfo.unit,
          message: `RM ${rmCode} UOM differs for ${fgCode}: Old FG BOM = ${oldLine.uom}, Uploaded SFG BOM = ${sfgInfo.unit}.`,
        });
      }
    }
  }

  return discrepancies;
}

/**
 * Interconnect Direction 1: Master BOM (CS03) -> SFG BOM (CS12)
 * When RM consumption qty, UOM, or description changes in Master BOM for an (fgCode, rmCode),
 * automatically update matching SFG BOM rows so both BOMs stay interconnected.
 */
export function syncMasterBomChangeToSfgBom(params: {
  fgCode: string;
  rmCode: string;
  newQtyPerUnit: number;
  newUom: UnitType;
  newRmDescription?: string;
  sfgBomItems: SfgBomItem[];
  userName: string;
  now: string;
}): { nextSfgBomItems: SfgBomItem[]; updatedCount: number } {
  const targetFg = params.fgCode.trim().toUpperCase();
  const targetRm = params.rmCode.trim().toUpperCase();
  if (!targetFg || !targetRm || params.sfgBomItems.length === 0) {
    return { nextSfgBomItems: params.sfgBomItems, updatedCount: 0 };
  }

  // Locate matching rows for this (fgCode, rmCode)
  const matchingIndices: number[] = [];
  let currentTotalEffective = 0;

  params.sfgBomItems.forEach((row, idx) => {
    if (row.fgCode.trim().toUpperCase() !== targetFg) return;
    if (isPressedSfgRow(row)) {
      if ((row.rmCode || '').trim().toUpperCase() === targetRm) {
        matchingIndices.push(idx);
        currentTotalEffective +=
          row.polishedQtyPerPiece * row.pressedQtyPerPiece * (row.rmQtyPerPiece || 0);
      }
    } else if (row.pressedSfgCode.trim().toUpperCase() === targetRm) {
      matchingIndices.push(idx);
      currentTotalEffective += row.polishedQtyPerPiece * row.pressedQtyPerPiece;
    }
  });

  if (matchingIndices.length === 0) {
    return { nextSfgBomItems: params.sfgBomItems, updatedCount: 0 };
  }

  const nextSfgBomItems = [...params.sfgBomItems];
  const scaleRatio =
    matchingIndices.length > 1 && currentTotalEffective > 0
      ? params.newQtyPerUnit / currentTotalEffective
      : 1;

  let updatedCount = 0;
  for (const idx of matchingIndices) {
    const row = nextSfgBomItems[idx];
    if (isPressedSfgRow(row)) {
      const denom = Math.max(0.0001, row.polishedQtyPerPiece * row.pressedQtyPerPiece);
      const nextRmQty =
        matchingIndices.length === 1
          ? Number((params.newQtyPerUnit / denom).toFixed(4))
          : Number(((row.rmQtyPerPiece || 0) * scaleRatio).toFixed(4));
      nextSfgBomItems[idx] = {
        ...row,
        rmQtyPerPiece: nextRmQty,
        rmUnit: params.newUom,
        ...(params.newRmDescription ? { rmDescription: params.newRmDescription } : {}),
        updatedBy: params.userName,
        updatedAt: params.now,
      };
      updatedCount += 1;
    } else {
      const denom = Math.max(0.0001, row.polishedQtyPerPiece);
      const nextPressedQty =
        matchingIndices.length === 1
          ? Number((params.newQtyPerUnit / denom).toFixed(4))
          : Number((row.pressedQtyPerPiece * scaleRatio).toFixed(4));
      nextSfgBomItems[idx] = {
        ...row,
        pressedQtyPerPiece: nextPressedQty,
        pressedUnit: params.newUom,
        ...(params.newRmDescription ? { pressedSfgDescription: params.newRmDescription } : {}),
        updatedBy: params.userName,
        updatedAt: params.now,
      };
      updatedCount += 1;
    }
  }

  return { nextSfgBomItems, updatedCount };
}

/**
 * Interconnect Direction 2: SFG BOM (CS12) -> Master BOM (CS03)
 * When SFG BOM RM consumption changes for an FG, automatically update matching
 * (fgCode, rmCode) lines in Master BOM so both BOMs stay interconnected.
 */
export function syncSfgBomChangesToMasterBom(params: {
  affectedFgCodes: string[];
  sfgBomItems: SfgBomItem[];
  masterBomItems: BomItem[];
  userName: string;
  now: string;
}): { nextBomItems: BomItem[]; updatedCount: number } {
  if (params.affectedFgCodes.length === 0 || params.masterBomItems.length === 0) {
    return { nextBomItems: params.masterBomItems, updatedCount: 0 };
  }

  const fgSet = new Set(params.affectedFgCodes.map((c) => c.trim().toUpperCase()).filter(Boolean));
  const effectiveByFg = new Map<
    string,
    Map<string, { rmCode: string; rmDescription: string; qtyPerFg: number; unit: UnitType }>
  >();

  for (const fg of fgSet) {
    const fgRows = params.sfgBomItems.filter(
      (r) => r.fgCode.trim().toUpperCase() === fg
    );
    if (fgRows.length > 0) {
      effectiveByFg.set(fg, aggregateEffectiveRmPerFgFromSfgRows(fgRows));
    }
  }

  let updatedCount = 0;
  const nextBomItems = params.masterBomItems.map((b) => {
    const fgKey = b.fgCode.trim().toUpperCase();
    const rmMap = effectiveByFg.get(fgKey);
    if (!rmMap) return b;
    const match = rmMap.get(b.rmCode.trim().toUpperCase());
    if (!match) return b;
    const qtyDiff = Math.abs(b.qtyPerUnit - match.qtyPerFg);
    if (qtyDiff <= 0.0001 && b.uom === match.unit) return b;
    updatedCount += 1;
    return {
      ...b,
      qtyPerUnit: match.qtyPerFg,
      uom: match.unit,
      updatedBy: params.userName,
      updatedAt: params.now,
    };
  });

  return { nextBomItems, updatedCount };
}
