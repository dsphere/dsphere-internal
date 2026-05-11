import React from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { translateRecordStatus } from '../employeeLoanLabels';
import { WriteoffRow } from '../EmployeeLoanWriteoffDrawer';

type EmployeeLoanWriteoffsListProps = {
    rows: WriteoffRow[];
    t: (key: string) => string;
    onRowClick: (row: WriteoffRow) => void;
    statusBadge: (status: string) => string;
    statusIcon: (status: string) => React.ReactNode;
    onDownloadPdf?: (id: string) => void | Promise<void>;
    downloadingId?: string | null;
};

const EmployeeLoanWriteoffsList: React.FC<EmployeeLoanWriteoffsListProps> = ({
    rows,
    t,
    onRowClick,
    statusBadge,
    statusIcon,
    onDownloadPdf,
    downloadingId = null
}) => (
    <div className="divide-y divide-gray-100">
        {rows.map((w) => (
            <div
                key={w.id}
                className="flex items-center gap-4 px-6 py-4 hover:bg-purple-50/30 cursor-pointer transition-colors group relative"
                onClick={() => onRowClick(w)}
            >
                <div className="flex-shrink-0 w-10 h-10 rounded-full bg-purple-50 flex items-center justify-center">
                    <FileSpreadsheet size={18} className="text-purple-600" />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-medium text-gray-900 text-sm">#{w.id}</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-500">
                        <span>{t('employeeLoan.writeoff.posted')}: {w.postedAt ? new Date(w.postedAt).toLocaleString() : '—'}</span>
                    </div>
                </div>
                <div className="text-right shrink-0">
                    <div className="font-semibold text-gray-900 text-sm">
                        {w.totalAmount != null ? Number(w.totalAmount).toFixed(2) : '—'}
                    </div>
                    <div className="mt-1">
                        <span className={statusBadge(String(w.status || ''))}>
                            {statusIcon(String(w.status || ''))}
                            {translateRecordStatus(t, String(w.status || ''))}
                        </span>
                    </div>
                </div>
                {onDownloadPdf ? (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            void onDownloadPdf(String(w.id));
                        }}
                        className="absolute right-4 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded transition-colors shadow-sm text-gray-700 bg-gray-100 border-gray-200 hover:bg-gray-200 opacity-0 group-hover:opacity-100"
                        disabled={downloadingId === String(w.id)}
                    >
                        {downloadingId === String(w.id) ? (
                            <Loader2 size={14} className="animate-spin text-blue-600" />
                        ) : (
                            <Download size={14} />
                        )}
                        PDF
                    </button>
                ) : null}
            </div>
        ))}
    </div>
);

export default EmployeeLoanWriteoffsList;
