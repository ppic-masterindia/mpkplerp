import assert from 'node:assert/strict';
import test from 'node:test';
import type { SfgBomItem } from '../src/types/inventory';
import {
  resolveSharedSfgDescriptions,
  validateUniqueSfgCodes,
} from '../src/utils/sfgBom';

const existingItem = (overrides: Partial<SfgBomItem>): SfgBomItem =>
  ({
    id: 'existing',
    fgMaterialId: 'FG-1',
    fgCode: 'FG-1',
    fgDescription: 'FG 1',
    polishedSfgMaterialId: 'POL-1',
    polishedSfgCode: 'SF-POL-1',
    polishedSfgDescription: 'Polished 1',
    polishedQtyPerPiece: 1,
    polishedUnit: 'Nos',
    pressedSfgMaterialId: 'PRS-1',
    pressedSfgCode: 'SF-PRS-1',
    pressedSfgDescription: 'Pressed 1',
    pressedQtyPerPiece: 1,
    pressedUnit: 'Nos',
    rmMaterialId: 'RM-1',
    rmCode: 'RM-1',
    rmDescription: 'RM 1',
    rmQtyPerPiece: 1,
    rmUnit: 'Kg',
    updatedBy: 'Test',
    updatedAt: '2026-01-01',
    ...overrides,
  }) as SfgBomItem;

test('allows the same polished SFG code for multiple FG BOMs', () => {
  const existing = existingItem({});
  const result = validateUniqueSfgCodes(
    [
      {
        fgCode: 'FG-2',
        fgDescription: 'FG 2',
        polishedSfgCode: 'SF-POL-1',
        polishedSfgDescription: 'Polished 1',
        polishedQtyPerPiece: 1,
        polishedUnit: 'Nos',
        pressedSfgCode: 'SF-PRS-2',
        pressedSfgDescription: 'Pressed 2',
        pressedQtyPerPiece: 1,
        pressedUnit: 'Nos',
        rmCode: 'RM-2',
        rmDescription: 'RM 2',
        rmQtyPerPiece: 1,
        rmUnit: 'Kg',
      },
    ],
    [existing],
    { mode: 'add_new' }
  );

  assert.equal(result.ok, true);
});

test('allows the same pressed SFG code across different FG and polished mappings', () => {
  const existing = existingItem({});
  const result = validateUniqueSfgCodes(
    [
      {
        fgCode: 'FG-2',
        fgDescription: 'FG 2',
        polishedSfgCode: 'SF-POL-2',
        polishedSfgDescription: 'Polished 2',
        polishedQtyPerPiece: 1,
        polishedUnit: 'Nos',
        pressedSfgCode: 'SF-PRS-1',
        pressedSfgDescription: 'Pressed 1',
        pressedQtyPerPiece: 1,
        pressedUnit: 'Nos',
        rmCode: 'RM-2',
        rmDescription: 'RM 2',
        rmQtyPerPiece: 1,
        rmUnit: 'Kg',
      },
    ],
    [existing],
    { mode: 'upsert' }
  );

  assert.equal(result.ok, true);
});

test('still rejects a code switching from Polished to Pressed role', () => {
  const existing = existingItem({});
  const result = validateUniqueSfgCodes(
    [
      {
        fgCode: 'FG-2',
        fgDescription: 'FG 2',
        polishedSfgCode: 'SF-POL-2',
        polishedSfgDescription: 'Polished 2',
        polishedQtyPerPiece: 1,
        polishedUnit: 'Nos',
        pressedSfgCode: 'SF-POL-1',
        pressedSfgDescription: 'Shared code',
        pressedQtyPerPiece: 1,
        pressedUnit: 'Nos',
        rmCode: 'RM-2',
        rmDescription: 'RM 2',
        rmQtyPerPiece: 1,
        rmUnit: 'Kg',
      },
    ],
    [existing]
  );

  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /already used as a Polished SFG code/);
});

test('applies one existing description to the same SFG code across FG BOMs', () => {
  const existing = existingItem({});
  const resolved = resolveSharedSfgDescriptions(
    [
      {
        fgCode: 'FG-2',
        fgDescription: 'FG 2',
        polishedSfgCode: 'SF-POL-1',
        polishedSfgDescription: 'Different polished description',
        polishedQtyPerPiece: 1,
        polishedUnit: 'Nos',
        pressedSfgCode: 'SF-PRS-1',
        pressedSfgDescription: 'Different pressed description',
        pressedQtyPerPiece: 1,
        pressedUnit: 'Nos',
        rmCode: 'RM-2',
        rmDescription: 'RM 2',
        rmQtyPerPiece: 1,
        rmUnit: 'Kg',
      },
    ],
    [existing]
  );

  assert.equal(resolved[0].polishedSfgDescription, 'Polished 1');
  assert.equal(resolved[0].pressedSfgDescription, 'Pressed 1');
});
