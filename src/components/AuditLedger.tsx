import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpFromLine,
  Calendar,
  ChevronDown,
  ClipboardCheck,
  Download,
  Eye,
  Factory,
  FileText,
  Filter,
  Flame,
  Layers,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  Undo2,
  UserCheck,
  X,
} from 'lucide-react';
import { FactoryLocationCode, SapMovementCode, Transaction } from '../types/inventory';
import { FACTORY_LOCATION_LIST } from '../utils/locations';
import { resolveTransactionMovementMeta, SAP_MOVEMENT_META } from '../utils/movementCodes';
import {
  DEFAULT_TXN_RETENTION_MONTHS,
  exportTransactionsExcel,
  formatCurrencyINR,
  formatNumber,
  formatTimestamp,
  getTxnEffectiveDateIso,
  getTxnRetentionCutoffIso,
} from '../utils/storage';
import { PaginationBar } from './PaginationBar';
import { SortableTh } from './SortableTh';
import { sortRows, useTableSort } from '../utils/tableSort';

interface AuditLedgerProps {
  transactions: Transaction[];
  txnRetentionMonths?: number;
  txnAutoDeleteEnabled?: boolean;
  lastTxnCleanupAt?: string;
  lastTxnCleanupCount?: number;
  canRunTxnCleanup?: boolean;
  onRunTxnCleanup?: () => void;
}

type OpenPopover = 'movement' | 'materials' | 'dates' | null;
type DateFilterMode = 'range' | 'multiple';

const ALL_MOVEMENT_CODES = Object.keys(SAP_MOVEMENT_META) as SapMovementCode[];

const MOVEMENT_PRESETS: Array<{ label: string; codes: SapMovementCode[] }> = [
  { label: 'Store (101/261/262)', codes: ['101', '261', '262'] },
  { label: 'Quality (321/350)', codes: ['321', '350'] },
  { label: 'FG & BOM (131/263/311)', codes: ['131', '263', '311'] },
  { label: 'Warehouse (601/651)', codes: ['601', '651'] },
  { label: 'Hold / Scrap (344/343/122/551)', codes: ['344', '343', '122', '551'] },
];

function toLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getRelativeDateKey(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const AuditLedger: React.FC<AuditLedgerProps> = ({
  transactions,
  txnRetentionMonths = DEFAULT_TXN_RETENTION_MONTHS,
  txnAutoDeleteEnabled = true,
  lastTxnCleanupAt,
  lastTxnCleanupCount,
  canRunTxnCleanup = false,
  onRunTxnCleanup,
}) => {
  const isTxnNever = txnRetentionMonths === 0;
  const txnRetentionCutoffIso = useMemo(
    () => getTxnRetentionCutoffIso(txnRetentionMonths),
    [txnRetentionMonths]
  );
  const expiredTxnsCount = useMemo(
    () =>
      isTxnNever || !txnRetentionCutoffIso
        ? 0
        : transactions.filter((txn) => getTxnEffectiveDateIso(txn) < txnRetentionCutoffIso).length,
    [transactions, isTxnNever, txnRetentionCutoffIso]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);

  // Multi-select MB51 filter states
  const [selectedLocations, setSelectedLocations] = useState<FactoryLocationCode[]>([]);
  const [selectedMovementCodes, setSelectedMovementCodes] = useState<SapMovementCode[]>([]);
  const [selectedMaterialCodes, setSelectedMaterialCodes] = useState<string[]>([]);
  const [dateFilterMode, setDateFilterMode] = useState<DateFilterMode>('range');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [customDateInput, setCustomDateInput] = useState(() => toLocalDateKey(new Date().toISOString()));

  // Popover controls
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [materialSearch, setMaterialSearch] = useState('');
  const [bulkMaterialInput, setBulkMaterialInput] = useState('');
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null);
  const { sort: ledgerSort, onSort: handleLedgerSort } = useTableSort<
    'timestamp' | 'mvt' | 'sku' | 'quantity' | 'resultingStock' | 'reference' | 'operatorName'
  >(null);

  const selectedTxn = useMemo(
    () => (selectedTxnId ? transactions.find((t) => t.id === selectedTxnId) || null : null),
    [selectedTxnId, transactions]
  );

  // All sibling transactions posted under the exact same movement slip/reference & movement code
  const siblingSlipTransactions = useMemo(() => {
    if (!selectedTxn) return [];
    const targetRef = (selectedTxn.reference || '').trim().toUpperCase();
    if (!targetRef) return [selectedTxn];
    const targetMvt = resolveTransactionMovementMeta(selectedTxn).code;
    const targetDate = toLocalDateKey(selectedTxn.timestamp);
    return transactions.filter((t) => {
      const sameRef = (t.reference || '').trim().toUpperCase() === targetRef;
      if (!sameRef) return false;
      const mvtCode = resolveTransactionMovementMeta(t).code;
      const sameDate = toLocalDateKey(t.timestamp) === targetDate;
      return mvtCode === targetMvt && sameDate;
    });
  }, [selectedTxn, transactions]);

  useEffect(() => {
    if (!selectedTxnId) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedTxnId(null);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [selectedTxnId]);

  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openPopover]);

  // Pre-compute transaction movement metadata, date key, counts, distinct materials, and distinct dates
  const enrichedTransactions = useMemo(() => {
    return transactions.map((txn) => ({
      txn,
      mvt: resolveTransactionMovementMeta(txn),
      dateKey: toLocalDateKey(txn.timestamp),
      locCode: (txn.factoryLocation || 'MPKS') as FactoryLocationCode,
    }));
  }, [transactions]);

  const filterCatalog = useMemo(() => {
    const locCounts: Record<FactoryLocationCode, number> = { MPKS: 0, MPKP: 0, MPKW: 0 };
    const mvtCounts = new Map<SapMovementCode, number>();
    const materialMap = new Map<string, { sku: string; name: string; count: number }>();
    const dateCounts = new Map<string, number>();

    for (let i = 0; i < enrichedTransactions.length; i += 1) {
      const { txn, mvt, dateKey, locCode } = enrichedTransactions[i];
      locCounts[locCode] = (locCounts[locCode] || 0) + 1;
      mvtCounts.set(mvt.code, (mvtCounts.get(mvt.code) || 0) + 1);

      const skuUpper = txn.sku.toUpperCase();
      const existingMat = materialMap.get(skuUpper);
      if (existingMat) {
        existingMat.count += 1;
      } else {
        materialMap.set(skuUpper, { sku: txn.sku, name: txn.materialName, count: 1 });
      }

      if (dateKey) {
        dateCounts.set(dateKey, (dateCounts.get(dateKey) || 0) + 1);
      }
    }

    const materialOptions = Array.from(materialMap.values()).sort((a, b) =>
      a.sku.localeCompare(b.sku)
    );
    const availableDates = Array.from(dateCounts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, count]) => ({ date, count }));

    return { locCounts, mvtCounts, materialOptions, availableDates };
  }, [enrichedTransactions]);

  const filteredMaterialOptions = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    if (!q) return filterCatalog.materialOptions;
    return filterCatalog.materialOptions.filter(
      (m) => m.sku.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
    );
  }, [filterCatalog.materialOptions, materialSearch]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const locSet = new Set(selectedLocations);
    const mvtSet = new Set(selectedMovementCodes);
    const matSet = new Set(selectedMaterialCodes.map((c) => c.toUpperCase()));
    const dateSet = new Set(selectedDates);

    return enrichedTransactions
      .filter(({ txn, mvt, dateKey, locCode }) => {
        if (mvtSet.size > 0 && !mvtSet.has(mvt.code)) {
          return false;
        }

        if (locSet.size > 0) {
          const fromLoc = (txn.fromLocation || '').toUpperCase();
          const toLoc = (txn.toLocation || '').toUpperCase();
          const matchesLoc =
            locSet.has(locCode) ||
            selectedLocations.some((l) => fromLoc.includes(l) || toLoc.includes(l));
          if (!matchesLoc) return false;
        }

        if (matSet.size > 0 && !matSet.has(txn.sku.toUpperCase())) {
          return false;
        }

        if (dateFilterMode === 'range') {
          if (dateFrom && dateKey < dateFrom) return false;
          if (dateTo && dateKey > dateTo) return false;
        } else if (dateSet.size > 0 && !dateSet.has(dateKey)) {
          return false;
        }

        if (!q) return true;
        const extraMatch = txn.extraDetails
          ? Object.values(txn.extraDetails).some((val) => val.toLowerCase().includes(q))
          : false;
        return (
          txn.id.toLowerCase().includes(q) ||
          txn.sku.toLowerCase().includes(q) ||
          txn.materialName.toLowerCase().includes(q) ||
          txn.reference.toLowerCase().includes(q) ||
          txn.counterparty.toLowerCase().includes(q) ||
          txn.operatorName.toLowerCase().includes(q) ||
          txn.batchOrLot.toLowerCase().includes(q) ||
          (txn.poNumber || '').toLowerCase().includes(q) ||
          (txn.prodOrderNumber || '').toLowerCase().includes(q) ||
          (txn.remarks || '').toLowerCase().includes(q) ||
          (txn.userRemarks || '').toLowerCase().includes(q) ||
          (txn.factoryLocation || '').toLowerCase().includes(q) ||
          (txn.fromLocation || '').toLowerCase().includes(q) ||
          (txn.toLocation || '').toLowerCase().includes(q) ||
          mvt.code.toLowerCase().includes(q) ||
          mvt.description.toLowerCase().includes(q) ||
          dateKey.includes(q) ||
          extraMatch
        );
      })
      .map((item) => item.txn);
  }, [
    enrichedTransactions,
    selectedLocations,
    selectedMovementCodes,
    selectedMaterialCodes,
    dateFilterMode,
    dateFrom,
    dateTo,
    selectedDates,
    deferredSearch,
  ]);

  const sortedFiltered = useMemo(() => {
    return sortRows(filtered, ledgerSort, {
      timestamp: (t) => t.timestamp,
      mvt: (t) => `${resolveTransactionMovementMeta(t).code} ${t.factoryLocation || ''}`,
      sku: (t) => `${t.sku} ${t.materialName}`,
      quantity: (t) => t.quantity,
      resultingStock: (t) => t.resultingStock,
      reference: (t) => `${t.reference} ${t.counterparty}`,
      operatorName: (t) => t.operatorName,
    });
  }, [filtered, ledgerSort]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    deferredSearch,
    selectedLocations,
    selectedMovementCodes,
    selectedMaterialCodes,
    dateFilterMode,
    dateFrom,
    dateTo,
    selectedDates,
    pageSize,
    ledgerSort,
  ]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedFiltered.slice(start, start + pageSize);
  }, [sortedFiltered, currentPage, pageSize]);

  const toggleLocation = (loc: FactoryLocationCode) => {
    setSelectedLocations((prev) =>
      prev.includes(loc) ? prev.filter((item) => item !== loc) : [...prev, loc]
    );
  };

  const toggleMovementCode = (code: SapMovementCode) => {
    setSelectedMovementCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const toggleMaterialCode = (sku: string) => {
    const upper = sku.toUpperCase();
    setSelectedMaterialCodes((prev) =>
      prev.some((c) => c.toUpperCase() === upper)
        ? prev.filter((c) => c.toUpperCase() !== upper)
        : [...prev, sku]
    );
  };

  const handleApplyBulkMaterialCodes = () => {
    const tokens = bulkMaterialInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    setSelectedMaterialCodes((prev) => {
      const map = new Map(prev.map((c) => [c.toUpperCase(), c]));
      tokens.forEach((tok) => {
        const matched = filterCatalog.materialOptions.find(
          (m) => m.sku.toUpperCase() === tok.toUpperCase()
        );
        map.set(tok.toUpperCase(), matched ? matched.sku : tok.toUpperCase());
      });
      return Array.from(map.values());
    });
    setBulkMaterialInput('');
  };

  const toggleCustomDate = (dateStr: string) => {
    if (!dateStr) return;
    setSelectedDates((prev) =>
      prev.includes(dateStr)
        ? prev.filter((d) => d !== dateStr)
        : [...prev, dateStr].sort((a, b) => b.localeCompare(a))
    );
  };

  const handleAddCustomDate = () => {
    if (!customDateInput) return;
    setDateFilterMode('multiple');
    setSelectedDates((prev) =>
      prev.includes(customDateInput)
        ? prev
        : [...prev, customDateInput].sort((a, b) => b.localeCompare(a))
    );
  };

  const hasActiveFilters =
    selectedLocations.length > 0 ||
    selectedMovementCodes.length > 0 ||
    selectedMaterialCodes.length > 0 ||
    (dateFilterMode === 'range' && (Boolean(dateFrom) || Boolean(dateTo))) ||
    (dateFilterMode === 'multiple' && selectedDates.length > 0) ||
    searchQuery.trim().length > 0;

  const handleResetAllFilters = () => {
    setSelectedLocations([]);
    setSelectedMovementCodes([]);
    setSelectedMaterialCodes([]);
    setDateFilterMode('range');
    setDateFrom('');
    setDateTo('');
    setSelectedDates([]);
    setSearchQuery('');
    setOpenPopover(null);
  };

  const handleExportMb51Excel = () => {
    exportTransactionsExcel(sortedFiltered, {
      locations: selectedLocations,
      movementCodes: selectedMovementCodes,
      materialCodes: selectedMaterialCodes,
      dateMode: dateFilterMode,
      dateFrom,
      dateTo,
      specificDates: selectedDates,
      searchQuery,
    });
  };

  const dateButtonLabel =
    dateFilterMode === 'range'
      ? dateFrom || dateTo
        ? `${dateFrom || 'Start'} → ${dateTo || 'Latest'}`
        : 'All Dates'
      : selectedDates.length > 0
        ? `${selectedDates.length} Date${selectedDates.length > 1 ? 's' : ''} Picked`
        : 'All Dates';

  return (
    <div className="space-y-4">
      {/* MB51 Summary KPI Strip */}
      {/* Transaction Ledger Retention Policy Strip */}
      <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 shadow-2xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-semibold text-slate-900">
            {isTxnNever
              ? 'Transaction Ledger Retention: Never (Keep All)'
              : `Transaction Ledger Retention: Last ${txnRetentionMonths} Months`}
          </span>
          <span className="text-slate-300">·</span>
          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
            Cutoff: {isTxnNever ? 'Never' : txnRetentionCutoffIso}
          </span>
          <span className="text-slate-300">·</span>
          <span
            className={`font-mono text-[11px] font-semibold ${
              isTxnNever
                ? 'text-slate-600'
                : txnAutoDeleteEnabled
                  ? 'text-emerald-700'
                  : 'text-amber-700'
            }`}
          >
            Auto-Delete Older: {isTxnNever ? 'NEVER' : txnAutoDeleteEnabled ? 'ON' : 'PAUSED'}
          </span>
          {!isTxnNever &&
            lastTxnCleanupAt &&
            typeof lastTxnCleanupCount === 'number' &&
            lastTxnCleanupCount > 0 && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-[11px] text-slate-500">
                  Last cleanup: {lastTxnCleanupCount} purged ({formatTimestamp(lastTxnCleanupAt)})
                </span>
              </>
            )}
        </div>
        {canRunTxnCleanup && !isTxnNever && expiredTxnsCount > 0 && onRunTxnCleanup && (
          <button
            type="button"
            onClick={onRunTxnCleanup}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded whitespace-nowrap"
          >
            <Trash2 className="w-3 h-3" />
            <span>
              Clean {expiredTxnsCount} Expired (&gt;{txnRetentionMonths}m)
            </span>
          </button>
        )}
      </div>

      {/* Main MB51 Selection & Register Card */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs" ref={toolbarRef}>
        <div className="p-4 border-b border-slate-200 space-y-3">
          {/* Top Row: Search + Action Buttons */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Ref, PO, Batch/Lot, Operator, Material Code, or SAP Mvt (101, 261, 263, 321)..."
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
                aria-label="Search MB51 transaction ledger"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportMb51Excel}
                disabled={filtered.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0070F2] hover:bg-[#0057D2] rounded-md transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  Export MB51 Excel ({formatNumber(filtered.length)})
                </span>
              </button>
            </div>
          </div>

          {/* Row 2: Multi-Select Location, Movement Type, Material Code, and Custom Dates */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* 1. Multi-Location Selector */}
            <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-md gap-0.5">
              <span className="inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                <MapPin className="w-3 h-3" />
                <span>Locs:</span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedLocations([])}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  selectedLocations.length === 0
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              {FACTORY_LOCATION_LIST.map((loc) => {
                const isSelected = selectedLocations.includes(loc.code);
                return (
                  <button
                    key={loc.code}
                    type="button"
                    onClick={() => toggleLocation(loc.code)}
                    title={`${loc.code} · ${loc.department} (Click to toggle multiple)`}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#0B1220] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                    }`}
                  >
                    <span className="font-mono">{loc.code}</span>
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        isSelected ? 'text-red-300' : 'text-slate-400'
                      }`}
                    >
                      ({filterCatalog.locCounts[loc.code]})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 2. Multi-Select SAP Movement Type Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((prev) => (prev === 'movement' ? null : 'movement'))
                }
                aria-expanded={openPopover === 'movement'}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  selectedMovementCodes.length > 0
                    ? 'bg-red-50 text-red-900 border-red-300'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Movement Type:{' '}
                  <strong className="font-mono">
                    {selectedMovementCodes.length === 0
                      ? 'All'
                      : selectedMovementCodes.length <= 2
                        ? selectedMovementCodes.join(', ')
                        : `${selectedMovementCodes.slice(0, 2).join(', ')} +${
                            selectedMovementCodes.length - 2
                          }`}
                  </strong>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {openPopover === 'movement' && (
                <div className="absolute left-0 top-full mt-1.5 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      SAP Movement Types (Multi-Select)
                    </span>
                    <div className="flex items-center gap-2">
                      {selectedMovementCodes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedMovementCodes([])}
                          className="text-[11px] font-medium text-red-700 hover:underline"
                        >
                          Clear ({selectedMovementCodes.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setOpenPopover(null)}
                        className="text-slate-400 hover:text-slate-700"
                        aria-label="Close movement filter"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Quick Group Presets */}
                  <div className="px-3 py-2 border-b border-slate-100 flex flex-wrap gap-1.5">
                    {MOVEMENT_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setSelectedMovementCodes(preset.codes)}
                        className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 p-1.5">
                    {ALL_MOVEMENT_CODES.map((code) => {
                      const meta = SAP_MOVEMENT_META[code];
                      const count = filterCatalog.mvtCounts.get(code) || 0;
                      const checked = selectedMovementCodes.includes(code);
                      return (
                        <label
                          key={code}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-xs transition-colors ${
                            checked ? 'bg-red-50/70 text-slate-900' : 'hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMovementCode(code)}
                              className="rounded border-slate-300 text-red-600"
                            />
                            <span className="font-mono font-semibold text-red-800 w-10 shrink-0">
                              {code}
                            </span>
                            <span className="truncate text-slate-700">{meta.shortLabel}</span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                            {count}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Multi-Select Material Code Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((prev) => (prev === 'materials' ? null : 'materials'))
                }
                aria-expanded={openPopover === 'materials'}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  selectedMaterialCodes.length > 0
                    ? 'bg-red-50 text-red-900 border-red-300'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Package className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Material Code:{' '}
                  <strong className="font-mono">
                    {selectedMaterialCodes.length === 0
                      ? 'All'
                      : selectedMaterialCodes.length === 1
                        ? selectedMaterialCodes[0]
                        : `${selectedMaterialCodes.length} Codes`}
                  </strong>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {openPopover === 'materials' && (
                <div className="absolute left-0 top-full mt-1.5 w-80 sm:w-[400px] bg-white border border-slate-200 rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Material Codes (Multi-Select / Paste)
                    </span>
                    <div className="flex items-center gap-2">
                      {selectedMaterialCodes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedMaterialCodes([])}
                          className="text-[11px] font-medium text-red-700 hover:underline"
                        >
                          Clear ({selectedMaterialCodes.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setOpenPopover(null)}
                        className="text-slate-400 hover:text-slate-700"
                        aria-label="Close material code filter"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="p-2.5 border-b border-slate-100 space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={materialSearch}
                        onChange={(e) => setMaterialSearch(e.target.value)}
                        placeholder="Filter catalog codes or descriptions..."
                        className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#0070F2]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={bulkMaterialInput}
                        onChange={(e) => setBulkMaterialInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyBulkMaterialCodes();
                          }
                        }}
                        placeholder="Paste multiple codes (comma/space separated)"
                        className="flex-1 px-2.5 py-1 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-[#0070F2]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyBulkMaterialCodes}
                        className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded whitespace-nowrap"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 p-1.5">
                    {filteredMaterialOptions.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        No material codes match &ldquo;{materialSearch}&rdquo;.
                      </div>
                    ) : (
                      filteredMaterialOptions.map((m) => {
                        const checked = selectedMaterialCodes.some(
                          (c) => c.toUpperCase() === m.sku.toUpperCase()
                        );
                        return (
                          <label
                            key={m.sku}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-xs transition-colors ${
                              checked ? 'bg-red-50/70 text-slate-900' : 'hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleMaterialCode(m.sku)}
                                className="rounded border-slate-300 text-red-600"
                              />
                              <span className="font-mono font-semibold text-slate-900 shrink-0">
                                {m.sku}
                              </span>
                              <span className="truncate text-slate-500">{m.name}</span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                              {m.count}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 4. Custom Dates Picker (Range + Multiple Specific Dates) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPopover((prev) => (prev === 'dates' ? null : 'dates'))}
                aria-expanded={openPopover === 'dates'}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  (dateFilterMode === 'range' && (dateFrom || dateTo)) ||
                  (dateFilterMode === 'multiple' && selectedDates.length > 0)
                    ? 'bg-red-50 text-red-900 border-red-300'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Dates: <strong className="font-mono">{dateButtonLabel}</strong>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {openPopover === 'dates' && (
                <div className="absolute right-0 sm:left-0 top-full mt-1.5 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Posting Date Filter
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="text-slate-400 hover:text-slate-700"
                      aria-label="Close date filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Mode Switch: Date Range vs Multiple Specific Dates */}
                  <div className="p-3 space-y-3">
                    <div className="grid grid-cols-2 p-1 bg-slate-100 border border-slate-200 rounded-md gap-1">
                      <button
                        type="button"
                        onClick={() => setDateFilterMode('range')}
                        className={`py-1 text-xs font-medium rounded transition-colors ${
                          dateFilterMode === 'range'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Custom Date Range
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateFilterMode('multiple')}
                        className={`py-1 text-xs font-medium rounded transition-colors ${
                          dateFilterMode === 'multiple'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Multiple Custom Dates ({selectedDates.length})
                      </button>
                    </div>

                    {dateFilterMode === 'range' ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              From Date
                            </label>
                            <input
                              type="date"
                              value={dateFrom}
                              onChange={(e) => setDateFrom(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-[#0070F2]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              To Date
                            </label>
                            <input
                              type="date"
                              value={dateTo}
                              onChange={(e) => setDateTo(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-[#0070F2]"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const today = getRelativeDateKey(0);
                              setDateFrom(today);
                              setDateTo(today);
                            }}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            Today
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDateFrom(getRelativeDateKey(-6));
                              setDateTo(getRelativeDateKey(0));
                            }}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            Last 7 Days
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDateFrom(getRelativeDateKey(-29));
                              setDateTo(getRelativeDateKey(0));
                            }}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            Last 30 Days
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const today = getRelativeDateKey(0);
                              setDateFrom(`${today.slice(0, 7)}-01`);
                              setDateTo(today);
                            }}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            This Month
                          </button>
                          {(dateFrom || dateTo) && (
                            <button
                              type="button"
                              onClick={() => {
                                setDateFrom('');
                                setDateTo('');
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 rounded ml-auto"
                            >
                              Clear Range
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={customDateInput}
                            onChange={(e) => setCustomDateInput(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-[#0070F2]"
                          />
                          <button
                            type="button"
                            onClick={handleAddCustomDate}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Date</span>
                          </button>
                        </div>

                        {filterCatalog.availableDates.length > 0 && (
                          <div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                              <span>Posted Dates in Ledger (Select Multiple)</span>
                              {selectedDates.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedDates([])}
                                  className="text-red-700 hover:underline font-medium"
                                >
                                  Clear ({selectedDates.length})
                                </button>
                              )}
                            </div>
                            <div className="max-h-44 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100 p-1">
                              {filterCatalog.availableDates.map((entry) => {
                                const checked = selectedDates.includes(entry.date);
                                return (
                                  <label
                                    key={entry.date}
                                    className={`flex items-center justify-between px-2 py-1 rounded cursor-pointer text-xs ${
                                      checked ? 'bg-red-50/70 text-slate-900' : 'hover:bg-slate-50'
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-2 font-mono">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleCustomDate(entry.date)}
                                        className="rounded border-slate-300 text-red-600"
                                      />
                                      <span>{entry.date}</span>
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                      {entry.count} txn
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Active Multi-Filter Chips Summary (Rectangular, Unboxed-Pill-Free) */}
          {(selectedLocations.length > 0 ||
            selectedMovementCodes.length > 0 ||
            selectedMaterialCodes.length > 0 ||
            (dateFilterMode === 'range' && (dateFrom || dateTo)) ||
            (dateFilterMode === 'multiple' && selectedDates.length > 0)) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
              <span className="text-slate-500 font-medium mr-1">Active Filters:</span>

              {selectedLocations.map((loc) => (
                <button
                  key={`chip-loc-${loc}`}
                  type="button"
                  onClick={() => toggleLocation(loc)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 font-mono font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded"
                >
                  <span>LOC: {loc}</span>
                  <X className="w-3 h-3 text-slate-500" />
                </button>
              ))}

              {selectedMovementCodes.map((code) => (
                <button
                  key={`chip-mvt-${code}`}
                  type="button"
                  onClick={() => toggleMovementCode(code)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 font-mono font-medium bg-red-50 hover:bg-red-100 text-red-900 border border-red-200 rounded"
                >
                  <span>
                    MVT: {code} ({SAP_MOVEMENT_META[code].shortLabel})
                  </span>
                  <X className="w-3 h-3 text-red-600" />
                </button>
              ))}

              {selectedMaterialCodes.map((sku) => (
                <button
                  key={`chip-mat-${sku}`}
                  type="button"
                  onClick={() => toggleMaterialCode(sku)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 font-mono font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 rounded"
                >
                  <span>SKU: {sku}</span>
                  <X className="w-3 h-3 text-indigo-600" />
                </button>
              ))}

              {dateFilterMode === 'range' && (dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 font-mono font-medium bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded"
                >
                  <span>
                    RANGE: {dateFrom || 'Start'} → {dateTo || 'Latest'}
                  </span>
                  <X className="w-3 h-3 text-amber-700" />
                </button>
              )}

              {dateFilterMode === 'multiple' &&
                selectedDates.map((d) => (
                  <button
                    key={`chip-date-${d}`}
                    type="button"
                    onClick={() => toggleCustomDate(d)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 font-mono font-medium bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded"
                  >
                    <span>DATE: {d}</span>
                    <X className="w-3 h-3 text-amber-700" />
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* MB51 Ledger Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <SortableTh
                  sortKey="timestamp"
                  sort={ledgerSort}
                  onSort={handleLedgerSort}
                  className="py-3 px-4 whitespace-nowrap"
                >
                  Timestamp &amp; ID
                </SortableTh>
                <SortableTh
                  sortKey="mvt"
                  sort={ledgerSort}
                  onSort={handleLedgerSort}
                  defaultDirection="asc"
                  className="py-3 px-4 whitespace-nowrap"
                >
                  SAP Mvt &amp; Location Path
                </SortableTh>
                <SortableTh
                  sortKey="sku"
                  sort={ledgerSort}
                  onSort={handleLedgerSort}
                  defaultDirection="asc"
                  className="py-3 px-4"
                >
                  Material Code &amp; Description
                </SortableTh>
                <SortableTh
                  sortKey="quantity"
                  sort={ledgerSort}
                  onSort={handleLedgerSort}
                  align="right"
                  className="py-3 px-4 text-right whitespace-nowrap"
                >
                  Quantity
                </SortableTh>
                <SortableTh
                  sortKey="resultingStock"
                  sort={ledgerSort}
                  onSort={handleLedgerSort}
                  align="right"
                  className="py-3 px-4 text-right whitespace-nowrap"
                >
                  Balance Transition
                </SortableTh>
                <SortableTh
                  sortKey="reference"
                  sort={ledgerSort}
                  onSort={handleLedgerSort}
                  defaultDirection="asc"
                  className="py-3 px-4"
                >
                  Reference &amp; Counterparty
                </SortableTh>
                <SortableTh
                  sortKey="operatorName"
                  sort={ledgerSort}
                  onSort={handleLedgerSort}
                  defaultDirection="asc"
                  className="py-3 px-4 whitespace-nowrap"
                >
                  Operator
                </SortableTh>
                <th className="py-3 px-4 text-center whitespace-nowrap">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center">
                    <div className="text-sm font-medium text-slate-700">
                      No MB51 transactions match your selected filters.
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      Adjust Movement Types, Factory Locations, Material Codes, or Custom Dates above.
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((txn) => {
                  const mvt = resolveTransactionMovementMeta(txn);
                  const isInward = txn.type === 'INWARD';
                  const isQualityApproved = mvt.code === '321';
                  const isQualityRejected = mvt.code === '350';
                  const isQualityEvent =
                    txn.type === 'QUALITY_APPROVAL' || isQualityApproved || isQualityRejected;
                  const isProdReturn = mvt.code === '262';
                  const isBomConsumption = mvt.code === '263';
                  const isBlocRelease = mvt.code === '343';
                  const isOutward = txn.type === 'OUTWARD' && !isProdReturn && !isBomConsumption;
                  const isStoreMove = txn.type === 'STORE_MOVEMENT';
                  const isFgOutput = mvt.code === '131';
                  const isFgTransfer = mvt.code === '311';
                  const isFgMove = txn.type === 'FG_MOVEMENT' || isFgOutput || isFgTransfer;
                  const isCustomerDispatch = mvt.code === '601';
                  const isCustomerReturn = mvt.code === '651';
                  const isWarehouseMove =
                    txn.type === 'WAREHOUSE_MOVEMENT' || isCustomerDispatch || isCustomerReturn;
                  const isSupplierReturn = txn.type === 'SUPPLIER_RETURN';
                  const isScrap = txn.type === 'SCRAP' || mvt.code === '551';

                  const typeColor = isQualityApproved
                    ? 'text-emerald-700'
                    : isQualityRejected || isScrap
                      ? 'text-red-700'
                      : isInward
                        ? 'text-amber-700'
                        : isProdReturn || isBlocRelease
                          ? 'text-teal-700'
                          : isBomConsumption
                            ? 'text-purple-700'
                            : isFgOutput || isFgTransfer
                              ? 'text-indigo-700'
                              : isCustomerDispatch
                                ? 'text-emerald-800'
                                : isCustomerReturn
                                  ? 'text-orange-700'
                                  : isOutward
                                    ? 'text-red-700'
                                    : isStoreMove
                                      ? 'text-amber-700'
                                      : isSupplierReturn
                                        ? 'text-rose-700'
                                        : 'text-amber-700';

                  const typeLabel = isQualityApproved
                    ? 'QC APPROVED'
                    : isQualityRejected
                      ? 'QC REJECTED'
                      : isBomConsumption
                        ? (txn.fromLocation || '').toUpperCase().includes('REWORK')
                          ? 'REWORK CONSUME'
                          : 'BOM CONSUME'
                        : isFgOutput
                          ? 'FG RECEIPT'
                          : isFgTransfer
                            ? (txn.fromLocation || '').toUpperCase().includes('REWORK') ||
                              (txn.toLocation || '').toUpperCase().includes('REWORK')
                              ? 'MPKW REWORK'
                              : (txn.fromLocation || '').toUpperCase().startsWith('MPKS') &&
                                  (txn.toLocation || '').toUpperCase().startsWith('MPKW')
                                ? 'RM → MPKW'
                                : 'MPKP → MPKW'
                            : isCustomerDispatch
                              ? 'DISPATCH'
                              : isCustomerReturn
                                ? 'CUST RETURN'
                                : isScrap
                                  ? 'SCRAP'
                                  : isBlocRelease
                                    ? 'RELEASE'
                                    : isStoreMove
                                      ? 'BLOC LOC'
                                      : isProdReturn
                                        ? 'PROD RETURN'
                                        : isSupplierReturn
                                          ? 'RETURN'
                                          : mvt.code === 'MR21'
                                            ? 'PRICE'
                                            : mvt.code === '561'
                                              ? 'INITIAL'
                                              : txn.type;

                  const locCode = txn.factoryLocation || 'MPKS';
                  const locPath =
                    txn.fromLocation && txn.toLocation
                      ? `${txn.fromLocation} → ${txn.toLocation}`
                      : locCode;

                  return (
                    <tr key={txn.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="font-mono text-xs text-slate-800 tabular-nums">
                          {formatTimestamp(txn.timestamp)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span>{txn.id}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-semibold text-slate-700">{locCode}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap" title={mvt.description}>
                        <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${typeColor}`}>
                          {isQualityEvent ? (
                            <ClipboardCheck className="w-3.5 h-3.5" />
                          ) : isFgMove ? (
                            <Factory className="w-3.5 h-3.5" />
                          ) : isWarehouseMove ? (
                            <Truck className="w-3.5 h-3.5" />
                          ) : isScrap ? (
                            <Flame className="w-3.5 h-3.5" />
                          ) : isInward || isProdReturn ? (
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                          ) : isOutward ? (
                            <ArrowUpFromLine className="w-3.5 h-3.5" />
                          ) : isStoreMove ? (
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          ) : isSupplierReturn ? (
                            <Undo2 className="w-3.5 h-3.5" />
                          ) : (
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          )}
                          <span className="font-mono">[{mvt.code}]</span>
                          <span>{typeLabel}</span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-600 mt-0.5">{locPath}</div>
                      </td>

                      <td className="py-2.5 px-4 align-top min-w-[200px]">
                        <div className="font-mono text-xs font-medium text-slate-800 leading-tight">
                          {txn.sku}
                        </div>
                        <div className="text-[13px] text-slate-900 leading-snug mt-0.5">
                          {txn.materialName}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right align-top whitespace-nowrap">
                        <span className={`font-mono font-semibold tabular-nums ${typeColor}`}>
                          {isQualityApproved || isInward || isProdReturn || isFgOutput || isCustomerReturn
                            ? '+'
                            : isOutward || isSupplierReturn || isScrap || isCustomerDispatch
                              ? '-'
                              : isStoreMove || isQualityRejected || isFgTransfer
                                ? '→ '
                                : 'Δ '}
                          {formatNumber(txn.quantity)} {txn.unit}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right align-top whitespace-nowrap font-mono text-xs tabular-nums text-slate-600">
                        {isSupplierReturn &&
                        typeof txn.blocLocPrevious === 'number' &&
                        typeof txn.blocLocResulting === 'number' ? (
                          <div>
                            <div>
                              Bloc Loc: {formatNumber(txn.blocLocPrevious)} →{' '}
                              <strong className="text-rose-700">
                                {formatNumber(txn.blocLocResulting)}
                              </strong>{' '}
                              {txn.unit}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Unrestricted: {formatNumber(txn.resultingStock)} {txn.unit}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div>
                              {formatNumber(txn.previousStock)} →{' '}
                              <strong className="text-slate-900">
                                {formatNumber(txn.resultingStock)}
                              </strong>{' '}
                              {txn.unit}
                            </div>
                            {typeof txn.qiPrevious === 'number' &&
                              typeof txn.qiResulting === 'number' && (
                                <div className="text-[11px] text-amber-700 mt-0.5">
                                  QI: {formatNumber(txn.qiPrevious)} →{' '}
                                  {formatNumber(txn.qiResulting)} {txn.unit}
                                </div>
                              )}
                            {typeof txn.blocLocPrevious === 'number' &&
                              typeof txn.blocLocResulting === 'number' && (
                                <div className="text-[11px] text-red-700 mt-0.5">
                                  Bloc/Ret: {formatNumber(txn.blocLocPrevious)} →{' '}
                                  {formatNumber(txn.blocLocResulting)} {txn.unit}
                                </div>
                              )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top min-w-[200px]">
                        <div className="font-mono text-xs font-medium text-slate-900">
                          {txn.reference}
                          {txn.batchOrLot ? ` · ${txn.batchOrLot}` : ''}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">{txn.counterparty}</div>
                        {(txn.transporterName || txn.lrNumber) && (
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {[
                              txn.transporterName ? `Transport: ${txn.transporterName}` : '',
                              txn.lrNumber ? `LR: ${txn.lrNumber}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {isCustomerReturn &&
                          typeof txn.unitPrice === 'number' &&
                          txn.unitPrice > 0 && (
                            <div className="text-[11px] font-mono font-semibold text-orange-800 mt-0.5 tabular-nums">
                              Return Value: {formatCurrencyINR(txn.quantity * txn.unitPrice)} (@{' '}
                              {formatCurrencyINR(txn.unitPrice)})
                            </div>
                          )}
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-900">{txn.operatorName}</div>
                        <div className="text-[11px] text-slate-500 capitalize mt-0.5">
                          {txn.operatorRole}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedTxnId(txn.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors"
                          title="Show all entries, remarks, slip IDs, and balance details for this movement"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Show</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          totalItems={filtered.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="transactions"
        />
      </div>

      {/* Full Movement Entry Details Modal ("Show") */}
      {selectedTxn &&
        (() => {
          const mvt = resolveTransactionMovementMeta(selectedTxn);
          const locCode = selectedTxn.factoryLocation || 'MPKS';
          const lineValue =
            typeof selectedTxn.unitPrice === 'number' && selectedTxn.unitPrice >= 0
              ? Number((selectedTxn.quantity * selectedTxn.unitPrice).toFixed(2))
              : null;

          // Build clean deduplicated list of ALL recorded entry fields
          const entryFields: Array<{ label: string; value: string; mono?: boolean }> = [];
          const seenLabels = new Set<string>();
          const pushField = (label: string, value?: string | number | null, mono = false) => {
            if (value === undefined || value === null) return;
            const str = String(value).trim();
            if (!str) return;
            const key = label.trim().toLowerCase();
            if (seenLabels.has(key)) return;
            seenLabels.add(key);
            entryFields.push({ label, value: str, mono });
          };

          pushField('Slip / Reference ID', selectedTxn.reference, true);
          pushField('Transaction ID', selectedTxn.id, true);
          pushField(
            'Batch / Lot No.',
            selectedTxn.batchOrLot ? selectedTxn.batchOrLot : 'Not entered (Optional)',
            true
          );
          pushField('Counterparty / Dept / Line', selectedTxn.counterparty);
          pushField('Plant / Factory Location', locCode, true);
          pushField(
            'Document Date',
            selectedTxn.documentDate || toLocalDateKey(selectedTxn.timestamp),
            true
          );
          pushField('Posted Timestamp', formatTimestamp(selectedTxn.timestamp), true);
          if (selectedTxn.poNumber) {
            pushField('Linked Purchase Order #', selectedTxn.poNumber, true);
          }
          if (typeof selectedTxn.poUnitPrice === 'number') {
            pushField(
              'PO Unit Rate',
              `${formatCurrencyINR(selectedTxn.poUnitPrice)} / ${selectedTxn.unit}`,
              true
            );
          }
          if (typeof selectedTxn.unitPrice === 'number') {
            pushField(
              selectedTxn.type === 'INWARD' || mvt.code === '651'
                ? 'Invoice Unit Rate'
                : 'Unit Rate',
              `${formatCurrencyINR(selectedTxn.unitPrice)} / ${selectedTxn.unit}`,
              true
            );
          }
          if (selectedTxn.transporterName) {
            pushField('Transportation', selectedTxn.transporterName);
          }
          if (selectedTxn.lrNumber) {
            pushField('LR No.', selectedTxn.lrNumber, true);
          }
          if (selectedTxn.prodOrderNumber) {
            pushField('Production Order #', selectedTxn.prodOrderNumber, true);
          }
          if (selectedTxn.fgSku) {
            pushField('Target FG SKU', selectedTxn.fgSku, true);
          }
          if (typeof selectedTxn.rejectedQty === 'number' && selectedTxn.rejectedQty > 0) {
            pushField(
              'Rejected / Bloc Loc Qty',
              `${formatNumber(selectedTxn.rejectedQty)} ${selectedTxn.unit}`,
              true
            );
          }
          if (selectedTxn.extraDetails) {
            Object.entries(selectedTxn.extraDetails).forEach(([k, v]) => {
              // Avoid duplicating exact same value already shown under Slip/Reference or Batch
              const alreadyExact = entryFields.some(
                (f) => f.label.toLowerCase() === k.toLowerCase()
              );
              if (!alreadyExact && v && v.trim()) {
                pushField(k, v);
              }
            });
          }

          return (
            <div
              className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-label={`Movement Details ${selectedTxn.id}`}
              onClick={() => setSelectedTxnId(null)}
            >
              <div
                className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-3xl w-full my-4 overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal Header */}
                <div className="px-5 py-3.5 bg-[#0B1220] text-white flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 text-xs font-mono font-bold bg-red-600 text-white rounded">
                        MVT {mvt.code}
                      </span>
                      <h3 className="text-sm sm:text-base font-display font-semibold truncate">
                        {mvt.description}
                      </h3>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-slate-300">
                      <span>ID: {selectedTxn.id}</span>
                      <span>·</span>
                      <span>Slip: {selectedTxn.reference}</span>
                      <span>·</span>
                      <span>{formatTimestamp(selectedTxn.timestamp)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTxnId(null)}
                    className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-md shrink-0"
                    aria-label="Close movement details"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Scrollable Body */}
                <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
                  {/* Material & Movement Route Summary */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-7 min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Material &amp; Location Path
                      </div>
                      <div className="mt-0.5 flex items-baseline gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {selectedTxn.sku}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {selectedTxn.materialName}
                        </span>
                      </div>
                      <div className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded">
                        <span>{selectedTxn.fromLocation || locCode}</span>
                        <ArrowRight className="w-3 h-3 text-red-600" />
                        <span className="font-semibold text-slate-900">
                          {selectedTxn.toLocation || locCode}
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-5 grid grid-cols-2 gap-2">
                      <div className="bg-white border border-slate-200 rounded-md px-3 py-2 text-right">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Moved Qty
                        </div>
                        <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
                          {formatNumber(selectedTxn.quantity)}
                        </div>
                        <div className="text-[10px] font-mono font-semibold text-slate-500 uppercase">
                          UOM: {selectedTxn.unit}
                        </div>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-md px-3 py-2 text-right">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          {mvt.code === '651' ? 'Customer Return Value' : 'Est. Value'}
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums">
                          {lineValue !== null ? formatCurrencyINR(lineValue) : '—'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {typeof selectedTxn.unitPrice === 'number'
                            ? `@ ${formatCurrencyINR(selectedTxn.unitPrice)}`
                            : 'Rate N/A'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Operator Remarks & Complete Audit Notes */}
                  <div className="border border-amber-200 bg-amber-50/60 rounded-lg p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                      <FileText className="w-3.5 h-3.5 text-amber-700" />
                      <span>Remarks &amp; Movement Notes</span>
                    </div>
                    {selectedTxn.userRemarks ? (
                      <div className="bg-white border border-amber-200/80 rounded-md px-3 py-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                          Operator Remarks Entered
                        </div>
                        <div className="text-xs text-slate-900 mt-0.5 whitespace-pre-wrap break-words">
                          {selectedTxn.userRemarks}
                        </div>
                      </div>
                    ) : null}
                    <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Complete Recorded Ledger Note
                      </div>
                      <div className="text-xs text-slate-800 mt-0.5 whitespace-pre-wrap break-words">
                        {selectedTxn.remarks || 'No remarks recorded.'}
                      </div>
                    </div>
                  </div>

                  {/* All Recorded Movement Entries Grid */}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      All Entries Recorded for This Movement
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {entryFields.map((field) => (
                        <div
                          key={field.label}
                          className="px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-md"
                        >
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            {field.label}
                          </div>
                          <div
                            className={`text-xs text-slate-900 mt-0.5 break-words ${
                              field.mono ? 'font-mono font-medium' : 'font-medium'
                            }`}
                          >
                            {field.value}
                          </div>
                        </div>
                      ))}
                      <div className="px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-md">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                          <UserCheck className="w-3 h-3 text-slate-400" />
                          <span>Posted By (Operator &amp; Role)</span>
                        </div>
                        <div className="text-xs font-medium text-slate-900 mt-0.5">
                          {selectedTxn.operatorName}{' '}
                          <span className="text-slate-500 capitalize">
                            ({selectedTxn.operatorRole})
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Balance Transitions Breakdown */}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      Stock &amp; Valuation Transitions
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                      <div className="px-3 py-2 bg-white border border-slate-200 rounded-md">
                        <div className="font-sans text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Unrestricted / Primary Stock
                        </div>
                        <div className="mt-1 text-slate-700">
                          {formatNumber(selectedTxn.previousStock)} →{' '}
                          <strong className="text-slate-900">
                            {formatNumber(selectedTxn.resultingStock)}
                          </strong>{' '}
                          <span className="text-[11px] text-slate-500">{selectedTxn.unit}</span>
                        </div>
                      </div>

                      {typeof selectedTxn.qiPrevious === 'number' &&
                        typeof selectedTxn.qiResulting === 'number' && (
                          <div className="px-3 py-2 bg-amber-50/50 border border-amber-200 rounded-md">
                            <div className="font-sans text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                              Quality Inspection (QUAL INS)
                            </div>
                            <div className="mt-1 text-amber-900">
                              {formatNumber(selectedTxn.qiPrevious)} →{' '}
                              <strong>{formatNumber(selectedTxn.qiResulting)}</strong>{' '}
                              <span className="text-[11px]">{selectedTxn.unit}</span>
                            </div>
                          </div>
                        )}

                      {typeof selectedTxn.blocLocPrevious === 'number' &&
                        typeof selectedTxn.blocLocResulting === 'number' && (
                          <div className="px-3 py-2 bg-rose-50/50 border border-rose-200 rounded-md">
                            <div className="font-sans text-[10px] font-semibold uppercase tracking-wider text-rose-700">
                              Bloc Loc / Rejected Stock
                            </div>
                            <div className="mt-1 text-rose-900">
                              {formatNumber(selectedTxn.blocLocPrevious)} →{' '}
                              <strong>{formatNumber(selectedTxn.blocLocResulting)}</strong>{' '}
                              <span className="text-[11px]">{selectedTxn.unit}</span>
                            </div>
                          </div>
                        )}

                      {typeof selectedTxn.previousUnitPrice === 'number' &&
                        typeof selectedTxn.unitPrice === 'number' && (
                          <div className="px-3 py-2 bg-emerald-50/50 border border-emerald-200 rounded-md">
                            <div className="font-sans text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                              Unit Rate Update
                            </div>
                            <div className="mt-1 text-emerald-900">
                              {formatCurrencyINR(selectedTxn.previousUnitPrice)} →{' '}
                              <strong>{formatCurrencyINR(selectedTxn.unitPrice)}</strong>
                            </div>
                          </div>
                        )}
                    </div>
                  </div>

                  {/* All Items Posted Under Same Slip / Reference (Multi-Line Movement Context) */}
                  {siblingSlipTransactions.length > 1 && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                          <Layers className="w-3.5 h-3.5 text-red-600" />
                          <span>
                            All {siblingSlipTransactions.length} Line Items in Slip &ldquo;
                            {selectedTxn.reference}&rdquo;
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Click any row to inspect
                        </span>
                      </div>
                      <div className="border border-slate-200 rounded-lg overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                              <th className="py-2 px-2.5 text-center w-8">#</th>
                              <th className="py-2 px-2.5 whitespace-nowrap">Item Code</th>
                              <th className="py-2 px-2.5">Description</th>
                              <th className="py-2 px-2.5 text-right whitespace-nowrap">Qty</th>
                              <th className="py-2 px-2.5 text-center whitespace-nowrap">UOM</th>
                              <th className="py-2 px-2.5 whitespace-nowrap">Batch / Lot</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {siblingSlipTransactions.map((sib, idx) => {
                              const isCurrent = sib.id === selectedTxn.id;
                              return (
                                <tr
                                  key={sib.id}
                                  onClick={() => setSelectedTxnId(sib.id)}
                                  className={`cursor-pointer transition-colors ${
                                    isCurrent ? 'bg-red-50/80 font-semibold' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <td className="py-1.5 px-2.5 text-center font-mono text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono text-slate-900 whitespace-nowrap">
                                    {sib.sku}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-800">
                                    {sib.materialName}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-900">
                                    {formatNumber(sib.quantity)}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center font-mono text-slate-600 uppercase">
                                    {sib.unit}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                                    {sib.batchOrLot || '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-500">
                    MB51 Movement Audit Record · {selectedTxn.id}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedTxnId(null)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
