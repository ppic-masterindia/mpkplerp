import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  BookmarkCheck,
  Boxes,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Factory,
  Layers,
  Lock,
  PieChart as PieChartIcon,
  ShoppingBag,
  TrendingUp,
  Warehouse,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AdminNotification,
  AppTab,
  FgConfirmation,
  PlannedOrder,
  ProductionOrder,
  PurchaseOrder,
  RawMaterial,
  Role,
  SalesOrder,
  SfgConfirmation,
  Transaction,
} from '../types/inventory';
import { hasRole, resolveRoles } from '../utils/accessControl';
import { AGING_BUCKETS, buildAllLocationsAgingRows } from '../utils/aging';
import { getLocationQty, isFinishedGood } from '../utils/locations';
import { resolveTransactionMovementMeta } from '../utils/movementCodes';
import { evaluateMaterialMsl } from '../utils/msl';
import {
  buildOrderMetricsIndex,
  isDateOverdue,
} from '../utils/orderMetrics';
import { formatCurrencyINR, formatNumber, formatTimestamp } from '../utils/storage';
import { buildLatestFgSalesPriceMap, getEffectiveUnitPrice } from '../utils/valuation';
import { sortRows, useTableSort } from '../utils/tableSort';
import { SortableTh } from './SortableTh';

type TimeframeFilter = 'today' | '7d' | '30d' | 'all';
type TrendChartView = 'movements' | 'value';
type DonutChartView = 'location' | 'category';

interface DirectorDashboardProps {
  materials: RawMaterial[];
  salesOrders: SalesOrder[];
  plannedOrders: PlannedOrder[];
  productionOrders: ProductionOrder[];
  fgConfirmations: FgConfirmation[];
  sfgConfirmations?: SfgConfirmation[];
  purchaseOrders: PurchaseOrder[];
  transactions: Transaction[];
  notifications: AdminNotification[];
  role: Role;
  roles?: Role[];
  onNavigateTab: (tab: AppTab) => void;
  onJumpToMonitor: (query: string) => void;
  onJumpToPo: (poId: string) => void;
  onNavigateQualityGate: () => void;
}

const TIMEFRAME_OPTIONS: Array<{ id: TimeframeFilter; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'all', label: 'All Time' },
];

const CHART_COLORS = {
  blue: '#2563EB',
  indigo: '#4F46E5',
  violet: '#7C3AED',
  emerald: '#10B981',
  teal: '#0D9488',
  cyan: '#0EA5E9',
  amber: '#F59E0B',
  rose: '#E11D48',
  orange: '#EA580C',
  slate: '#334155',
};

const VENDOR_PALETTE = ['#2563EB', '#4F46E5', '#0D9488', '#7C3AED', '#EA580C'];

const AGING_COLORS: Record<string, string> = {
  '0_30': '#10B981',
  '31_60': '#0EA5E9',
  '61_90': '#F59E0B',
  '90_PLUS': '#E11D48',
};

function getTimeframeCutoffMs(tf: TimeframeFilter): number {
  if (tf === 'all') return 0;
  const now = new Date();
  if (tf === 'today') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }
  const days = tf === '7d' ? 7 : 30;
  return Date.now() - days * 86_400_000;
}

function formatCompactINR(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(1)}Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(1)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

function formatCompactQty(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return `${Math.round(val)}`;
}

function formatShortDateLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  return `${Number(parts[2])} ${monthNames[mIdx]}`;
}

function getIsoDateKey(isoOrDate?: string): string | null {
  if (!isoOrDate) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(isoOrDate)) return isoOrDate.slice(0, 10);
  const ms = Date.parse(isoOrDate);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

function getPoTotalValue(po: PurchaseOrder): number {
  if (typeof po.roundedTotal === 'number' && Number.isFinite(po.roundedTotal) && po.roundedTotal > 0) {
    return po.roundedTotal;
  }
  if (typeof po.grandTotal === 'number' && Number.isFinite(po.grandTotal) && po.grandTotal > 0) {
    return po.grandTotal;
  }
  return po.items.reduce(
    (sum, item) => sum + Number(item.orderedQty || 0) * Number(item.unitPrice || 0),
    0
  );
}

function getSoTotalValue(so: SalesOrder): number {
  if (typeof so.roundedTotal === 'number' && Number.isFinite(so.roundedTotal) && so.roundedTotal > 0) {
    return so.roundedTotal;
  }
  if (typeof so.grandTotal === 'number' && Number.isFinite(so.grandTotal) && so.grandTotal > 0) {
    return so.grandTotal;
  }
  return (so.orderedQty || 0) * (so.unitPrice || 0);
}

function getMovementCodeColorClass(code: string): string {
  switch (code) {
    case '101':
    case '561':
      return 'text-emerald-700';
    case '261':
    case '262':
    case '263':
      return 'text-blue-700';
    case '131':
    case '311':
      return 'text-indigo-700';
    case '321':
    case '343':
      return 'text-teal-700';
    case '601':
      return 'text-violet-700';
    case '350':
    case '344':
    case '551':
    case '122':
      return 'text-rose-700';
    default:
      return 'text-slate-700';
  }
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
}

const ChartTooltipCard: React.FC<{
  active?: boolean;
  label?: string;
  payload?: CustomTooltipPayloadItem[];
  valueMode?: 'currency' | 'number' | 'mixed';
}> = ({ active, label, payload, valueMode = 'number' }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-[#0B1220] text-white border border-slate-700/90 rounded-lg px-3 py-2.5 shadow-lg text-xs min-w-[160px]">
      {label && (
        <div className="font-mono text-[11px] font-semibold text-slate-300 pb-1.5 mb-1.5 border-b border-slate-700/80">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = Number(entry.value || 0);
          const isCurr =
            valueMode === 'currency' ||
            (valueMode === 'mixed' &&
              (entry.dataKey === 'stockValue' || (entry.name || '').includes('₹')));
          return (
            <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-200">
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: entry.color || '#60A5FA' }}
                />
                <span className="truncate">{entry.name}</span>
              </span>
              <span className="font-mono font-semibold tabular-nums text-white">
                {isCurr ? formatCurrencyINR(val) : formatNumber(val)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface StageSummaryItem {
  key: 'PRESSED' | 'POLISHED' | 'FG';
  stage: string;
  shortLabel: string;
  color: string;
  accentBar: string;
  badgeBg: string;
  badgeText: string;
  entries: number;
  yieldQty: number;
  scrapQty: number;
  pctOfEntries: number;
  pctOfQty: number;
}

const StageChartTooltipCard: React.FC<{
  active?: boolean;
  label?: string;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    payload?: StageSummaryItem;
  }>;
  mode: 'summary' | 'trend';
  metric: 'qty' | 'entries';
}> = ({ active, label, payload, mode, metric }) => {
  if (!active || !payload || payload.length === 0) return null;

  if (mode === 'summary' && payload[0]?.payload) {
    const item = payload[0].payload;
    return (
      <div className="bg-[#0B1220] text-white border border-slate-700/90 rounded-xl px-3.5 py-2.5 shadow-xl text-xs min-w-[195px]">
        <div className="flex items-center gap-2 pb-1.5 mb-1.5 border-b border-slate-700/80">
          <span
            className="w-2.5 h-2.5 rounded-xs shrink-0"
            style={{ backgroundColor: item.color }}
          />
          <span className="font-semibold text-white">{item.stage}</span>
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300">Entries Done</span>
            <span className="font-mono font-semibold tabular-nums text-sky-300">
              {formatNumber(item.entries)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300">Yield Qty</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-300">
              {formatNumber(item.yieldQty)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300">Scrap Qty</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                item.scrapQty > 0 ? 'text-rose-300' : 'text-slate-400'
              }`}
            >
              {formatNumber(item.scrapQty)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#0B1220] text-white border border-slate-700/90 rounded-xl px-3.5 py-2.5 shadow-xl text-xs min-w-[180px]">
      {label && (
        <div className="font-mono text-[11px] font-semibold text-slate-300 pb-1.5 mb-1.5 border-b border-slate-700/80">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-200">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#60A5FA' }}
              />
              <span className="truncate">{entry.name}</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-white">
              {formatNumber(Number(entry.value || 0))}{' '}
              <span className="text-[10px] font-normal text-slate-400">
                {metric === 'qty' ? 'pcs' : 'ent'}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const DirectorDashboard: React.FC<DirectorDashboardProps> = ({
  materials,
  salesOrders,
  plannedOrders,
  productionOrders,
  fgConfirmations,
  sfgConfirmations = [],
  purchaseOrders,
  transactions,
  notifications,
  role,
  roles,
  onNavigateTab,
  onJumpToMonitor,
  onJumpToPo,
  onNavigateQualityGate,
}) => {
  const activeRoles = resolveRoles(role, roles);
  const canAccess = hasRole(activeRoles, 'admin', 'director');
  const canAccessNotifications = hasRole(activeRoles, 'admin', 'director');

  const [timeframe, setTimeframe] = useState<TimeframeFilter>('30d');
  const [trendView, setTrendView] = useState<TrendChartView>('movements');
  const [donutView, setDonutView] = useState<DonutChartView>('location');
  const [stageMetricView, setStageMetricView] = useState<'qty' | 'entries'>('qty');
  const [stageChartLayout, setStageChartLayout] = useState<'summary' | 'trend'>('summary');

  const fgSalesPriceMap = useMemo(
    () => buildLatestFgSalesPriceMap(salesOrders),
    [salesOrders]
  );

  const materialPriceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < materials.length; i += 1) {
      const m = materials[i];
      map.set(m.id, getEffectiveUnitPrice(m, fgSalesPriceMap).unitPrice);
    }
    return map;
  }, [materials, fgSalesPriceMap]);

  // 1. Inventory & Location Capital Breakdown (MPKS, MPKP, MPKW)
  const inventoryStats = useMemo(() => {
    let totalRmValue = 0;
    let totalFgValue = 0;
    let totalHoldValue = 0;

    let mpksUnrestVal = 0;
    let mpksReserveVal = 0;
    let mpksQiVal = 0;
    let mpksBlocVal = 0;
    let mpksSkuCount = 0;
    let mpksQiQty = 0;
    let mpksQiCount = 0;
    let mpksReservedSkuCount = 0;

    let mpkpUnrestVal = 0;
    let mpkpReserveVal = 0;
    let mpkpQiVal = 0;
    let mpkpBlocVal = 0;
    let mpkpSkuCount = 0;
    let mpkpQiQty = 0;
    let mpkpQiCount = 0;
    let mpkpReservedSkuCount = 0;

    let mpkwUnrestVal = 0;
    let mpkwReserveVal = 0;
    let mpkwBlocVal = 0;
    let mpkwReturnVal = 0;
    let mpkwReworkVal = 0;
    let mpkwSkuCount = 0;
    let mpkwReservedSkuCount = 0;

    let belowMslCount = 0;
    let belowMslRmCount = 0;
    let belowMslFgCount = 0;

    const reservedRmIds = new Set<string>();

    for (let i = 0; i < materials.length; i += 1) {
      const m = materials[i];
      const isFg = isFinishedGood(m);
      const rate = materialPriceMap.get(m.id) || 0;

      const mpksU = getLocationQty(m, 'MPKS', 'UNRESTRICTED');
      const mpksR = getLocationQty(m, 'MPKS', 'RESERVE');
      const mpksQ = getLocationQty(m, 'MPKS', 'QUAL_INS');
      const mpksB = getLocationQty(m, 'MPKS', 'BLOC_LOC');

      const mpkpU = getLocationQty(m, 'MPKP', 'UNRESTRICTED');
      const mpkpR = getLocationQty(m, 'MPKP', 'RESERVE');
      const mpkpQ = getLocationQty(m, 'MPKP', 'QUAL_INS');
      const mpkpB = getLocationQty(m, 'MPKP', 'BLOC_LOC');

      const mpkwU = getLocationQty(m, 'MPKW', 'UNRESTRICTED');
      const mpkwR = getLocationQty(m, 'MPKW', 'RESERVE');
      const mpkwB = getLocationQty(m, 'MPKW', 'BLOC_LOC');
      const mpkwRet = getLocationQty(m, 'MPKW', 'RETURN');
      const mpkwRwk = getLocationQty(m, 'MPKW', 'REWORK');

      if (mpksU + mpksQ + mpksB + mpksR > 0) mpksSkuCount += 1;
      if (mpkpU + mpkpQ + mpkpB + mpkpR > 0) mpkpSkuCount += 1;
      if (mpkwU + mpkwR + mpkwB + mpkwRet + mpkwRwk > 0) mpkwSkuCount += 1;

      // For MPKS & MPKP, reserve is an earmark inside unrestricted; separate free vs reserved for stacked visual clarity
      const mpksEarmarkedVal = Math.min(mpksU, mpksR) * rate;
      const mpksFreeVal = Math.max(0, mpksU - mpksR) * rate;
      mpksUnrestVal += mpksFreeVal;
      mpksReserveVal += mpksEarmarkedVal;
      mpksQiVal += mpksQ * rate;
      mpksBlocVal += mpksB * rate;

      const mpkpEarmarkedVal = Math.min(mpkpU, mpkpR) * rate;
      const mpkpFreeVal = Math.max(0, mpkpU - mpkpR) * rate;
      mpkpUnrestVal += mpkpFreeVal;
      mpkpReserveVal += mpkpEarmarkedVal;
      mpkpQiVal += mpkpQ * rate;
      mpkpBlocVal += mpkpB * rate;

      mpkwUnrestVal += mpkwU * rate;
      mpkwReserveVal += mpkwR * rate;
      mpkwBlocVal += mpkwB * rate;
      mpkwReturnVal += mpkwRet * rate;
      mpkwReworkVal += mpkwRwk * rate;

      if (mpksQ > 0) {
        mpksQiCount += 1;
        mpksQiQty += mpksQ;
      }
      if (mpkpQ > 0) {
        mpkpQiCount += 1;
        mpkpQiQty += mpkpQ;
      }

      if (mpksR > 0) {
        mpksReservedSkuCount += 1;
        reservedRmIds.add(m.id);
      }
      if (mpkpR > 0) {
        mpkpReservedSkuCount += 1;
        reservedRmIds.add(m.id);
      }
      if (mpkwR > 0) {
        mpkwReservedSkuCount += 1;
      }

      const activeVal = isFg
        ? (mpkwU + mpkwR + mpkwRwk + mpkpU) * rate
        : (mpksU + mpkpU + mpkwU + mpkwRwk) * rate;
      const holdVal = (mpksQ + mpksB + mpkpQ + mpkpB + mpkwB + mpkwRet) * rate;
      totalHoldValue += holdVal;

      if (isFg) {
        totalFgValue += activeVal;
      } else {
        totalRmValue += activeVal;
      }

      const msl = evaluateMaterialMsl(m);
      if (msl.isBelowMsl) {
        belowMslCount += 1;
        if (isFg) belowMslFgCount += 1;
        else belowMslRmCount += 1;
      }
    }

    const mpksTotalVal = mpksUnrestVal + mpksReserveVal + mpksQiVal + mpksBlocVal;
    const mpkpTotalVal = mpkpUnrestVal + mpkpReserveVal + mpkpQiVal + mpkpBlocVal;
    const mpkwTotalVal = mpkwUnrestVal + mpkwReserveVal + mpkwReworkVal + mpkwBlocVal + mpkwReturnVal;
    const totalPlantCapital = mpksTotalVal + mpkpTotalVal + mpkwTotalVal;

    const locationStackedData = [
      {
        location: 'MPKS · Store',
        Unrestricted: Math.round(mpksUnrestVal),
        Reserved: Math.round(mpksReserveVal),
        'Qual Ins': Math.round(mpksQiVal),
        'Blocked / Ret': Math.round(mpksBlocVal),
      },
      {
        location: 'MPKP · Prod',
        Unrestricted: Math.round(mpkpUnrestVal),
        Reserved: Math.round(mpkpReserveVal),
        'Qual Ins': Math.round(mpkpQiVal),
        'Blocked / Ret': Math.round(mpkpBlocVal),
      },
      {
        location: 'MPKW · Whse',
        Unrestricted: Math.round(mpkwUnrestVal + mpkwReworkVal),
        Reserved: Math.round(mpkwReserveVal),
        'Qual Ins': 0,
        'Blocked / Ret': Math.round(mpkwBlocVal + mpkwReturnVal),
      },
    ];

    const locationDonutData = [
      { name: 'Store (MPKS)', value: Math.round(mpksTotalVal), color: CHART_COLORS.blue },
      { name: 'Production (MPKP)', value: Math.round(mpkpTotalVal), color: CHART_COLORS.indigo },
      { name: 'Warehouse (MPKW)', value: Math.round(mpkwTotalVal), color: CHART_COLORS.emerald },
    ].filter((d) => d.value > 0);

    const categoryDonutData = [
      { name: 'Raw Materials (RM)', value: Math.round(totalRmValue), color: CHART_COLORS.blue },
      { name: 'Finished Goods (FG)', value: Math.round(totalFgValue), color: CHART_COLORS.emerald },
      { name: 'QI / Hold / Returns', value: Math.round(totalHoldValue), color: CHART_COLORS.amber },
    ].filter((d) => d.value > 0);

    return {
      totalPlantCapital,
      totalRmValue,
      totalFgValue,
      mpksTotalVal,
      mpksSkuCount,
      mpksQiQty,
      mpksQiCount,
      mpksReservedSkuCount,
      mpkpTotalVal,
      mpkpSkuCount,
      mpkpQiQty,
      mpkpQiCount,
      mpkpReservedSkuCount,
      mpkwTotalVal,
      mpkwSkuCount,
      mpkwReservedSkuCount,
      reservedRmSkuCount: reservedRmIds.size,
      belowMslCount,
      belowMslRmCount,
      belowMslFgCount,
      locationStackedData,
      locationDonutData,
      categoryDonutData,
    };
  }, [materials, materialPriceMap]);

  // 2. Sales Orders, Planned Orders & Production Orders Pipeline
  const orderPipeline = useMemo(() => {
    let totalSoValue = 0;
    let openSoValue = 0;
    let openSoCount = 0;
    let completedSoCount = 0;
    let overdueSoCount = 0;
    let totalSoOrderedQty = 0;
    let totalSoCompletedQty = 0;

    const metricsIndex = buildOrderMetricsIndex(
      salesOrders,
      plannedOrders,
      productionOrders,
      fgConfirmations
    );

    for (let i = 0; i < salesOrders.length; i += 1) {
      const so = salesOrders[i];
      const metrics = metricsIndex.salesMetricsById.get(so.id)!;
      const val = getSoTotalValue(so);
      totalSoValue += val;
      totalSoOrderedQty += so.orderedQty || 0;
      totalSoCompletedQty += metrics.fgCompletedQty;

      if (metrics.status === 'COMPLETED') {
        completedSoCount += 1;
      } else {
        openSoCount += 1;
        openSoValue += val;
        if (isDateOverdue(so.deliveryDate, false)) {
          overdueSoCount += 1;
        }
      }
    }

    let pendingPlanCount = 0;
    for (let i = 0; i < plannedOrders.length; i += 1) {
      const pm = metricsIndex.planMetricsById.get(plannedOrders[i].id)!;
      if (pm.pendingReleaseQty > 0) pendingPlanCount += 1;
    }

    let activeProdCount = 0;
    let completedProdCount = 0;
    let overdueProdCount = 0;
    let totalProdCompletedQty = 0;
    let totalProdScrapQty = 0;

    const activeProdRows: Array<{
      order: ProductionOrder;
      completedQty: number;
      pendingQty: number;
      scrapQty: number;
      completionPct: number;
      status: 'RELEASED' | 'PARTIAL' | 'COMPLETED' | 'SHORT_CLOSED';
      isOverdue: boolean;
    }> = [];

    for (let i = 0; i < productionOrders.length; i += 1) {
      const po = productionOrders[i];
      const m = metricsIndex.prodMetricsById.get(po.id)!;
      totalProdCompletedQty += m.completedQty;
      totalProdScrapQty += m.scrapQty;

      const isClosed = m.status === 'COMPLETED' || m.status === 'SHORT_CLOSED';
      const overdue = isDateOverdue(po.dueDate, isClosed);
      if (isClosed) {
        completedProdCount += 1;
      } else {
        activeProdCount += 1;
        if (overdue) overdueProdCount += 1;
      }

      activeProdRows.push({
        order: po,
        completedQty: m.completedQty,
        pendingQty: m.pendingQty,
        scrapQty: m.scrapQty,
        completionPct: m.completionPct,
        status: m.status,
        isOverdue: overdue,
      });
    }

    activeProdRows.sort((a, b) => {
      const aDone = a.status === 'COMPLETED' || a.status === 'SHORT_CLOSED' ? 1 : 0;
      const bDone = b.status === 'COMPLETED' || b.status === 'SHORT_CLOSED' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return (a.order.dueDate || '').localeCompare(b.order.dueDate || '');
    });

    const soFulfillmentPct =
      totalSoOrderedQty > 0
        ? Math.min(100, Math.round((totalSoCompletedQty / totalSoOrderedQty) * 100))
        : 0;

    return {
      totalSoValue,
      openSoValue,
      openSoCount,
      completedSoCount,
      overdueSoCount,
      soFulfillmentPct,
      pendingPlanCount,
      activeProdCount,
      completedProdCount,
      overdueProdCount,
      totalProdCompletedQty,
      totalProdScrapQty,
      activeProdRows: activeProdRows.slice(0, 8),
    };
  }, [salesOrders, plannedOrders, productionOrders, fgConfirmations]);

  const { sort: prodSchedSort, onSort: handleProdSchedSort } = useTableSort<
    'prodOrder' | 'fg' | 'orderQty' | 'completedQty' | 'unit' | 'dueDate' | 'progress'
  >(null);

  const sortedActiveProdRows = useMemo(
    () =>
      sortRows(orderPipeline.activeProdRows, prodSchedSort, {
        prodOrder: (r) => r.order.prodOrderNumber,
        fg: (r) => `${r.order.sku} ${r.order.materialName}`,
        orderQty: (r) => r.order.orderQty,
        completedQty: (r) => r.completedQty,
        unit: (r) => r.order.unit,
        dueDate: (r) => r.order.dueDate,
        progress: (r) => r.completionPct,
      }),
    [orderPipeline.activeProdRows, prodSchedSort]
  );

  // 3. Purchase Order & Top Vendor Chart Data
  const procurementStats = useMemo(() => {
    let openCount = 0;
    let partialCount = 0;
    let receivedCount = 0;
    let pendingApprovalCount = 0;
    let pendingApprovalValue = 0;
    let openCommitmentValue = 0;
    let totalPoValue = 0;
    const vendorTotals = new Map<string, { vendor: string; value: number; count: number }>();
    const pendingApprovalPos: PurchaseOrder[] = [];

    for (let i = 0; i < purchaseOrders.length; i += 1) {
      const po = purchaseOrders[i];
      const val = getPoTotalValue(po);
      totalPoValue += val;

      if (po.status === 'OPEN') {
        openCount += 1;
        openCommitmentValue += val;
      } else if (po.status === 'PARTIAL') {
        partialCount += 1;
        openCommitmentValue += val;
      } else {
        receivedCount += 1;
      }

      if (po.approvalStatus === 'PENDING_ADMIN') {
        pendingApprovalCount += 1;
        pendingApprovalValue += val;
        pendingApprovalPos.push(po);
      }

      const vendorKey = (po.supplier || 'Unspecified Vendor').trim();
      const prev = vendorTotals.get(vendorKey);
      vendorTotals.set(vendorKey, {
        vendor: vendorKey,
        value: (prev?.value || 0) + val,
        count: (prev?.count || 0) + 1,
      });
    }

    const topVendors = Array.from(vendorTotals.values())
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)
      .map((v, idx) => ({
        ...v,
        shortName: v.vendor.length > 20 ? `${v.vendor.slice(0, 19)}…` : v.vendor,
        value: Math.round(v.value),
        color: VENDOR_PALETTE[idx % VENDOR_PALETTE.length],
      }));

    return {
      openCount,
      partialCount,
      receivedCount,
      pendingApprovalCount,
      pendingApprovalValue,
      pendingApprovalPos,
      openCommitmentValue,
      totalPoValue,
      topVendors,
    };
  }, [purchaseOrders]);

  // 4. Stock Aging Chart Data (MPKS, MPKP, MPKW)
  const agingSummary = useMemo(() => {
    const rows = buildAllLocationsAgingRows(materials, transactions, salesOrders);
    const bucketMap: Record<string, { value: number; count: number }> = {
      '0_30': { value: 0, count: 0 },
      '31_60': { value: 0, count: 0 },
      '61_90': { value: 0, count: 0 },
      '90_PLUS': { value: 0, count: 0 },
    };

    let over60Count = 0;
    let over60Value = 0;
    let over90Count = 0;
    let over90Value = 0;

    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      bucketMap[r.bucket].value += r.stockValue;
      bucketMap[r.bucket].count += 1;
      if (r.bucket === '61_90' || r.bucket === '90_PLUS') {
        over60Count += 1;
        over60Value += r.stockValue;
      }
      if (r.bucket === '90_PLUS') {
        over90Count += 1;
        over90Value += r.stockValue;
      }
    }

    const chartData = AGING_BUCKETS.map((b) => ({
      id: b.id,
      label: b.shortLabel,
      status: b.statusText,
      stockValue: Math.round(bucketMap[b.id].value),
      lotCount: bucketMap[b.id].count,
      color: AGING_COLORS[b.id],
    }));

    return {
      over60Count,
      over60Value,
      over90Count,
      over90Value,
      chartData,
    };
  }, [materials, transactions, salesOrders]);

  // 5. Time-Series Trendlines (Movements, Financial Value, and KPI Sparklines)
  const { trendSeries, activityStats, kpiSparklines } = useMemo(() => {
    const cutoff = getTimeframeCutoffMs(timeframe);
    const scopedTxns =
      cutoff === 0
        ? transactions
        : transactions.filter((t) => {
            const ms = Date.parse(t.timestamp);
            return Number.isFinite(ms) && ms >= cutoff;
          });

    const scopedConfirmations =
      cutoff === 0
        ? fgConfirmations
        : fgConfirmations.filter((c) => {
            const ms = Date.parse(c.timestamp);
            return Number.isFinite(ms) && ms >= cutoff;
          });

    let fgConfirmedQty = 0;
    for (let i = 0; i < scopedConfirmations.length; i += 1) {
      fgConfirmedQty += scopedConfirmations[i].yieldQty || 0;
    }

    // Build chronological buckets for the selected timeframe
    type BucketRow = {
      key: string;
      label: string;
      inwardQty: number;
      issueQty: number;
      fgOutputQty: number;
      dispatchQty: number;
      totalActivity: number;
      salesValue: number;
      poValue: number;
      movementValue: number;
      alertEvents: number;
    };

    const buckets: BucketRow[] = [];
    const bucketByKey = new Map<string, BucketRow>();

    const makeEmptyBucket = (key: string, label: string): BucketRow => ({
      key,
      label,
      inwardQty: 0,
      issueQty: 0,
      fgOutputQty: 0,
      dispatchQty: 0,
      totalActivity: 0,
      salesValue: 0,
      poValue: 0,
      movementValue: 0,
      alertEvents: 0,
    });

    if (timeframe === 'today') {
      const slots = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'];
      slots.forEach((slot, idx) => {
        const row = makeEmptyBucket(String(idx), slot);
        buckets.push(row);
        bucketByKey.set(String(idx), row);
      });
    } else if (timeframe === '7d' || timeframe === '30d') {
      const daysCount = timeframe === '7d' ? 7 : 12;
      const stepDays = timeframe === '7d' ? 1 : 3;
      const now = new Date();
      const todayUtc = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      for (let i = daysCount - 1; i >= 0; i -= 1) {
        const d = new Date(todayUtc.getTime() - i * stepDays * 86_400_000);
        const iso = d.toISOString().slice(0, 10);
        const row = makeEmptyBucket(iso, formatShortDateLabel(iso));
        buckets.push(row);
        bucketByKey.set(iso, row);
      }
    } else {
      // All Time: collect all distinct dates from transactions, SOs, POs, and confirmations
      const dateSet = new Set<string>();
      transactions.forEach((t) => {
        const k = getIsoDateKey(t.timestamp);
        if (k) dateSet.add(k);
      });
      salesOrders.forEach((s) => {
        const k = getIsoDateKey(s.orderDate || s.createdAt);
        if (k) dateSet.add(k);
      });
      purchaseOrders.forEach((p) => {
        const k = getIsoDateKey(p.orderDate || p.createdAt);
        if (k) dateSet.add(k);
      });
      fgConfirmations.forEach((c) => {
        const k = getIsoDateKey(c.entryDate || c.timestamp);
        if (k) dateSet.add(k);
      });

      const sortedDates = Array.from(dateSet).sort();
      const chosen = sortedDates.slice(-12);
      if (chosen.length === 0) {
        const todayIso = new Date().toISOString().slice(0, 10);
        chosen.push(todayIso);
      }
      chosen.forEach((iso) => {
        const row = makeEmptyBucket(iso, formatShortDateLabel(iso));
        buckets.push(row);
        bucketByKey.set(iso, row);
      });
    }

    const resolveBucket = (isoOrTimestamp?: string): BucketRow | null => {
      if (!isoOrTimestamp || buckets.length === 0) return null;
      if (timeframe === 'today') {
        const ms = Date.parse(isoOrTimestamp);
        if (!Number.isFinite(ms) || ms < cutoff) return null;
        const hr = new Date(ms).getHours();
        const slotIdx = Math.min(5, Math.floor(hr / 4));
        return bucketByKey.get(String(slotIdx)) || null;
      }
      const key = getIsoDateKey(isoOrTimestamp);
      if (!key) return null;
      const direct = bucketByKey.get(key);
      if (direct) return direct;
      if (timeframe === '30d') {
        // Assign to nearest 3-day window bucket
        for (let i = buckets.length - 1; i >= 0; i -= 1) {
          if (key >= buckets[i].key) return buckets[i];
        }
        return null;
      }
      return null;
    };

    // Populate transaction quantities & values
    for (let i = 0; i < scopedTxns.length; i += 1) {
      const txn = scopedTxns[i];
      const b = resolveBucket(txn.timestamp);
      if (!b) continue;
      const code = resolveTransactionMovementMeta(txn).code;
      const qty = Number(txn.quantity || 0);
      const rate = txn.unitPrice || materialPriceMap.get(txn.materialId) || 0;
      const val = qty * rate;

      if (code === '101' || code === '561') {
        b.inwardQty += qty;
      } else if (code === '261' || code === '263') {
        b.issueQty += qty;
      } else if (code === '131' || code === '311') {
        b.fgOutputQty += qty;
      } else if (code === '601') {
        b.dispatchQty += qty;
      }
      if (code === '350' || code === '344' || code === '551') {
        b.alertEvents += 1;
      }

      b.totalActivity += qty;
      b.movementValue += val;
    }

    // Populate Sales Order value series
    for (let i = 0; i < salesOrders.length; i += 1) {
      const so = salesOrders[i];
      const b = resolveBucket(so.orderDate || so.createdAt);
      if (b) b.salesValue += getSoTotalValue(so);
    }

    // Populate PO spend series
    for (let i = 0; i < purchaseOrders.length; i += 1) {
      const po = purchaseOrders[i];
      const b = resolveBucket(po.orderDate || po.createdAt);
      if (b) b.poValue += getPoTotalValue(po);
    }

    // Populate notification events for alert sparkline
    for (let i = 0; i < notifications.length; i += 1) {
      const b = resolveBucket(notifications[i].timestamp);
      if (b) b.alertEvents += 1;
    }

    // Round values cleanly for chart tooltips
    const formattedSeries = buckets.map((b) => ({
      ...b,
      inwardQty: Number(b.inwardQty.toFixed(1)),
      issueQty: Number(b.issueQty.toFixed(1)),
      fgOutputQty: Number(b.fgOutputQty.toFixed(1)),
      dispatchQty: Number(b.dispatchQty.toFixed(1)),
      totalActivity: Number(b.totalActivity.toFixed(1)),
      salesValue: Math.round(b.salesValue),
      poValue: Math.round(b.poValue),
      movementValue: Math.round(b.movementValue),
    }));

    // Build smooth 6+ point sparkline data for the 4 KPI cards
    const sparkPoints =
      formattedSeries.length >= 2
        ? formattedSeries
        : [
            { ...formattedSeries[0], label: 'Prev' },
            formattedSeries[0],
          ];

    return {
      trendSeries: formattedSeries,
      activityStats: {
        scopedTxnsCount: scopedTxns.length,
        recentTxns: scopedTxns.slice(0, 10),
        fgConfirmedQty,
      },
      kpiSparklines: {
        capital: sparkPoints.map((p, idx) => ({ i: idx, v: p.movementValue + p.poValue })),
        sales: sparkPoints.map((p, idx) => ({ i: idx, v: p.salesValue })),
        production: sparkPoints.map((p, idx) => ({ i: idx, v: p.fgOutputQty + p.issueQty })),
        alerts: sparkPoints.map((p, idx) => ({ i: idx, v: p.alertEvents })),
      },
    };
  }, [
    transactions,
    fgConfirmations,
    salesOrders,
    purchaseOrders,
    notifications,
    timeframe,
    materialPriceMap,
  ]);

  // 5b. Stage Production Entry Analytics (Pressed SFG · Polished SFG · FG Entries)
  const stageEntryStats = useMemo(() => {
    const cutoff = getTimeframeCutoffMs(timeframe);
    const parseEntryMs = (timestamp?: string, entryDate?: string): number => {
      const tsMs = timestamp ? Date.parse(timestamp) : NaN;
      if (Number.isFinite(tsMs)) return tsMs;
      const dateMs = entryDate ? Date.parse(`${entryDate}T00:00:00`) : NaN;
      return dateMs;
    };
    const inScope = (timestamp?: string, entryDate?: string): boolean => {
      if (cutoff === 0) return true;
      const ms = parseEntryMs(timestamp, entryDate);
      return Number.isFinite(ms) && ms >= cutoff;
    };

    const scopedSfg = sfgConfirmations.filter((c) => inScope(c.timestamp, c.entryDate));
    const scopedFg = fgConfirmations.filter((c) => inScope(c.timestamp, c.entryDate));

    let pressedEntries = 0;
    let pressedYield = 0;
    let pressedScrap = 0;
    let polishedEntries = 0;
    let polishedYield = 0;
    let polishedScrap = 0;
    let fgEntries = 0;
    let fgYield = 0;
    let fgScrap = 0;

    for (let i = 0; i < scopedSfg.length; i += 1) {
      const c = scopedSfg[i];
      if (c.stage === 'PRESSED') {
        pressedEntries += 1;
        pressedYield += Number(c.yieldQty || 0);
        pressedScrap += Number(c.scrapQty || 0);
      } else if (c.stage === 'POLISHED') {
        polishedEntries += 1;
        polishedYield += Number(c.yieldQty || 0);
        polishedScrap += Number(c.scrapQty || 0);
      }
    }

    for (let i = 0; i < scopedFg.length; i += 1) {
      const c = scopedFg[i];
      fgEntries += 1;
      fgYield += Number(c.yieldQty || 0);
      fgScrap += Number(c.scrapQty || 0);
    }

    const totalEntries = pressedEntries + polishedEntries + fgEntries;
    const totalYieldQty = pressedYield + polishedYield + fgYield;
    const totalScrapQty = pressedScrap + polishedScrap + fgScrap;

    const summaryData: StageSummaryItem[] = [
      {
        key: 'PRESSED',
        stage: 'Pressed SFG',
        shortLabel: 'Pressed SFG',
        color: CHART_COLORS.cyan,
        accentBar: 'bg-sky-500',
        badgeBg: 'bg-sky-50',
        badgeText: 'text-sky-700',
        entries: pressedEntries,
        yieldQty: Math.round(pressedYield),
        scrapQty: Math.round(pressedScrap),
        pctOfEntries: totalEntries > 0 ? Math.round((pressedEntries / totalEntries) * 100) : 0,
        pctOfQty: totalYieldQty > 0 ? Math.round((pressedYield / totalYieldQty) * 100) : 0,
      },
      {
        key: 'POLISHED',
        stage: 'Polished SFG',
        shortLabel: 'Polished SFG',
        color: CHART_COLORS.indigo,
        accentBar: 'bg-indigo-500',
        badgeBg: 'bg-indigo-50',
        badgeText: 'text-indigo-700',
        entries: polishedEntries,
        yieldQty: Math.round(polishedYield),
        scrapQty: Math.round(polishedScrap),
        pctOfEntries: totalEntries > 0 ? Math.round((polishedEntries / totalEntries) * 100) : 0,
        pctOfQty: totalYieldQty > 0 ? Math.round((polishedYield / totalYieldQty) * 100) : 0,
      },
      {
        key: 'FG',
        stage: 'FG Entry',
        shortLabel: 'FG Entry',
        color: CHART_COLORS.emerald,
        accentBar: 'bg-emerald-500',
        badgeBg: 'bg-emerald-50',
        badgeText: 'text-emerald-700',
        entries: fgEntries,
        yieldQty: Math.round(fgYield),
        scrapQty: Math.round(fgScrap),
        pctOfEntries: totalEntries > 0 ? Math.round((fgEntries / totalEntries) * 100) : 0,
        pctOfQty: totalYieldQty > 0 ? Math.round((fgYield / totalYieldQty) * 100) : 0,
      },
    ];

    type StageBucket = {
      key: string;
      label: string;
      pressedQty: number;
      polishedQty: number;
      fgQty: number;
      pressedEntries: number;
      polishedEntries: number;
      fgEntries: number;
    };

    const buckets: StageBucket[] = [];
    const bucketMap = new Map<string, StageBucket>();
    const makeBucket = (key: string, label: string): StageBucket => ({
      key,
      label,
      pressedQty: 0,
      polishedQty: 0,
      fgQty: 0,
      pressedEntries: 0,
      polishedEntries: 0,
      fgEntries: 0,
    });

    if (timeframe === 'today') {
      const slots = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'];
      slots.forEach((slot, idx) => {
        const b = makeBucket(String(idx), slot);
        buckets.push(b);
        bucketMap.set(String(idx), b);
      });
    } else if (timeframe === '7d' || timeframe === '30d') {
      const daysCount = timeframe === '7d' ? 7 : 10;
      const stepDays = timeframe === '7d' ? 1 : 3;
      const now = new Date();
      const todayUtc = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      for (let i = daysCount - 1; i >= 0; i -= 1) {
        const d = new Date(todayUtc.getTime() - i * stepDays * 86_400_000);
        const iso = d.toISOString().slice(0, 10);
        const b = makeBucket(iso, formatShortDateLabel(iso));
        buckets.push(b);
        bucketMap.set(iso, b);
      }
    } else {
      const dateSet = new Set<string>();
      sfgConfirmations.forEach((c) => {
        const k = getIsoDateKey(c.entryDate || c.timestamp);
        if (k) dateSet.add(k);
      });
      fgConfirmations.forEach((c) => {
        const k = getIsoDateKey(c.entryDate || c.timestamp);
        if (k) dateSet.add(k);
      });
      const chosen = Array.from(dateSet).sort().slice(-10);
      if (chosen.length === 0) {
        chosen.push(new Date().toISOString().slice(0, 10));
      }
      chosen.forEach((iso) => {
        const b = makeBucket(iso, formatShortDateLabel(iso));
        buckets.push(b);
        bucketMap.set(iso, b);
      });
    }

    const resolveStageBucket = (timestamp?: string, entryDate?: string): StageBucket | null => {
      if (buckets.length === 0) return null;
      if (timeframe === 'today') {
        const ms = parseEntryMs(timestamp, entryDate);
        if (!Number.isFinite(ms) || ms < cutoff) return null;
        const slotIdx = Math.min(5, Math.floor(new Date(ms).getHours() / 4));
        return bucketMap.get(String(slotIdx)) || null;
      }
      const key = getIsoDateKey(entryDate || timestamp);
      if (!key) return null;
      const direct = bucketMap.get(key);
      if (direct) return direct;
      if (timeframe === '30d') {
        for (let i = buckets.length - 1; i >= 0; i -= 1) {
          if (key >= buckets[i].key) return buckets[i];
        }
      }
      return null;
    };

    for (let i = 0; i < scopedSfg.length; i += 1) {
      const c = scopedSfg[i];
      const b = resolveStageBucket(c.timestamp, c.entryDate);
      if (!b) continue;
      if (c.stage === 'PRESSED') {
        b.pressedQty += Number(c.yieldQty || 0);
        b.pressedEntries += 1;
      } else if (c.stage === 'POLISHED') {
        b.polishedQty += Number(c.yieldQty || 0);
        b.polishedEntries += 1;
      }
    }

    for (let i = 0; i < scopedFg.length; i += 1) {
      const c = scopedFg[i];
      const b = resolveStageBucket(c.timestamp, c.entryDate);
      if (!b) continue;
      b.fgQty += Number(c.yieldQty || 0);
      b.fgEntries += 1;
    }

    return {
      summaryData,
      trendData: buckets.map((b) => ({
        ...b,
        pressedQty: Math.round(b.pressedQty),
        polishedQty: Math.round(b.polishedQty),
        fgQty: Math.round(b.fgQty),
      })),
      totalEntries,
      totalYieldQty: Math.round(totalYieldQty),
      totalScrapQty: Math.round(totalScrapQty),
    };
  }, [sfgConfirmations, fgConfirmations, timeframe]);

  // 6. Discrepancy / Governance Alerts
  const discrepancyCount = useMemo(
    () =>
      notifications.filter(
        (n) =>
          !n.read &&
          (n.type === 'PO_PRICE_MISMATCH' ||
            n.type === 'PO_QTY_MISMATCH' ||
            n.type === 'WITHOUT_PO_INWARD')
      ).length,
    [notifications]
  );

  const totalAttentionItems =
    procurementStats.pendingApprovalCount +
    orderPipeline.overdueSoCount +
    inventoryStats.mpksQiCount +
    inventoryStats.mpkpQiCount +
    inventoryStats.belowMslCount +
    discrepancyCount;

  if (!canAccess) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-slate-600" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Admin &amp; Director Clearance Required · Executive Dashboard
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              The Company Executive Overview is strictly restricted to Plant Admin and Managing
              Director accounts.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const activeDonutData =
    donutView === 'location'
      ? inventoryStats.locationDonutData
      : inventoryStats.categoryDonutData;
  const donutTotal = activeDonutData.reduce((s, d) => s + d.value, 0);

  return (
    <div className="space-y-5">
      {/* Executive SAP.com Horizon Masthead Band */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#00113D] via-[#002B8A] to-[#0064DF] text-white border border-[#00359B]/40 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_14px_34px_rgba(0,42,134,0.2)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full bg-sky-400/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/3 -bottom-28 w-72 h-72 rounded-full bg-indigo-400/12 blur-3xl"
        />
        <div className="relative min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-sky-200/85">
            <span className="font-mono font-semibold text-sky-200 tracking-wide">EXEC</span>
            <span aria-hidden="true" className="text-sky-300/60">·</span>
            <span>Mpee Kitchenette Manufacturing ERP</span>
            <span aria-hidden="true" className="text-sky-300/60">·</span>
            <span>Admin &amp; Director Command View</span>
          </div>
          <h2 className="mt-1.5 text-xl sm:text-2xl font-display font-bold text-white tracking-tight">
            Company Performance &amp; Plant Intelligence
          </h2>
          <p className="mt-1 text-xs text-sky-100/85 max-w-2xl leading-relaxed">
            Real-time capital valuation, Pressed SFG / Polished SFG / FG stage outputs, RM
            reservation coverage, stock aging exposure, and procurement performance across Store
            (MPKS), Production (MPKP), and Warehouse (MPKW).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className="inline-flex items-center p-1 bg-[#00144A]/70 border border-white/15 rounded-xl"
            role="group"
            aria-label="Dashboard timeframe"
          >
            {TIMEFRAME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeframe(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  timeframe === opt.id
                    ? 'bg-[#0070F2] text-white shadow-xs'
                    : 'text-sky-100/80 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('planning')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-xl transition-colors whitespace-nowrap"
          >
            <ClipboardList className="w-3.5 h-3.5 text-sky-300" />
            <span>Planning (CO09)</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('valuation')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-xl transition-colors whitespace-nowrap"
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-300" />
            <span>Valuation &amp; Aging</span>
          </button>

          {canAccessNotifications && (
            <button
              type="button"
              onClick={() => onNavigateTab('notifications')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-xl transition-colors whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5 text-amber-300" />
              <span>Notifications</span>
              {procurementStats.pendingApprovalCount + discrepancyCount > 0 && (
                <span className="font-mono text-[11px] font-semibold text-amber-200 tabular-nums">
                  ({procurementStats.pendingApprovalCount + discrepancyCount})
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Row 1: 4 Colorful Executive KPI Cards with Embedded Sparkline Trendlines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Total Plant Stock Capital */}
        <button
          type="button"
          onClick={() => onNavigateTab('inventory')}
          className="group text-left sap-surface sap-surface-hover rounded-2xl border-t-[3px] border-t-[#0070F2] p-4 overflow-hidden transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#556B82]">Total Plant Stock Capital</span>
            <div className="w-8 h-8 rounded-lg bg-[#EAF4FF] text-[#0070F2] flex items-center justify-center shrink-0">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-2xl font-bold text-[#1D2D3E] font-mono tabular-nums tracking-tight">
                {formatCurrencyINR(inventoryStats.totalPlantCapital)}
              </div>
              <div className="mt-1 text-[11px] text-[#556B82] font-mono tabular-nums truncate">
                RM {formatCompactINR(inventoryStats.totalRmValue)} · FG{' '}
                {formatCompactINR(inventoryStats.totalFgValue)}
              </div>
            </div>
            <div className="w-20 h-11 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={kpiSparklines.capital}>
                  <defs>
                    <linearGradient id="sparkBlue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.blue} stopOpacity={0.32} />
                      <stop offset="95%" stopColor={CHART_COLORS.blue} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <Area
                    type="monotone"
                    dataKey="v"
                    stroke={CHART_COLORS.blue}
                    strokeWidth={2}
                    fill="url(#sparkBlue)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </button>

        {/* KPI 2: Open Sales Order Book */}
        <button
          type="button"
          onClick={() => onNavigateTab('sales_orders')}
          className="group text-left sap-surface sap-surface-hover rounded-2xl border-t-[3px] border-t-emerald-500 p-4 overflow-hidden transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#556B82]">Open Sales Order Book</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-2xl font-bold text-[#1D2D3E] font-mono tabular-nums tracking-tight">
                {formatCurrencyINR(orderPipeline.openSoValue)}
              </div>
              <div className="mt-1 text-[11px] text-[#556B82] truncate">
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {orderPipeline.soFulfillmentPct}%
                </span>{' '}
                fulfilled ·{' '}
                <span className="font-mono tabular-nums">{orderPipeline.openSoCount}</span> open
                {orderPipeline.overdueSoCount > 0 && (
                  <span className="font-mono font-semibold text-rose-600">
                    {' '}
                    · {orderPipeline.overdueSoCount} late
                  </span>
                )}
              </div>
            </div>
            <div className="w-20 h-11 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={kpiSparklines.sales}>
                  <defs>
                    <linearGradient id="sparkEmerald" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.emerald} stopOpacity={0.32} />
                      <stop offset="95%" stopColor={CHART_COLORS.emerald} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <Area
                    type="monotone"
                    dataKey="v"
                    stroke={CHART_COLORS.emerald}
                    strokeWidth={2}
                    fill="url(#sparkEmerald)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </button>

        {/* KPI 3: Active Production & RM Reserves */}
        <button
          type="button"
          onClick={() => onNavigateTab('order_monitor')}
          className="group text-left sap-surface sap-surface-hover rounded-2xl border-t-[3px] border-t-indigo-500 p-4 overflow-hidden transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#556B82]">
              Production &amp; RM Reserves
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Factory className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#1D2D3E] font-mono tabular-nums tracking-tight">
                  {orderPipeline.activeProdCount}
                </span>
                <span className="text-xs text-[#556B82]">active PRD</span>
              </div>
              <div className="mt-1 text-[11px] text-[#556B82] truncate">
                <span className="font-mono font-semibold text-violet-700 tabular-nums">
                  {inventoryStats.reservedRmSkuCount} RM SKUs
                </span>{' '}
                reserved ·{' '}
                <span className="font-mono tabular-nums text-[#1D2D3E]">
                  {formatNumber(activityStats.fgConfirmedQty)}
                </span>{' '}
                FG
              </div>
            </div>
            <div className="w-20 h-11 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={kpiSparklines.production}>
                  <defs>
                    <linearGradient id="sparkIndigo" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.violet} stopOpacity={0.32} />
                      <stop offset="95%" stopColor={CHART_COLORS.violet} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <Area
                    type="monotone"
                    dataKey="v"
                    stroke={CHART_COLORS.violet}
                    strokeWidth={2}
                    fill="url(#sparkIndigo)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </button>

        {/* KPI 4: Management Attention Required */}
        <div
          className={`sap-surface rounded-2xl border-t-[3px] p-4 overflow-hidden ${
            totalAttentionItems > 0 ? 'border-t-amber-500' : 'border-t-emerald-500'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#556B82]">Attention &amp; Risk Queue</span>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                totalAttentionItems > 0
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div
                className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                  totalAttentionItems > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {totalAttentionItems}
              </div>
              <div className="mt-1 text-[11px] text-[#556B82] truncate">
                <span className="font-mono tabular-nums">
                  {procurementStats.pendingApprovalCount}
                </span>{' '}
                POs ·{' '}
                <span className="font-mono tabular-nums">
                  {inventoryStats.mpksQiCount + inventoryStats.mpkpQiCount}
                </span>{' '}
                QC ·{' '}
                <span className="font-mono tabular-nums">{inventoryStats.belowMslCount}</span> MSL
              </div>
            </div>
            <div className="w-20 h-11 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={kpiSparklines.alerts}>
                  <defs>
                    <linearGradient id="sparkAmber" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.amber} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={CHART_COLORS.rose} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <Area
                    type="monotone"
                    dataKey="v"
                    stroke={CHART_COLORS.amber}
                    strokeWidth={2}
                    fill="url(#sparkAmber)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2 (Primary Focal Visual Anchor): Production Stage Output Bar Graph (Pressed SFG · Polished SFG · FG Entries) */}
      <div className="sap-surface rounded-2xl p-5 flex flex-col">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/15 via-indigo-500/15 to-emerald-500/15 text-indigo-700 border border-indigo-100 flex items-center justify-center shrink-0 mt-0.5">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1D2D3E]">
                Production Stage Entry Breakdown (Pressed SFG · Polished SFG · FG)
              </h3>
              <p className="text-xs text-[#556B82] mt-0.5">
                {TIMEFRAME_OPTIONS.find((t) => t.id === timeframe)?.label || 'Selected Period'} ·{' '}
                <span className="font-mono font-semibold text-[#1D2D3E] tabular-nums">
                  {formatNumber(stageEntryStats.totalEntries)}
                </span>{' '}
                entries posted ·{' '}
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {formatNumber(stageEntryStats.totalYieldQty)}
                </span>{' '}
                total yield units
                {stageEntryStats.totalScrapQty > 0 && (
                  <>
                    {' '}
                    ·{' '}
                    <span className="font-mono font-semibold text-rose-600 tabular-nums">
                      {formatNumber(stageEntryStats.totalScrapQty)} scrap
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
              <button
                type="button"
                onClick={() => setStageMetricView('qty')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  stageMetricView === 'qty'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Yield Qty
              </button>
              <button
                type="button"
                onClick={() => setStageMetricView('entries')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  stageMetricView === 'entries'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Entry Count
              </button>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
              <button
                type="button"
                onClick={() => setStageChartLayout('summary')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  stageChartLayout === 'summary'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Stage Totals
              </button>
              <button
                type="button"
                onClick={() => setStageChartLayout('trend')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  stageChartLayout === 'trend'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Over Time
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('fg_entry')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0070F2] hover:underline whitespace-nowrap pl-1"
            >
              <span>SFG / FG Entry</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 items-center">
          {/* Left 4 cols: Executive Stage Cards */}
          <div className="lg:col-span-4 space-y-2.5">
            {stageEntryStats.summaryData.map((stage) => {
              const barPct =
                stageMetricView === 'qty' ? stage.pctOfQty : stage.pctOfEntries;
              return (
                <div
                  key={stage.key}
                  className="relative overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 transition-colors hover:bg-white"
                >
                  <span
                    className={`absolute left-0 top-0 bottom-0 w-1 ${stage.accentBar}`}
                    aria-hidden="true"
                  />
                  <div className="pl-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-[#1D2D3E]">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: stage.color }}
                        />
                        {stage.stage}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-md ${stage.badgeBg} ${stage.badgeText}`}
                      >
                        {formatNumber(stage.entries)} {stage.entries === 1 ? 'entry' : 'entries'}
                      </span>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <div className="font-mono text-xl font-bold text-[#1D2D3E] tabular-nums tracking-tight">
                        {formatNumber(stage.yieldQty)}
                        <span className="ml-1 text-[11px] font-sans font-normal text-[#556B82]">
                          yield qty
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          stage.scrapQty > 0
                            ? 'text-rose-600 font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {formatNumber(stage.scrapQty)} scrap
                      </span>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${barPct > 0 ? Math.max(4, barPct) : 0}%`,
                            backgroundColor: stage.color,
                          }}
                        />
                      </div>
                      <span className="font-mono text-[10px] font-medium text-[#556B82] tabular-nums w-8 text-right">
                        {barPct}%
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right 8 cols: Bar Graph */}
          <div className="lg:col-span-8 flex flex-col">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pb-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.cyan }} />
                <span>Pressed SFG</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.indigo }} />
                <span>Polished SFG</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.emerald }} />
                <span>FG Entry</span>
              </span>
            </div>

            <div className="w-full h-[270px]">
              {stageEntryStats.totalEntries === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/40 px-4">
                  <Layers className="w-7 h-7 text-slate-300 mb-2" />
                  <p className="text-xs font-semibold text-slate-700">
                    No Pressed SFG, Polished SFG, or FG entries in this timeframe
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Try switching to &ldquo;All Time&rdquo; or post a confirmation in SFG / FG Entry.
                  </p>
                </div>
              ) : stageChartLayout === 'summary' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stageEntryStats.summaryData}
                    margin={{ top: 24, right: 20, left: 4, bottom: 4 }}
                    barSize={72}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="stage"
                      tick={{ fontSize: 12, fill: '#334155', fontWeight: 600 }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickFormatter={formatCompactQty}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                      content={
                        <StageChartTooltipCard mode="summary" metric={stageMetricView} />
                      }
                    />
                    <Bar
                      dataKey={stageMetricView === 'qty' ? 'yieldQty' : 'entries'}
                      name={stageMetricView === 'qty' ? 'Yield Qty' : 'Entries Done'}
                      radius={[8, 8, 0, 0]}
                    >
                      {stageEntryStats.summaryData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                      <LabelList
                        dataKey={stageMetricView === 'qty' ? 'yieldQty' : 'entries'}
                        position="top"
                        formatter={(val: unknown) => {
                          const num = Number(val || 0);
                          return stageMetricView === 'qty'
                            ? formatNumber(num)
                            : `${formatNumber(num)} ent`;
                        }}
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          fill: '#1D2D3E',
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stageEntryStats.trendData}
                    margin={{ top: 14, right: 16, left: 4, bottom: 4 }}
                    barGap={3}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickFormatter={formatCompactQty}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                      content={
                        <StageChartTooltipCard mode="trend" metric={stageMetricView} />
                      }
                    />
                    <Bar
                      dataKey={stageMetricView === 'qty' ? 'pressedQty' : 'pressedEntries'}
                      name="Pressed SFG"
                      fill={CHART_COLORS.cyan}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    />
                    <Bar
                      dataKey={stageMetricView === 'qty' ? 'polishedQty' : 'polishedEntries'}
                      name="Polished SFG"
                      fill={CHART_COLORS.indigo}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    />
                    <Bar
                      dataKey={stageMetricView === 'qty' ? 'fgQty' : 'fgEntries'}
                      name="FG Entry"
                      fill={CHART_COLORS.emerald}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Multi-Series Operations Trendline (8) + Capital Donut Chart (4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Plant Operations & Financial Trendlines */}
        <div className="lg:col-span-8 sap-surface rounded-2xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EAF4FF] text-[#0070F2] flex items-center justify-center shrink-0 mt-0.5">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1D2D3E]">
                  {trendView === 'movements'
                    ? 'Plant Material Flow & Production Trendline'
                    : 'Sales Demand vs Procurement & Stock Movement Value (₹)'}
                </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {trendView === 'movements'
                  ? 'Tracks RM Inward (101), Floor Issues (261/263), FG Output (131/311), and Customer Dispatch (601) with total throughput trend.'
                  : 'Compares customer Sales Order bookings against vendor Purchase Order commitments and stock movement value.'}
              </p>
            </div>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200/80 rounded-xl self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setTrendView('movements')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendView === 'movements'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Material Flow
              </button>
              <button
                type="button"
                onClick={() => setTrendView('value')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendView === 'value'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Financial Value (₹)
              </button>
            </div>
          </div>

          {/* Series Color Key */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-3 pb-2 text-xs text-slate-600">
            {trendView === 'movements' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.emerald }} />
                  <span>101 RM Inward</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.blue }} />
                  <span>261 Floor Issue</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.indigo }} />
                  <span>131/311 FG Output</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.rose }} />
                  <span>601 Dispatch</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 rounded-full" style={{ backgroundColor: CHART_COLORS.amber }} />
                  <span>Total Volume Trend</span>
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.emerald }} />
                  <span>Sales Orders (₹)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.blue }} />
                  <span>PO Spend (₹)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 rounded-full" style={{ backgroundColor: CHART_COLORS.violet }} />
                  <span>Movement Value Trend (₹)</span>
                </span>
              </>
            )}
          </div>

          <div className="w-full h-[270px] mt-1">
            <ResponsiveContainer width="100%" height="100%">
              {trendView === 'movements' ? (
                <ComposedChart data={trendSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradInward" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.emerald} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={CHART_COLORS.emerald} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradIssue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.blue} stopOpacity={0.24} />
                      <stop offset="95%" stopColor={CHART_COLORS.blue} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradFg" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.indigo} stopOpacity={0.26} />
                      <stop offset="95%" stopColor={CHART_COLORS.indigo} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactQty}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <Tooltip content={<ChartTooltipCard valueMode="number" />} />
                  <Area
                    type="monotone"
                    dataKey="inwardQty"
                    name="101 RM Inward"
                    stroke={CHART_COLORS.emerald}
                    strokeWidth={2}
                    fill="url(#gradInward)"
                  />
                  <Area
                    type="monotone"
                    dataKey="issueQty"
                    name="261 Floor Issue"
                    stroke={CHART_COLORS.blue}
                    strokeWidth={2}
                    fill="url(#gradIssue)"
                  />
                  <Area
                    type="monotone"
                    dataKey="fgOutputQty"
                    name="131/311 FG Output"
                    stroke={CHART_COLORS.indigo}
                    strokeWidth={2}
                    fill="url(#gradFg)"
                  />
                  <Line
                    type="monotone"
                    dataKey="dispatchQty"
                    name="601 Dispatch"
                    stroke={CHART_COLORS.rose}
                    strokeWidth={2.2}
                    dot={{ r: 3, fill: CHART_COLORS.rose }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="totalActivity"
                    name="Total Volume Trend"
                    stroke={CHART_COLORS.amber}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                  />
                </ComposedChart>
              ) : (
                <ComposedChart data={trendSeries} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradSales" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.emerald} stopOpacity={0.32} />
                      <stop offset="95%" stopColor={CHART_COLORS.emerald} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradPo" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.blue} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={CHART_COLORS.blue} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip content={<ChartTooltipCard valueMode="currency" />} />
                  <Area
                    type="monotone"
                    dataKey="salesValue"
                    name="Sales Orders (₹)"
                    stroke={CHART_COLORS.emerald}
                    strokeWidth={2.2}
                    fill="url(#gradSales)"
                  />
                  <Area
                    type="monotone"
                    dataKey="poValue"
                    name="PO Spend (₹)"
                    stroke={CHART_COLORS.blue}
                    strokeWidth={2.2}
                    fill="url(#gradPo)"
                  />
                  <Line
                    type="monotone"
                    dataKey="movementValue"
                    name="Stock Movement Value (₹)"
                    stroke={CHART_COLORS.violet}
                    strokeWidth={2.4}
                    dot={{ r: 3, fill: CHART_COLORS.violet }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Plant Capital Distribution Donut Chart */}
        <div className="lg:col-span-4 sap-surface rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0 mt-0.5">
                <PieChartIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#1D2D3E]">Capital Distribution</h3>
                <p className="text-xs text-[#556B82] mt-0.5">
                  {donutView === 'location'
                    ? 'Share across MPKS, MPKP & MPKW'
                    : 'Raw Material vs Finished Goods'}
                </p>
              </div>
            </div>
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md shrink-0">
              <button
                type="button"
                onClick={() => setDonutView('location')}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                  donutView === 'location'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Location
              </button>
              <button
                type="button"
                onClick={() => setDonutView('category')}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                  donutView === 'category'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                RM / FG
              </button>
            </div>
          </div>

          <div className="relative w-full h-[200px] my-1">
            {activeDonutData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No valued inventory balances yet.
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activeDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {activeDonutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltipCard valueMode="currency" />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-medium text-slate-500">Total Capital</span>
                  <span className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                    {formatCompactINR(donutTotal)}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            {activeDonutData.map((item) => {
              const pct = donutTotal > 0 ? Math.round((item.value / donutTotal) * 100) : 0;
              return (
                <div key={item.name} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-slate-700 font-medium truncate">{item.name}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                    {formatCurrencyINR(item.value)}{' '}
                    <span className="text-slate-400 font-normal">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 4: Factory Location Stock Composition Stacked Bar (6) + Stock Aging Chart with Trendline (6) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Stacked Capital Composition by Location */}
        <div className="lg:col-span-6 sap-surface rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
                <Warehouse className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1D2D3E]">
                  Location Stock Breakdown (MPKS · MPKP · MPKW)
                </h3>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Unrestricted vs Production/Customer Reserves, Quality Inspection, and Blocked stock
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('inventory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Master Stock</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 pb-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.blue }} />
              <span>Unrestricted</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.violet }} />
              <span>Reserved</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.amber }} />
              <span>Qual Ins</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.rose }} />
              <span>Blocked / Return</span>
            </span>
          </div>

          <div className="w-full h-[225px] mt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={inventoryStats.locationStackedData}
                margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
                barSize={44}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="location"
                  tick={{ fontSize: 11, fill: '#475569', fontWeight: 500 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip content={<ChartTooltipCard valueMode="currency" />} />
                <Bar dataKey="Unrestricted" stackId="a" fill={CHART_COLORS.blue} radius={[0, 0, 0, 0]} />
                <Bar dataKey="Reserved" stackId="a" fill={CHART_COLORS.violet} />
                <Bar dataKey="Qual Ins" stackId="a" fill={CHART_COLORS.amber} />
                <Bar dataKey="Blocked / Ret" stackId="a" fill={CHART_COLORS.rose} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <BookmarkCheck className="w-3.5 h-3.5 text-violet-600" />
              <span>
                RM Reserves:{' '}
                <strong className="font-mono text-slate-900 tabular-nums">
                  {inventoryStats.mpksReservedSkuCount}
                </strong>{' '}
                Store ·{' '}
                <strong className="font-mono text-slate-900 tabular-nums">
                  {inventoryStats.mpkpReservedSkuCount}
                </strong>{' '}
                Prod
              </span>
            </span>
            <span>
              Customer FG Reserves (MPKW):{' '}
              <strong className="font-mono text-violet-700 tabular-nums">
                {inventoryStats.mpkwReservedSkuCount} SKUs
              </strong>
            </span>
          </div>
        </div>

        {/* Right: Stock Aging Bar + Lot Count Trendline */}
        <div className="lg:col-span-6 sap-surface rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1D2D3E]">
                  Stock Aging Exposure &amp; Non-Moving Trend
                </h3>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Idle stock capital (bars) and SKU lot count trendline across MPKS, MPKP &amp; MPKW
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('valuation')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Aging Report</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 pb-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.emerald }} />
              <span>0–30d Active</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.cyan }} />
              <span>31–60d Slow</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.amber }} />
              <span>61–90d Aging</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: CHART_COLORS.rose }} />
              <span>90+d Non-Moving</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 rounded-full" style={{ backgroundColor: CHART_COLORS.indigo }} />
              <span>SKU Count Trend</span>
            </span>
          </div>

          <div className="w-full h-[225px] mt-1">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={agingSummary.chartData}
                margin={{ top: 10, right: 10, left: 4, bottom: 0 }}
                barSize={42}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#475569', fontWeight: 500 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tickFormatter={formatCompactINR}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: CHART_COLORS.indigo }}
                  axisLine={false}
                  tickLine={false}
                  width={34}
                />
                <Tooltip content={<ChartTooltipCard valueMode="mixed" />} />
                <Bar yAxisId="left" dataKey="stockValue" name="Stock Value (₹)" radius={[5, 5, 0, 0]}>
                  {agingSummary.chartData.map((entry) => (
                    <Cell key={entry.id} fill={entry.color} />
                  ))}
                </Bar>
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="lotCount"
                  name="SKU Lots"
                  stroke={CHART_COLORS.indigo}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: CHART_COLORS.indigo, strokeWidth: 2, stroke: '#FFFFFF' }}
                  activeDot={{ r: 6 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              60+ Days Capital Tied Up:{' '}
              <strong className="font-mono text-amber-700 tabular-nums">
                {formatCurrencyINR(agingSummary.over60Value)}
              </strong>
            </span>
            <span>
              90+ Days Non-Moving:{' '}
              <strong className="font-mono text-rose-700 tabular-nums">
                {agingSummary.over90Count} lots ({formatCurrencyINR(agingSummary.over90Value)})
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Row 5: Operational Alerts Queue (6) + Procurement & Top Suppliers Bar Chart (6) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Operational Alerts & Bottlenecks */}
        <div className="lg:col-span-6 sap-surface rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-[#1D2D3E]">
                Operational Alerts &amp; Bottlenecks
              </h3>
            </div>
            <span className="font-mono text-xs font-medium text-[#556B82] tabular-nums">
              {totalAttentionItems} open items
            </span>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {[
              {
                title: 'Purchase Orders Awaiting Admin / Director Verification',
                detail: `PO PDFs locked until verified · Value ${formatCurrencyINR(procurementStats.pendingApprovalValue)}`,
                count: procurementStats.pendingApprovalCount,
                accent: procurementStats.pendingApprovalCount > 0 ? 'text-amber-700' : 'text-emerald-700',
                actionLabel: 'View & Approve',
                onClick: () => {
                  if (procurementStats.pendingApprovalPos[0]) {
                    onJumpToPo(procurementStats.pendingApprovalPos[0].id);
                  } else {
                    onNavigateTab('planning_po');
                  }
                },
              },
              {
                title: 'Quality Gate Waiting Inspection (321 / 350)',
                detail: `RM in MPKS: ${formatNumber(inventoryStats.mpksQiQty)} (${inventoryStats.mpksQiCount} SKUs) · FG in MPKP: ${formatNumber(inventoryStats.mpkpQiQty)} (${inventoryStats.mpkpQiCount} SKUs)`,
                count: inventoryStats.mpksQiCount + inventoryStats.mpkpQiCount,
                accent:
                  inventoryStats.mpksQiCount + inventoryStats.mpkpQiCount > 0
                    ? 'text-teal-700'
                    : 'text-emerald-700',
                actionLabel: 'Inspect',
                onClick: onNavigateQualityGate,
              },
              {
                title: 'Overdue Customer & Shop-Floor Schedules',
                detail: `${orderPipeline.overdueSoCount} overdue Sales Orders · ${orderPipeline.overdueProdCount} overdue Production Orders`,
                count: orderPipeline.overdueSoCount + orderPipeline.overdueProdCount,
                accent:
                  orderPipeline.overdueSoCount + orderPipeline.overdueProdCount > 0
                    ? 'text-rose-700'
                    : 'text-emerald-700',
                actionLabel: 'Track',
                onClick: () => onNavigateTab('order_monitor'),
              },
              {
                title: 'Materials Below Minimum Stock Level (MSL)',
                detail: `${inventoryStats.belowMslRmCount} RM in Store (MPKS) · ${inventoryStats.belowMslFgCount} FG in Warehouse (MPKW)`,
                count: inventoryStats.belowMslCount,
                accent: inventoryStats.belowMslCount > 0 ? 'text-rose-700' : 'text-emerald-700',
                actionLabel: 'View Stock',
                onClick: () => onNavigateTab('inventory'),
              },
              {
                title: 'Non-Moving Stock (60+ Days Idle)',
                detail: `${formatCurrencyINR(agingSummary.over60Value)} tied up · ${agingSummary.over90Count} lots over 90 days`,
                count: agingSummary.over60Count,
                accent: agingSummary.over60Count > 0 ? 'text-amber-700' : 'text-emerald-700',
                actionLabel: 'Aging',
                onClick: () => onNavigateTab('valuation'),
              },
              {
                title: 'PO Price / Qty Mismatches & Without-PO Inwards',
                detail: 'Unread audit exceptions flagged during 101 inward receiving',
                count: discrepancyCount,
                accent: discrepancyCount > 0 ? 'text-rose-700' : 'text-emerald-700',
                actionLabel: canAccessNotifications ? 'Alerts' : 'Ledger',
                onClick: () => onNavigateTab(canAccessNotifications ? 'notifications' : 'ledger'),
              },
            ].map((item) => (
              <div key={item.title} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{item.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">{item.detail}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`font-mono text-sm font-bold tabular-nums ${item.accent}`}>
                    {item.count}
                  </span>
                  <button
                    type="button"
                    onClick={item.onClick}
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap"
                  >
                    {item.actionLabel}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Procurement Overview & Colorful Top Suppliers Bar Chart */}
        <div className="lg:col-span-6 sap-surface rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0 mt-0.5">
                <CalendarRange className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1D2D3E]">
                  Procurement &amp; Top Suppliers Spend
                </h3>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Total PO Book {formatCurrencyINR(procurementStats.totalPoValue)} · Open commitment{' '}
                  {formatCurrencyINR(procurementStats.openCommitmentValue)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('po_tracker')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              <span>PO Tracker</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 py-3 border-b border-slate-100">
            <div className="px-3 py-2 rounded-lg bg-blue-50/70 border border-blue-100">
              <div className="text-[11px] font-medium text-blue-700">Open POs</div>
              <div className="mt-0.5 text-lg font-mono font-bold text-slate-900 tabular-nums">
                {procurementStats.openCount}
              </div>
            </div>
            <div className="px-3 py-2 rounded-lg bg-indigo-50/70 border border-indigo-100">
              <div className="text-[11px] font-medium text-indigo-700">Partial Recv.</div>
              <div className="mt-0.5 text-lg font-mono font-bold text-slate-900 tabular-nums">
                {procurementStats.partialCount}
              </div>
            </div>
            <div className="px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
              <div className="text-[11px] font-medium text-emerald-700">Completed</div>
              <div className="mt-0.5 text-lg font-mono font-bold text-slate-900 tabular-nums">
                {procurementStats.receivedCount}
              </div>
            </div>
          </div>

          <div className="w-full h-[215px] mt-3 flex-1">
            {procurementStats.topVendors.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No purchase orders recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={procurementStats.topVendors}
                  layout="vertical"
                  margin={{ top: 4, right: 18, left: 6, bottom: 4 }}
                  barSize={20}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={formatCompactINR}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={126}
                    tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltipCard valueMode="currency" />} />
                  <Bar dataKey="value" name="PO Value (₹)" radius={[0, 6, 6, 0]}>
                    {procurementStats.topVendors.map((v) => (
                      <Cell key={v.vendor} fill={v.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 6: Production Schedule Table with Color Progress Bars (7) + Live Plant Activity Feed (5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Production Schedule Table */}
        <div className="lg:col-span-7 sap-surface rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-[#1D2D3E]">
                Production Orders Schedule
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('order_monitor')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              <span>Order Monitor</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <SortableTh
                    sortKey="prodOrder"
                    sort={prodSchedSort}
                    onSort={handleProdSchedSort}
                    defaultDirection="asc"
                    className="py-2.5 px-3 whitespace-nowrap"
                  >
                    Order / SO
                  </SortableTh>
                  <SortableTh
                    sortKey="fg"
                    sort={prodSchedSort}
                    onSort={handleProdSchedSort}
                    defaultDirection="asc"
                    className="py-2.5 px-3"
                  >
                    FG Material &amp; Customer
                  </SortableTh>
                  <SortableTh
                    sortKey="orderQty"
                    sort={prodSchedSort}
                    onSort={handleProdSchedSort}
                    align="right"
                    className="py-2.5 px-3 text-right whitespace-nowrap"
                  >
                    Order Qty
                  </SortableTh>
                  <SortableTh
                    sortKey="completedQty"
                    sort={prodSchedSort}
                    onSort={handleProdSchedSort}
                    align="right"
                    className="py-2.5 px-3 text-right whitespace-nowrap"
                  >
                    Done
                  </SortableTh>
                  <SortableTh
                    sortKey="unit"
                    sort={prodSchedSort}
                    onSort={handleProdSchedSort}
                    defaultDirection="asc"
                    className="py-2.5 px-3 whitespace-nowrap"
                  >
                    UOM
                  </SortableTh>
                  <SortableTh
                    sortKey="dueDate"
                    sort={prodSchedSort}
                    onSort={handleProdSchedSort}
                    className="py-2.5 px-3 whitespace-nowrap"
                  >
                    Due Date
                  </SortableTh>
                  <SortableTh
                    sortKey="progress"
                    sort={prodSchedSort}
                    onSort={handleProdSchedSort}
                    align="right"
                    className="py-2.5 px-3 text-right whitespace-nowrap"
                  >
                    Progress
                  </SortableTh>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sortedActiveProdRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No production orders released yet.
                    </td>
                  </tr>
                ) : (
                  sortedActiveProdRows.map((row) => {
                    const barColor =
                      row.status === 'COMPLETED'
                        ? CHART_COLORS.emerald
                        : row.status === 'SHORT_CLOSED'
                          ? CHART_COLORS.amber
                          : row.isOverdue
                            ? CHART_COLORS.rose
                            : row.status === 'PARTIAL'
                              ? CHART_COLORS.indigo
                              : CHART_COLORS.amber;

                    return (
                      <tr
                        key={row.order.id}
                        onClick={() => onJumpToMonitor(row.order.prodOrderNumber)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap align-top">
                          <div className="font-mono font-semibold text-slate-900">
                            {row.order.prodOrderNumber}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {row.order.soNumber || row.order.planOrderNumber}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-medium text-slate-900 truncate max-w-[190px]">
                            <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                              {row.order.sku}
                            </span>
                            {row.order.materialName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[190px]">
                            {row.order.customer || 'Make-to-Stock'}
                            {row.order.productionLine ? ` · ${row.order.productionLine}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap align-top">
                          {formatNumber(row.order.orderQty)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold whitespace-nowrap align-top">
                          {formatNumber(row.completedQty)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap align-top">
                          {row.order.unit}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap align-top">
                          <span
                            className={
                              row.isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-600'
                            }
                          >
                            {row.order.dueDate}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap align-top">
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className="font-mono text-[11px] font-semibold tabular-nums"
                              style={{ color: barColor }}
                            >
                              {row.status === 'COMPLETED'
                                ? '100% Done'
                                : row.status === 'SHORT_CLOSED'
                                  ? `Short-Closed · ${row.completionPct}%`
                                  : row.isOverdue
                                    ? `Late · ${row.completionPct}%`
                                    : `${row.completionPct}%`}
                            </span>
                            <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(4, row.completionPct)}%`,
                                  backgroundColor: barColor,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Plant Activity Feed */}
        <div className="lg:col-span-5 sap-surface rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-[#1D2D3E]">
                Recent Plant Movements ({activityStats.scopedTxnsCount})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('ledger')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              <span>Full Ledger</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto flex-1">
            {activityStats.recentTxns.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-slate-500">
                No plant stock movements recorded in the selected timeframe.
              </div>
            ) : (
              activityStats.recentTxns.map((txn) => {
                const meta = resolveTransactionMovementMeta(txn);
                return (
                  <div
                    key={txn.id}
                    className="px-5 py-2.5 flex items-start justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span
                          className={`font-mono font-bold shrink-0 ${getMovementCodeColorClass(
                            meta.code
                          )}`}
                        >
                          {meta.code}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-medium text-slate-900 truncate">
                          {txn.sku} · {txn.materialName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {meta.shortLabel} · {txn.operatorName}
                        {txn.reference ? ` · Ref ${txn.reference}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatNumber(txn.quantity)}{' '}
                        <span className="font-sans font-normal text-slate-500">{txn.unit}</span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums whitespace-nowrap mt-0.5">
                        {formatTimestamp(txn.timestamp)}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="px-5 py-2.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Live audit trail synchronized</span>
            </span>
            <span className="font-mono tabular-nums">{transactions.length} total logs</span>
          </div>
        </div>
      </div>
    </div>
  );
};
