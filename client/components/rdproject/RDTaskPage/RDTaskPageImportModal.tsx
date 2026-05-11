import React, { type RefObject } from 'react';
import { AlertTriangle, Loader2, Upload, X } from 'lucide-react';
import type { RDTaskImportPreviewRow } from './types';

export interface RDTaskPageImportModalProps {
    isOpen: boolean;
    importInputRef: RefObject<HTMLInputElement | null>;
    importFileName: string;
    isImporting: boolean;
    isParsingImport: boolean;
    importPreviewRows: RDTaskImportPreviewRow[];
    importSkippedRows: number;
    unresolvedPreviewRows: RDTaskImportPreviewRow[];
    blockUnresolvedRows: boolean;
    onBlockUnresolvedRowsChange: (checked: boolean) => void;
    importBlockedByStrictMode: boolean;
    onClose: () => void;
    onImportFile: (file: File) => void | Promise<void>;
    onConfirmImport: () => void | Promise<void>;
}

export const RDTaskPageImportModal: React.FC<RDTaskPageImportModalProps> = ({
    isOpen,
    importInputRef,
    importFileName,
    isImporting,
    isParsingImport,
    importPreviewRows,
    importSkippedRows,
    unresolvedPreviewRows,
    blockUnresolvedRows,
    onBlockUnresolvedRowsChange,
    importBlockedByStrictMode,
    onClose,
    onImportFile,
    onConfirmImport
}) => {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
            <div className="w-full max-w-4xl max-h-[88vh] bg-white rounded-xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
                    <div className="flex items-center gap-2">
                        <Upload size={18} className="text-blue-600" />
                        <h3 className="text-lg font-semibold text-gray-800">Batch Import RD Tasks</h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isImporting || isParsingImport}
                        className="text-gray-400 hover:text-gray-600 disabled:opacity-40"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="p-6 space-y-5 overflow-auto">
                    <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 text-sm text-blue-800">
                        <p className="font-semibold mb-1">XLS Format Specification</p>
                        <p>Accepted file types: <span className="font-medium">.xls, .xlsx</span></p>
                        <p className="mt-1">Required columns (header names): <span className="font-medium">title, creator, assignee, customers, description</span></p>
                        <p className="mt-1"><span className="font-medium">customers</span> should be comma-separated names. Rows with empty <span className="font-medium">title</span> are skipped.</p>
                    </div>

                    <input
                        ref={importInputRef}
                        type="file"
                        className="hidden"
                        accept=".xls,.xlsx"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void onImportFile(file);
                        }}
                    />

                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => importInputRef.current?.click()}
                            disabled={isImporting || isParsingImport}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-blue-200 text-blue-700 bg-white hover:bg-blue-50 transition-colors text-sm font-medium disabled:opacity-60"
                        >
                            {isParsingImport ? (
                                <>
                                    <Loader2 size={16} className="animate-spin" />
                                    Parsing...
                                </>
                            ) : (
                                <>
                                    <Upload size={16} />
                                    Upload XLS
                                </>
                            )}
                        </button>
                        <span className="text-sm text-gray-600 truncate">{importFileName || 'No file selected'}</span>
                    </div>

                    {importPreviewRows.length > 0 && (
                        <div className="space-y-4">
                            <div className="text-sm text-gray-700">
                                <span className="font-semibold">{importPreviewRows.length}</span> row(s) ready.
                                {importSkippedRows > 0 && (
                                    <span className="ml-2 text-amber-700">{importSkippedRows} row(s) skipped (empty title).</span>
                                )}
                                {unresolvedPreviewRows.length > 0 && (
                                    <span className="ml-2 text-amber-700">{unresolvedPreviewRows.length} row(s) have unresolved mappings.</span>
                                )}
                            </div>
                            <label className="flex items-center gap-2 text-sm text-gray-700">
                                <input
                                    type="checkbox"
                                    checked={blockUnresolvedRows}
                                    onChange={(e) => onBlockUnresolvedRowsChange(e.target.checked)}
                                    className="w-4 h-4 accent-blue-600"
                                />
                                <span>Block import when unresolved rows exist</span>
                            </label>
                            {importBlockedByStrictMode && (
                                <div className="text-xs text-red-600">
                                    Strict mode is on: resolve unresolved creator/assignee/customer mappings, or turn strict mode off to continue.
                                </div>
                            )}

                            {unresolvedPreviewRows.length > 0 && (
                                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                                    <div className="flex items-center gap-2 text-amber-800 font-medium text-sm mb-2">
                                        <AlertTriangle size={15} />
                                        Unresolved Mapping Preview
                                    </div>
                                    <div className="space-y-2 max-h-40 overflow-auto text-xs text-amber-900">
                                        {unresolvedPreviewRows.map((row) => (
                                            <div key={`${row.rowNumber}-${row.title}`} className="border border-amber-200 bg-white rounded p-2">
                                                <span className="font-semibold">Row {row.rowNumber}</span> - {row.title}
                                                {row.unresolvedCreator && <span className="ml-2">Creator: &quot;{row.creatorName}&quot; not found.</span>}
                                                {row.unresolvedAssignee && <span className="ml-2">Assignee: &quot;{row.assigneeName}&quot; not found.</span>}
                                                {row.unresolvedCustomers.length > 0 && (
                                                    <span className="ml-2">Customers not found: {row.unresolvedCustomers.join(', ')}</span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="border border-gray-200 rounded-lg overflow-hidden">
                                <div className="max-h-56 overflow-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead className="bg-gray-50 text-gray-500 uppercase sticky top-0">
                                            <tr>
                                                <th className="px-3 py-2">Row</th>
                                                <th className="px-3 py-2">Title</th>
                                                <th className="px-3 py-2">Creator</th>
                                                <th className="px-3 py-2">Assignee</th>
                                                <th className="px-3 py-2">Customers</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {importPreviewRows.slice(0, 30).map((row) => (
                                                <tr key={`${row.rowNumber}-${row.title}`} className="border-t border-gray-100">
                                                    <td className="px-3 py-2 text-gray-500">{row.rowNumber}</td>
                                                    <td className="px-3 py-2 text-gray-800">{row.title}</td>
                                                    <td className={`px-3 py-2 ${row.unresolvedCreator ? 'text-amber-700' : 'text-gray-700'}`}>
                                                        {row.creatorName || '-'}
                                                    </td>
                                                    <td className={`px-3 py-2 ${row.unresolvedAssignee ? 'text-amber-700' : 'text-gray-700'}`}>
                                                        {row.assigneeName || '-'}
                                                    </td>
                                                    <td className={`${row.unresolvedCustomers.length > 0 ? 'text-amber-700' : 'text-gray-700'} px-3 py-2`}>
                                                        {row.customerNames.length > 0 ? row.customerNames.join(', ') : '-'}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isImporting || isParsingImport}
                        className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 text-sm font-medium disabled:opacity-60"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={() => void onConfirmImport()}
                        disabled={isImporting || isParsingImport || importPreviewRows.length === 0 || importBlockedByStrictMode}
                        className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-60 inline-flex items-center gap-2"
                    >
                        {isImporting ? (
                            <>
                                <Loader2 size={15} className="animate-spin" />
                                Importing...
                            </>
                        ) : (
                            'Confirm Import'
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};
