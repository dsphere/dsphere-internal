import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const PAGINATION_BLUE = '#0066ff';

export interface PaginationProps {
  /** 总条数 */
  total: number;
  /** 每页条数 */
  pageSize: number;
  /** 当前页码（1-based） */
  currentPage: number;
  /** 页码或每页条数变化时回调 */
  onChange: (params: { page: number; pageSize: number }) => void;
  /** 每页条数选项，默认 [10, 20, 50, 100] */
  pageSizeOptions?: number[];
  /** 文案（可选） */
  labels?: {
    showing?: string;
    to?: string;
    of?: string;
    results?: string;
    prev?: string;
    next?: string;
    go?: string;
    perPageSuffix?: string;
  };
}

function getPageNumbers(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const list: (number | 'ellipsis')[] = [];
  list.push(1);
  if (currentPage > 3) list.push('ellipsis');
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  for (let i = start; i <= end; i++) {
    if (i !== 1 && i !== totalPages) list.push(i);
  }
  if (currentPage < totalPages - 2) list.push('ellipsis');
  if (totalPages > 1) list.push(totalPages);
  return list;
}

export const Pagination: React.FC<PaginationProps> = ({
  total,
  pageSize,
  currentPage,
  onChange,
  pageSizeOptions = [10, 20, 50, 100],
  labels = {}
}) => {
  const [jumpInput, setJumpInput] = useState('');
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, total);

  const {
    showing = '显示',
    to = '至',
    of = '共',
    results = '条结果',
    prev = '上一页',
    next = '下一页',
    go = '前往',
    perPageSuffix = '/ 页'
  } = labels;

  const handlePageChange = (page: number) => {
    const p = Math.max(1, Math.min(totalPages, page));
    onChange({ page: p, pageSize });
  };

  const handlePageSizeChange = (size: number) => {
    setJumpInput('');
    onChange({ page: 1, pageSize: size });
  };

  const handleJump = () => {
    const p = Number.parseInt(jumpInput.trim(), 10);
    if (Number.isNaN(p) || p < 1) return;
    handlePageChange(p);
    setJumpInput('');
  };

  const pageNumbers = getPageNumbers(currentPage, totalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-0 py-3 bg-white text-gray-600 text-sm">
      {/* 显示 X 至 Y 共 Z 条结果 */}
      <div className="text-gray-600">
        {showing} <span className="font-medium text-gray-800">{start}</span> {to}{' '}
        <span className="font-medium text-gray-800">{end}</span> {of}{' '}
        <span className="font-medium text-gray-800">{total}</span> {results}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {/* 每页条数：10 / 页 */}
        <div className="inline-flex items-center gap-1.5">
          <select
            value={pageSize}
            onChange={(e) => handlePageSizeChange(Number(e.target.value))}
            className="h-8 min-w-[4rem] pl-2 pr-7 border border-gray-200 rounded-md bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-offset-0 focus:ring-[#0066ff]/40"
            style={{ color: '#374151' }}
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <span className="text-gray-500 whitespace-nowrap">{perPageSuffix}</span>
        </div>

        {/* 上一页、页码、下一页 */}
        <div className="inline-flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage <= 1}
            className="flex items-center justify-center w-8 h-8 rounded-md border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            title={prev}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`e-${idx}`} className="flex items-center justify-center w-8 h-8 text-gray-400">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => handlePageChange(item)}
                className={`min-w-[2rem] h-8 px-2 rounded-md border font-medium ${
                  item === currentPage
                    ? 'border-[#0066ff] bg-[#0066ff] text-white'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
                style={item === currentPage ? { backgroundColor: PAGINATION_BLUE, borderColor: PAGINATION_BLUE } : undefined}
              >
                {item}
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage >= totalPages}
            className="flex items-center justify-center w-8 h-8 rounded-md border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            title={next}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* 跳转到指定页 */}
        <div className="inline-flex items-center gap-1.5">
          <input
            type="number"
            min={1}
            max={totalPages}
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleJump()}
            placeholder={String(currentPage)}
            className="w-12 h-8 text-center border border-gray-200 rounded-md bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-offset-0 focus:ring-[#0066ff]/40"
          />
          <button
            type="button"
            onClick={handleJump}
            className="h-8 px-3 rounded-md font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-offset-0 focus:ring-[#0066ff]/40"
            style={{ backgroundColor: PAGINATION_BLUE }}
          >
            {go}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Pagination;
