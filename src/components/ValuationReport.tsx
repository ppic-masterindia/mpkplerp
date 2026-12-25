import React, { useDeferredValue, useMemo, useState } from 'react';
import { Clock, Download, Lock, Search } from 'lucide-react';
import {
  FactoryLocationCode,
  RawMaterial,
  Role,
  SalesOrder,
  Transaction,
} from '../types/inventory';
import { hasRoleOrAdmin, resolveRoles } from '../utils/accessControl';
import {
  AGING_BUCKETS,
  AgingBucket,
  buildAllLocationsAgingRows,
  formatAgingDaysText,
} from '../utils/aging';
import { isFinishedGood, isSemiFinishedGood } from '../utils/locations';
import {
  exportAgingStockExcel,
  formatCurrencyINR,
  formatNumber,
  formatTimestamp,
} from '../utils/storage';
import {
  buildLatestFgSalesPriceMap,
  buildLatestInwardPriceMap,
  getEffectiveUnitPrice,
} from '../utils/valuation';
import { sortRows, useTableSort } from '../utils/tableSort';
import { PaginationBar } from './PaginationBar';
import { SortableTh } from './SortableTh';

interface ValuationReportProps {
  materials: RawMaterial[];
  salesOrders?: SalesOrder[];
  transactions: Transaction[];
  role: Role;
  roles?: Role[];
}

export const ValuationReport: React.FC<ValuationReportProps> = ({
  materials,
  salesOrders = [],
  transactions,
  role,
  roles,
}) => {
  const [valPage, setValPage] = useState(1);
  const [valPageSize, setValPageSize] = useState(50);
  const [ovrPage, setOvrPage] = useState(1);
  const [ovrPageSize, setOvrPageSize] = useState(50);

  // Stock Aging Analysis filters (MPKS, MPKP, MPKW · RM, SFG & FG)
  const [agingLocation, setAgingLocation] = useState<'ALL' | FactoryLocationCode>('ALL');
  const [agingCategory, setAgingCategory] = useState<'ALL' | 'RM' | 'SFG' | 'FG'>('ALL');
  const [agingBucket, setAgingBucket] = useState<'ALL' | AgingBucket>('ALL');
  const [agingSearch, setAgingSearch] = useState('');
  const deferredAgingSearch = useDeferredValue(agingSearch);
  const [agingPage, setAgingPage] = useState(1);
  const [agingPageSize, setAgingPageSize] = useState(25);

  const { sort: agingSort, onSort: handleAgingSort } = useTableSort<
    | 'sku'
    | 'category'
    | 'name'
    | 'location'
    | 'unit'
    | 'totalQty'
    | 'stockValue'
    | 'lastMovedAt'
    | 'daysIdle'
    | 'bucket'
  >(null);

  const { sort: valSort, onSort: handleValSort } = useTableSort<
    'sku' | 'rate' | 'share' | 'value' | 'qiValue' | 'blocValue'
  >({ key: 'value', direction: 'desc' });

  const fgSalesPriceMap = useMemo(
    () => buildLatestFgSalesPriceMap(salesOrders),
    [salesOrders]
  );
  const inwardPriceMap = useMemo(() => buildLatestInwardPriceMap(transactions), [transactions]);

  const allAgingRows = useMemo(
    () =>
      buildAllLocationsAgingRows(
        materials,
        transactions,
        salesOrders,
        Date.now(),
        inwardPriceMap
      ),
    [materials, transactions, salesOrders, inwardPriceMap]
  );

  const agingLocationCounts = useMemo(() => {
    let mpks = 0;
    let mpkp = 0;
    let mpkw = 0;
    for (let i = 0; i < allAgingRows.length; i += 1) {
      const loc = allAgingRows[i].location;
      if (loc === 'MPKS') mpks += 1;
      else if (loc === 'MPKP') mpkp += 1;
      else if (loc === 'MPKW') mpkw += 1;
    }
    return { ALL: allAgingRows.length, MPKS: mpks, MPKP: mpkp, MPKW: mpkw };
  }, [allAgingRows]);

  const agingScopedRows = useMemo(() => {
    return allAgingRows.filter((row) => {
      if (agingLocation !== 'ALL' && row.location !== agingLocation) return false;
      if (agingCategory !== 'ALL' && row.category !== agingCategory) return false;
      return true;
    });
  }, [allAgingRows, agingLocation, agingCategory]);

  const agingBucketStats = useMemo(() => {
    const stats: Record<AgingBucket, { count: number; value: number }> = {
      '0_30': { count: 0, value: 0 },
      '31_60': { count: 0, value: 0 },
      '61_90': { count: 0, value: 0 },
      '90_PLUS': { count: 0, value: 0 },
    };
    for (let i = 0; i < agingScopedRows.length; i += 1) {
      const r = agingScopedRows[i];
      stats[r.bucket].count += 1;
      stats[r.bucket].value += r.stockValue;
    }
    return stats;
  }, [agingScopedRows]);

  const filteredAgingRows = useMemo(() => {
    const q = deferredAgingSearch.trim().toLowerCase();
    return agingScopedRows.filter((row) => {
      if (agingBucket !== 'ALL' && row.bucket !== agingBucket) return false;
      if (!q) return true;
      return (
        row.sku.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q)
      );
    });
  }, [agingScopedRows, agingBucket, deferredAgingSearch]);

  const sortedAgingRows = useMemo(() => {
    const bucketOrder: Record<AgingBucket, number> = {
      '0_30': 1,
      '31_60': 2,
      '61_90': 3,
      '90_PLUS': 4,
    };
    return sortRows(filteredAgingRows, agingSort, {
      sku: (r) => r.sku,
      category: (r) => r.category,
      name: (r) => r.name,
      location: (r) => r.location,
      unit: (r) => r.unit,
      totalQty: (r) => r.totalQty,
      stockValue: (r) => r.stockValue,
      lastMovedAt: (r) => r.lastMovedAt,
      daysIdle: (r) => r.daysIdle,
      bucket: (r) => bucketOrder[r.bucket],
    });
  }, [filteredAgingRows, agingSort]);

  const paginatedAgingRows = useMemo(() => {
    const start = (agingPage - 1) * agingPageSize;
    return sortedAgingRows.slice(start, start + agingPageSize);
  }, [sortedAgingRows, agingPage, agingPageSize]);

  const { totalInventoryValue, totalRmValue, totalSfgValue, totalFgValue, materialValuationRows } = useMemo(() => {
    let rmTotal = 0;
    let sfgTotal = 0;
    let fgTotal = 0;

    const rawRows = materials.map((m) => {
      const isFg = isFinishedGood(m);
      const isSfg = isSemiFinishedGood(m);
      const priceInfo = getEffectiveUnitPrice(m, fgSalesPriceMap, inwardPriceMap);
      const rate = priceInfo.unitPrice;

      // RM/SFG valued on Store (MPKS) + Shop-floor (MPKP) + Warehouse (MPKW Unrestricted + Rework); FG valued on Warehouse (MPKW Unrestricted + Reserve + Rework) + MPKP Unrestricted
      const primaryStock = isFg
        ? (m.mpkwUnrestrictedQty || 0) +
          (m.mpkwReserveQty || 0) +
          (m.mpkwReworkQty || 0) +
          (m.mpkwReturnQty || 0) +
          (m.mpkpUnrestrictedQty || 0)
        : (m.currentStock || 0) +
          (m.mpkpUnrestrictedQty || 0) +
          (m.mpkwUnrestrictedQty || 0) +
          (m.mpkwReturnQty || 0) +
          (m.mpkwReworkQty || 0);
      const qiQty = isFg ? m.mpkpQualInsQty || 0 : m.qualityInspectionQty || 0;
      const blocQty = isFg
        ? (m.mpkwBlocLocQty || 0) + (m.mpkpBlocLocQty || 0)
        : (m.blocLocQty || 0) + (m.mpkpBlocLocQty || 0);

      const value = primaryStock * rate;
      const qiValue = qiQty * rate;
      const blocValue = blocQty * rate;

      if (isFg) {
        fgTotal += value;
      } else if (isSfg) {
        sfgTotal += value;
      } else {
        rmTotal += value;
      }

      return {
        id: m.id,
        sku: m.sku,
        name: m.name,
        category: isFg ? 'FG' : isSfg ? 'SFG' : m.materialCategory === 'CONSUMABLES' ? 'CONSUMABLES' : 'RM',
        isFg,
        isSfg,
        unit: m.unit,
        rate,
        priceSource: priceInfo.source,
        soNumber: priceInfo.soNumber,
        stockLabel: `${formatNumber(primaryStock)} ${m.unit}`,
        value,
        qiValue,
        blocValue,
        share: 0,
      };
    });

    const combinedTotal = rmTotal + sfgTotal + fgTotal;
    const rows = rawRows
      .map((row) => ({
        ...row,
        share: combinedTotal > 0 ? (row.value / combinedTotal) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    return {
      totalInventoryValue: combinedTotal,
      totalRmValue: rmTotal,
      totalSfgValue: sfgTotal,
      totalFgValue: fgTotal,
      materialValuationRows: rows,
    };
  }, [materials, fgSalesPriceMap, inwardPriceMap]);

  const { overrideLogs, movementSummary } = useMemo(() => {
    let inwardCount = 0;
    let outwardCount = 0;
    const overrides: Transaction[] = [];
    for (let i = 0; i < transactions.length; i += 1) {
      const t = transactions[i];
      if (t.type === 'INWARD') inwardCount += 1;
      else if (t.type === 'OUTWARD') outwardCount += 1;
      else if (t.type === 'OVERRIDE') overrides.push(t);
    }
    return {
      overrideLogs: overrides,
      movementSummary: {
        inwardCount,
        outwardCount,
        overrideCount: overrides.length,
      },
    };
  }, [transactions]);

  const sortedValuationRows = useMemo(() => {
    return sortRows(materialValuationRows, valSort, {
      sku: (r) => `${r.sku} ${r.name}`,
      rate: (r) => r.rate,
      share: (r) => r.share,
      value: (r) => r.value,
      qiValue: (r) => r.qiValue,
      blocValue: (r) => r.blocValue,
    });
  }, [materialValuationRows, valSort]);

  const paginatedValuationRows = useMemo(() => {
    const start = (valPage - 1) * valPageSize;
    return sortedValuationRows.slice(start, start + valPageSize);
  }, [sortedValuationRows, valPage, valPageSize]);

  const paginatedOverrideLogs = useMemo(() => {
    const start = (ovrPage - 1) * ovrPageSize;
    return overrideLogs.slice(start, start + ovrPageSize);
  }, [overrideLogs, ovrPage, ovrPageSize]);

  if (!hasRoleOrAdmin(resolveRoles(role, roles), 'director', 'planning')) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-slate-600" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Admin, Director, or Planning Clearance Required · Financial Valuation
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Raw material unit pricing, FG Sales Order valuation, stock aging analysis, and
              physical override variance reports are restricted to Plant Admin, Managing Director,
              and Planning &amp; Purchase accounts.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Inventory Valuation</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrencyINR(totalInventoryValue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            RM {formatCurrencyINR(totalRmValue)}
            {totalSfgValue > 0 ? ` · SFG ${formatCurrencyINR(totalSfgValue)}` : ''} · FG{' '}
            {formatCurrencyINR(totalFgValue)}
          </div>
        </div>
        <div className="bg-white border border-red-200 rounded-lg p-4">
          <div className="text-xs font-medium text-red-700">FG Valuation (Sales Order Price)</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrencyINR(totalFgValue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Calculated from latest Sales Order FG rates
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Inward / Outward Posted</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {movementSummary.inwardCount}
            <span className="text-sm text-slate-400 mx-1">/</span>
            <span className="text-red-700">{movementSummary.outwardCount}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Supplier GRN / Shop-floor issues</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Admin Stock Overrides</div>
          <div className="mt-1.5 text-2xl font-semibold text-amber-700 font-mono tabular-nums">
            {movementSummary.overrideCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Physical audit adjustments</div>
        </div>
      </div>

      {/* Stock Aging Analysis across MPKS, MPKP, and MPKW (RM & FG) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-red-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                Stock Aging Analysis · Non-Moving Duration (MPKS · MPKP · MPKW)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracks how long each Raw Material (RM) and Finished Good (FG) has not physically
              moved at Store (MPKS), Production (MPKP), and Warehouse (MPKW).
            </p>
          </div>
          <button
            type="button"
            onClick={() => exportAgingStockExcel(sortedAgingRows)}
            disabled={filteredAgingRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Aging Excel</span>
          </button>
        </div>

        {/* Aging Bucket KPI Cards */}
        <div className="p-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {AGING_BUCKETS.map((b) => {
            const stat = agingBucketStats[b.id];
            const isSelected = agingBucket === b.id;
            const accent =
              b.id === '90_PLUS'
                ? {
                    border: isSelected ? 'border-red-600 ring-1 ring-red-600' : 'border-red-200',
                    label: 'text-red-700',
                    value: stat.count > 0 ? 'text-red-700' : 'text-slate-900',
                  }
                : b.id === '61_90'
                  ? {
                      border: isSelected
                        ? 'border-orange-600 ring-1 ring-orange-600'
                        : 'border-orange-200',
                      label: 'text-orange-700',
                      value: stat.count > 0 ? 'text-orange-700' : 'text-slate-900',
                    }
                  : b.id === '31_60'
                    ? {
                        border: isSelected
                          ? 'border-amber-600 ring-1 ring-amber-600'
                          : 'border-amber-200',
                        label: 'text-amber-800',
                        value: stat.count > 0 ? 'text-amber-700' : 'text-slate-900',
                      }
                    : {
                        border: isSelected
                          ? 'border-emerald-600 ring-1 ring-emerald-600'
                          : 'border-slate-200',
                        label: 'text-emerald-700',
                        value: 'text-slate-900',
                      };

            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setAgingBucket(isSelected ? 'ALL' : b.id);
                  setAgingPage(1);
                }}
                className={`text-left bg-white border ${accent.border} rounded-lg p-3.5 hover:shadow-2xs transition-all`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${accent.label}`}>
                    {b.label} · {b.statusText}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                    {stat.count} SKU{stat.count === 1 ? '' : 's'}
                  </span>
                </div>
                <div className={`mt-1.5 text-lg font-semibold font-mono tabular-nums ${accent.value}`}>
                  {formatCurrencyINR(stat.value)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {isSelected ? 'Filtered · Click to show all' : 'Click to filter bucket'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Filters Bar */}
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Location Filter */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md border border-slate-200">
              {(
                [
                  { id: 'ALL', label: `All (${agingLocationCounts.ALL})` },
                  { id: 'MPKS', label: `MPKS Store (${agingLocationCounts.MPKS})` },
                  { id: 'MPKP', label: `MPKP Prod (${agingLocationCounts.MPKP})` },
                  { id: 'MPKW', label: `MPKW Whse (${agingLocationCounts.MPKW})` },
                ] as const
              ).map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => {
                    setAgingLocation(loc.id);
                    setAgingPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    agingLocation === loc.id
                      ? 'bg-[#0B1220] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {loc.label}
                </button>
              ))}
            </div>

            {/* Category Filter (RM / SFG / FG) */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md border border-slate-200">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'RM', label: 'RM' },
                  { id: 'SFG', label: 'SFG' },
                  { id: 'FG', label: 'FG' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setAgingCategory(cat.id);
                    setAgingPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    agingCategory === cat.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {agingBucket !== 'ALL' && (
              <button
                type="button"
                onClick={() => {
                  setAgingBucket('ALL');
                  setAgingPage(1);
                }}
                className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors"
              >
                Clear Bucket Filter
              </button>
            )}
          </div>

          <div className="relative w-full xl:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={agingSearch}
              onChange={(e) => {
                setAgingSearch(e.target.value);
                setAgingPage(1);
              }}
              placeholder="Search code, description, location..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0070F2]"
              aria-label="Search aging stock"
            />
          </div>
        </div>

        {/* Aging Stock Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <SortableTh
                  sortKey="sku"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  defaultDirection="asc"
                  className="py-2.5 px-4 whitespace-nowrap"
                >
                  Code
                </SortableTh>
                <SortableTh
                  sortKey="category"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  defaultDirection="asc"
                  className="py-2.5 px-4 whitespace-nowrap"
                >
                  Type
                </SortableTh>
                <SortableTh
                  sortKey="name"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  defaultDirection="asc"
                  className="py-2.5 px-4"
                >
                  Description
                </SortableTh>
                <SortableTh
                  sortKey="location"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  defaultDirection="asc"
                  className="py-2.5 px-4 whitespace-nowrap"
                >
                  Location
                </SortableTh>
                <SortableTh
                  sortKey="unit"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  defaultDirection="asc"
                  className="py-2.5 px-4 whitespace-nowrap"
                >
                  UOM
                </SortableTh>
                <SortableTh
                  sortKey="totalQty"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  align="right"
                  className="py-2.5 px-4 text-right whitespace-nowrap"
                >
                  Stock Qty
                </SortableTh>
                <SortableTh
                  sortKey="stockValue"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  align="right"
                  className="py-2.5 px-4 text-right whitespace-nowrap"
                >
                  Stock Value (₹)
                </SortableTh>
                <SortableTh
                  sortKey="lastMovedAt"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  className="py-2.5 px-4 whitespace-nowrap"
                >
                  Last Moved
                </SortableTh>
                <SortableTh
                  sortKey="daysIdle"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  align="right"
                  className="py-2.5 px-4 text-right whitespace-nowrap"
                >
                  Not Moved (Days)
                </SortableTh>
                <SortableTh
                  sortKey="bucket"
                  sort={agingSort}
                  onSort={handleAgingSort}
                  className="py-2.5 px-4 whitespace-nowrap"
                >
                  Aging Bucket
                </SortableTh>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paginatedAgingRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 px-4 text-center text-sm text-slate-500">
                    No stocked materials match the selected location, type, or aging bucket filter.
                  </td>
                </tr>
              ) : (
                paginatedAgingRows.map((row) => (
                  <tr key={row.rowKey} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                      {row.sku}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                          row.isFg
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : row.isSfg
                              ? 'bg-violet-50 text-violet-800 border border-violet-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {row.category}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 min-w-[200px]">
                      {row.name}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{row.location}</span>
                      <span className="text-slate-400"> · {row.locationDepartment}</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {row.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatNumber(row.totalQty)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatCurrencyINR(row.stockValue)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      <div>{formatTimestamp(row.lastMovedAt)}</div>
                      {row.lastMovementCode && (
                        <div className="text-[10px] text-slate-400">
                          MvT {row.lastMovementCode}
                        </div>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        row.bucket === '90_PLUS'
                          ? 'text-red-700'
                          : row.bucket === '61_90'
                            ? 'text-orange-700'
                            : row.bucket === '31_60'
                              ? 'text-amber-700'
                              : 'text-slate-800'
                      }`}
                    >
                      {formatAgingDaysText(row.daysIdle)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          row.bucket === '90_PLUS'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : row.bucket === '61_90'
                              ? 'bg-orange-50 text-orange-700 border-orange-200'
                              : row.bucket === '31_60'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {row.bucketLabel} ({row.statusText})
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          totalItems={filteredAgingRows.length}
          currentPage={agingPage}
          pageSize={agingPageSize}
          onPageChange={setAgingPage}
          onPageSizeChange={(s) => {
            setAgingPageSize(s);
            setAgingPage(1);
          }}
          pageSizeOptions={[25, 50, 100, 250]}
          itemLabel="location stock entries"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              RM &amp; FG Stock, Quality Inspection &amp; Bloc Loc Valuation
            </h2>
            <span className="text-[11px] text-slate-500">
              FG priced from latest Sales Order rate
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <SortableTh
                    sortKey="sku"
                    sort={valSort}
                    onSort={handleValSort}
                    defaultDirection="asc"
                    className="py-2.5 px-4"
                  >
                    Code &amp; Description
                  </SortableTh>
                  <SortableTh
                    sortKey="rate"
                    sort={valSort}
                    onSort={handleValSort}
                    align="right"
                    className="py-2.5 px-4 text-right whitespace-nowrap"
                  >
                    Rate Basis
                  </SortableTh>
                  <SortableTh
                    sortKey="share"
                    sort={valSort}
                    onSort={handleValSort}
                    align="right"
                    className="py-2.5 px-4 text-right whitespace-nowrap"
                  >
                    Share
                  </SortableTh>
                  <SortableTh
                    sortKey="value"
                    sort={valSort}
                    onSort={handleValSort}
                    align="right"
                    className="py-2.5 px-4 text-right whitespace-nowrap"
                  >
                    Stock Valuation
                  </SortableTh>
                  <SortableTh
                    sortKey="qiValue"
                    sort={valSort}
                    onSort={handleValSort}
                    align="right"
                    className="py-2.5 px-4 text-right whitespace-nowrap"
                  >
                    Qual Insp. Value
                  </SortableTh>
                  <SortableTh
                    sortKey="blocValue"
                    sort={valSort}
                    onSort={handleValSort}
                    align="right"
                    className="py-2.5 px-4 text-right whitespace-nowrap"
                  >
                    Bloc Loc Value
                  </SortableTh>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedValuationRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs text-slate-500">{row.sku}</span>
                        <span
                          className={`text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded ${
                            row.isFg
                              ? 'bg-red-50 text-red-700'
                              : row.isSfg
                                ? 'bg-violet-50 text-violet-800'
                                : row.category === 'CONSUMABLES'
                                  ? 'bg-teal-50 text-teal-800'
                                  : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.category}
                        </span>
                      </div>
                      <div className="font-medium text-slate-900">{row.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        Qty: {row.stockLabel}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-800">
                        {formatCurrencyINR(row.rate)}/{row.unit}
                      </div>
                      <div className="text-[10px] font-sans text-slate-500 mt-0.5">
                        {row.isFg && row.priceSource === 'SALES_ORDER'
                          ? `SO · ${row.soNumber}`
                          : row.priceSource === 'INWARD'
                            ? 'Latest Inward Invoice Rate'
                            : row.isFg
                              ? 'Master FG Rate'
                              : row.isSfg
                                ? 'SFG Rate (Materials List)'
                                : row.category === 'CONSUMABLES'
                                  ? 'Consumables Cost'
                                  : 'RM Cost'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.share.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatCurrencyINR(row.value)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        row.qiValue > 0 ? 'text-amber-700' : 'text-slate-400'
                      }`}
                    >
                      {formatCurrencyINR(row.qiValue)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        row.blocValue > 0 ? 'text-red-700' : 'text-slate-400'
                      }`}
                    >
                      {formatCurrencyINR(row.blocValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar
            totalItems={materialValuationRows.length}
            currentPage={valPage}
            pageSize={valPageSize}
            onPageChange={setValPage}
            onPageSizeChange={(s) => {
              setValPageSize(s);
              setValPage(1);
            }}
            pageSizeOptions={[50, 100, 250]}
            itemLabel="materials"
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Admin Stock Override &amp; Physical Variance Log
            </h2>
          </div>
          {overrideLogs.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              No manual admin stock overrides have been recorded.
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-200">
                {paginatedOverrideLogs.map((log) => {
                  const delta = log.resultingStock - log.previousStock;
                  return (
                    <div key={log.id} className="p-4 flex items-start justify-between gap-4">
                      <div>
                        <div className="text-xs font-mono text-slate-600">
                          {log.sku} · {formatTimestamp(log.timestamp)}
                        </div>
                        <div className="text-sm font-medium text-slate-900 mt-0.5">
                          {log.materialName}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">{log.remarks}</div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Authorized by {log.operatorName}
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs tabular-nums whitespace-nowrap shrink-0">
                        <div
                          className={`font-semibold ${
                            delta >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {delta >= 0 ? '+' : ''}
                          {formatNumber(delta)} {log.unit}
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          {formatNumber(log.previousStock)} → {formatNumber(log.resultingStock)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <PaginationBar
                totalItems={overrideLogs.length}
                currentPage={ovrPage}
                pageSize={ovrPageSize}
                onPageChange={setOvrPage}
                onPageSizeChange={(s) => {
                  setOvrPageSize(s);
                  setOvrPage(1);
                }}
                pageSizeOptions={[50, 100, 250]}
                itemLabel="overrides"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
