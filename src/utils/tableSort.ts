import { useCallback, useState } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface SortState<K extends string = string> {
  key: K;
  direction: SortDirection;
}

export type SortValue = string | number | boolean | null | undefined;

export function toggleSortState<K extends string>(
  prev: SortState<K> | null,
  key: K,
  defaultDirection: SortDirection = 'desc'
): SortState<K> {
  if (prev && prev.key === key) {
    return {
      key,
      direction: prev.direction === 'desc' ? 'asc' : 'desc',
    };
  }
  return { key, direction: defaultDirection };
}

function isEmptySortValue(v: SortValue): boolean {
  return v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
}

export function compareSortValues(
  a: SortValue,
  b: SortValue,
  direction: SortDirection
): number {
  const aEmpty = isEmptySortValue(a);
  const bEmpty = isEmptySortValue(b);
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1; // Always push empty/missing values to bottom
  if (bEmpty) return -1;

  let diff = 0;
  if (typeof a === 'number' && typeof b === 'number') {
    diff = a - b;
  } else if (typeof a === 'boolean' && typeof b === 'boolean') {
    diff = Number(a) - Number(b);
  } else {
    diff = String(a).localeCompare(String(b), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  }

  return direction === 'asc' ? diff : -diff;
}

export function sortRows<T, K extends string>(
  rows: readonly T[],
  sort: SortState<K> | null,
  extractors: Record<K, (row: T) => SortValue>
): T[] {
  if (!sort) return [...rows];
  const getter = extractors[sort.key];
  if (!getter) return [...rows];
  return [...rows].sort((a, b) => compareSortValues(getter(a), getter(b), sort.direction));
}

export function useTableSort<K extends string>(
  initial: SortState<K> | null = null
): {
  sort: SortState<K> | null;
  onSort: (key: K, defaultDirection?: SortDirection) => void;
  setSort: React.Dispatch<React.SetStateAction<SortState<K> | null>>;
} {
  const [sort, setSort] = useState<SortState<K> | null>(initial);
  const onSort = useCallback((key: K, defaultDirection: SortDirection = 'desc') => {
    setSort((prev) => toggleSortState(prev, key, defaultDirection));
  }, []);
  return { sort, onSort, setSort };
}
