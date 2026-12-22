import assert from 'node:assert/strict';
import test from 'node:test';

const XLSX = await import('xlsx');

function workbookBytes(
  workbook: import('xlsx').WorkBook,
  bookType: 'xlsx' | 'xls' = 'xlsx'
): Buffer {
  return Buffer.from(XLSX.write(workbook, { bookType, type: 'buffer' }));
}

test('raw-material stock and price imports parse valid XLSX and legacy XLS workbooks', () => {
  const stockBook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    stockBook,
    XLSX.utils.aoa_to_sheet([
      ['RM/FG Code', 'Description', 'Category (RM/FG)', 'Unit', 'MSL (Min Stock)', 'Unit Price (INR)'],
      ['RM-AL-001', 'Aluminum Coil', 'RM', 'Kg', 10, 125.5],
    ]),
    'Stock'
  );
  const stockBuffer = workbookBytes(stockBook);
  const stockRead = XLSX.read(stockBuffer, { type: 'buffer' });
  const stockRows = XLSX.utils.sheet_to_json<Array<string | number>>(
    stockRead.Sheets.Stock,
    { header: 1, defval: '' }
  );
  assert.deepEqual(stockRows[1], ['RM-AL-001', 'Aluminum Coil', 'RM', 'Kg', 10, 125.5]);

  const priceBook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    priceBook,
    XLSX.utils.aoa_to_sheet([
      ['RM Code', 'Description', 'Unit', 'Unit Price (INR)'],
      ['RM-AL-001', 'Aluminum Coil', 'Kg', 130.25],
    ]),
    'Price Sheet'
  );
  const legacyXls = XLSX.read(workbookBytes(priceBook, 'xls'), { type: 'buffer' });
  const priceRows = XLSX.utils.sheet_to_json<Array<string | number>>(
    legacyXls.Sheets['Price Sheet'],
    { header: 1, defval: '' }
  );
  assert.deepEqual(priceRows[1], ['RM-AL-001', 'Aluminum Coil', 'Kg', 130.25]);
});

test('BOM imports retain expected named columns and numeric quantities', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      {
        FG_Code: 'FG-001',
        FG_Description: 'Finished Good',
        RM_Code: 'RM-AL-001',
        RM_Description: 'Aluminum Coil',
        Qty: 0.5,
        UOM: 'Kg',
      },
    ]),
    'BOM'
  );
  const imported = XLSX.read(workbookBytes(workbook), { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(imported.Sheets.BOM, {
    defval: '',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].FG_Code, 'FG-001');
  assert.equal(rows[0].RM_Code, 'RM-AL-001');
  assert.equal(rows[0].Qty, 0.5);
});

test('SFG BOM imports retain the 14-column template layout', () => {
  const values = [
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
  const row = [
    'FG-001',
    'Finished Good',
    'SFG-P-001',
    'Polished part',
    1,
    'Nos',
    'SFG-PR-001',
    'Pressed part',
    2,
    'Nos',
    'RM-AL-001',
    'Aluminum Coil',
    0.5,
    'Kg',
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([values, row]), 'SFG BOM');
  const imported = XLSX.read(workbookBytes(workbook), { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(imported.Sheets['SFG BOM'], {
    header: 1,
    raw: true,
    defval: '',
  });
  assert.equal(rows[0].length, 14);
  assert.equal(rows[1].length, 14);
  assert.deepEqual(rows[1], row);
});

test('inventory and purchase report exports preserve worksheets, values, and currency formatting', () => {
  const workbook = XLSX.utils.book_new();
  const inventory = XLSX.utils.aoa_to_sheet([
    ['RM/FG Code', 'Unrestricted Stock', 'Unit Price (INR)'],
    ['RM-AL-001', 4, 125.5],
  ]);
  const currencyCell = inventory[XLSX.utils.encode_cell({ r: 1, c: 2 })];
  assert.ok(currencyCell);
  currencyCell.z = '"₹"#,##0.00';
  XLSX.utils.book_append_sheet(workbook, inventory, 'Inventory');
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ['PO Number', 'Quantity', 'Unit Price (INR)', 'Total Value (INR)'],
      ['PO-001', 4, 125.5, 502],
    ]),
    'Purchase'
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{ FG_Code: 'FG-001', RM_Code: 'RM-AL-001', Qty: 0.5, UOM: 'Kg' }]),
    'BOM Template'
  );

  const exported = XLSX.read(workbookBytes(workbook), { type: 'buffer', cellNF: true });
  assert.deepEqual(exported.SheetNames, ['Inventory', 'Purchase', 'BOM Template']);
  assert.equal(exported.Sheets.Inventory.C2.v, 125.5);
  assert.equal(exported.Sheets.Inventory.C2.z, '"₹"#,##0.00');
  assert.equal(exported.Sheets.Purchase.D2.v, 502);
  assert.equal(
    XLSX.utils.sheet_to_json<Record<string, unknown>>(exported.Sheets['BOM Template'])[0].Qty,
    0.5
  );
});

test('malformed ZIP-based spreadsheet files are rejected', () => {
  assert.throws(() => XLSX.read(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]), { type: 'buffer' }));
});
