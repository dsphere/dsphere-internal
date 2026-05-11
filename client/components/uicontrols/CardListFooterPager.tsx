import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Compact page row with ellipses when there are many pages (matches customer list / roadmap lists). */
function buildVisiblePageItems(currentPage: number, totalPages: number): Array<number | '...'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | '...'> = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('...');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push('...');
  pages.push(totalPages);
  return pages;
}

export interface CardListFooterPagerLabels {
  showing: string;
  to: string;
  of: string;
  results: string;
  /** Noun for the per-page dropdown, e.g. English "Page" → "10 / Page". */
  page: string;
  go: string;
}

export interface CardListFooterPagerProps {
  totalItems: number;
  currentPage: number;
  pageSize: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  labels: CardListFooterPagerLabels;
  pageSizeOptions?: number[];
  /** Merges with default footer bar layout classes. */
  className?: string;
  /** When set, replaces the default range summary on the left (`labels.showing` … `labels.results` are ignored for that side). */
  leftSummary?: React.ReactNode;
  /** Summary-only bar (no page size, arrows, or jump). Useful for non-paginated lists. */
  hideRightNav?: boolean;
}

/**
 * Card/table footer: left range summary, right page size, prev/next, page buttons, jump input.
 * Renders nothing when `totalItems` is 0, unless `hideRightNav` is true and `leftSummary` is set.
 */
const CardListFooterPager: React.FC<CardListFooterPagerProps> = ({
  totalItems,
  currentPage,
  pageSize,
  onPageChange = () => {},
  onPageSizeChange = () => {},
  labels,
  pageSizeOptions = [10, 20, 50, 100],
  className,
  leftSummary,
  hideRightNav = false,
}) => {
  const [goToPageInput, setGoToPageInput] = useState(String(currentPage));

  useEffect(() => {
    setGoToPageInput(String(currentPage));
  }, [currentPage]);

  const safePageSize = Math.max(pageSize, 1);
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const visiblePageItems = useMemo(
    () => buildVisiblePageItems(currentPage, totalPages),
    [currentPage, totalPages],
  );

  const rangeStart = totalItems <= 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = totalItems <= 0 ? 0 : Math.min(currentPage * pageSize, totalItems);

  if (hideRightNav) {
    if (totalItems <= 0 && leftSummary == null) return null;
    const rootClassOnly = className ?? 'border-t border-gray-100 p-4 flex items-center justify-between bg-white';
    return (
      <div className={rootClassOnly}>
        <div className="text-sm text-gray-500">
          {leftSummary ?? (
            <>
              {labels.showing}{' '}
              <span className="font-medium">{rangeStart}</span> {labels.to}{' '}
              <span className="font-medium">{rangeEnd}</span> {labels.of}{' '}
              <span className="font-medium">{totalItems}</span> {labels.results}
            </>
          )}
        </div>
      </div>
    );
  }

  if (totalItems <= 0) {
    return null;
  }

  const applyJump = () => {
    const target = parseInt(goToPageInput, 10);
    if (Number.isNaN(target)) return;
    onPageChange(Math.min(Math.max(target, 1), totalPages));
  };

  const rootClass = className ?? 'border-t border-gray-100 p-4 flex items-center justify-between bg-white';

  return (
    <div className={rootClass}>
      <div className="text-sm text-gray-500">
        {leftSummary ?? (
          <>
            {labels.showing}{' '}
            <span className="font-medium">{rangeStart}</span> {labels.to}{' '}
            <span className="font-medium">{rangeEnd}</span> {labels.of}{' '}
            <span className="font-medium">{totalItems}</span> {labels.results}
          </>
        )}
      </div>

      <div className="flex items-center gap-3">
        <select
          value={pageSize}
          onChange={(e) => onPageSizeChange(parseInt(e.target.value, 10))}
          className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm text-gray-600 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {pageSizeOptions.map((n) => (
            <option key={n} value={n}>
              {n} / {labels.page}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onPageChange(Math.max(currentPage - 1, 1))}
          disabled={currentPage === 1}
          className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft size={16} />
        </button>

        {visiblePageItems.map((item, idx) => {
          if (item === '...') {
            return (
              <span key={`ellipsis-${idx}`} className="w-8 text-center text-gray-400 text-sm">
                ...
              </span>
            );
          }
          return (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                currentPage === item
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              {item}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onPageChange(Math.min(currentPage + 1, totalPages))}
          disabled={currentPage === totalPages}
          className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronRight size={16} />
        </button>
        <div className="flex items-center gap-1.5 ml-1">
          <span className="text-xs text-gray-500">{labels.go}</span>
          <input
            type="number"
            min={1}
            max={totalPages}
            value={goToPageInput}
            onChange={(e) => setGoToPageInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                applyJump();
              }
            }}
            className="w-16 px-2 py-1.5 border border-gray-200 rounded-lg text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
    </div>
  );
};

export default CardListFooterPager;
