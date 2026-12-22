import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { SortDirection, SortState } from '../utils/tableSort';

interface SortableThProps<K extends string> {
  sortKey: K;
  sort: SortState<K> | null;
  onSort: (key: K, defaultDirection?: SortDirection) => void;
  defaultDirection?: SortDirection;
  align?: 'left' | 'center' | 'right';
  className?: string;
  title?: string;
  colSpan?: number;
  rowSpan?: number;
  dark?: boolean;
  children: React.ReactNode;
}

export function SortableTh<K extends string>({
  sortKey,
  sort,
  onSort,
  defaultDirection = 'desc',
  align = 'left',
  className = '',
  title,
  colSpan,
  rowSpan,
  dark = false,
  children,
}: SortableThProps<K>) {
  const isActive = sort?.key === sortKey;
  const direction = isActive ? sort?.direction : null;

  const justifyClass =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
        ? 'justify-center'
        : 'justify-start';

  const tooltip =
    title ||
    (isActive
      ? direction === 'desc'
        ? 'Sorted High → Low · Click for Low → High'
        : 'Sorted Low → High · Click for High → Low'
      : defaultDirection === 'desc'
        ? 'Click to sort High → Low'
        : 'Click to sort Low → High');

  const hoverClass = dark ? 'hover:bg-slate-700/80' : 'hover:bg-slate-100/90';
  const activeTextClass = dark ? 'text-sky-300' : 'text-[#0070F2]';
  const activeIconClass = dark ? 'text-sky-300' : 'text-[#0070F2]';
  const idleIconClass = dark ? 'text-slate-400' : 'text-slate-400';

  return (
    <th
      colSpan={colSpan}
      rowSpan={rowSpan}
      aria-sort={
        isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'
      }
      className={`select-none cursor-pointer group ${hoverClass} transition-colors ${
        isActive ? activeTextClass : ''
      } ${className}`}
      onClick={() => onSort(sortKey, defaultDirection)}
      title={tooltip}
    >
      <div className={`inline-flex items-center gap-1 max-w-full ${justifyClass}`}>
        <span className="truncate">{children}</span>
        {isActive ? (
          direction === 'desc' ? (
            <ArrowDown className={`w-3 h-3 ${activeIconClass} shrink-0`} />
          ) : (
            <ArrowUp className={`w-3 h-3 ${activeIconClass} shrink-0`} />
          )
        ) : (
          <ArrowUpDown className={`w-3 h-3 ${idleIconClass} opacity-50 group-hover:opacity-100 shrink-0 transition-opacity`} />
        )}
      </div>
    </th>
  );
}
