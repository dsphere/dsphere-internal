
import React, { useState, useRef } from 'react';
import { X, Upload, Download, FileSpreadsheet, AlertTriangle, CheckCircle } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import * as XLSX from 'xlsx';
import { CustomerStatus } from '../../types';

interface CustomerImportModalProps {
    isOpen: boolean;
    onClose: () => void;
    onImport: (customers: any[]) => Promise<void>;
}

const CustomerImportModal: React.FC<CustomerImportModalProps> = ({ isOpen, onClose, onImport }) => {
    const { t } = useLanguage();
    const [file, setFile] = useState<File | null>(null);
    const [previewData, setPreviewData] = useState<any[]>([]);
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    if (!isOpen) return null;

    const handleDownloadTemplate = () => {
        const headers = [
            ['Company Name *', 'Short Name', 'Industry', 'Region', 'Country', 'City', 'Status', 'Employee Count', 'Annual Revenue', 'Phone', 'Website', 'Following Sales', 'Tags', 'Background', 'Supplier Platform']
        ];
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(headers);
        XLSX.utils.book_append_sheet(wb, ws, "Template");
        XLSX.writeFile(wb, "Customer_Import_Template.xlsx");
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        if (selectedFile) {
            setFile(selectedFile);
            setError(null);
            parseFile(selectedFile);
        }
    };

    const parseFile = async (file: File) => {
        try {
            const data = await file.arrayBuffer();
            const workbook = XLSX.read(data);
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

            // Basic validation: Check headers
            if (jsonData.length < 2) {
                setError(t('customer.import.error.emptyFile') || 'File appears to be empty.');
                setPreviewData([]);
                return;
            }

            // Map rows to objects
            // Assuming row 0 is header
            const headers = jsonData[0] as string[];
            const rows = jsonData.slice(1) as any[];

            const mappedData = rows.map((row: any) => {
                const obj: any = {};
                // Simple mapping based on index order matching template
                // 0: Company Name, 1: Short Name, 2: Industry, 3: Region, 4: Country, 5: City
                // 6: Status, 7: Employee Count, 8: Revenue, 9: Phone, 10: Website
                // 11: Following Sales, 12: Tags, 13: Background, 14: Supplier Platform

                if (!row[0]) return null; // Skip empty company names

                obj.companyName = row[0];
                obj.shortName = row[1];
                obj.industry = row[2];
                obj.region = row[3];
                obj.country = row[4];
                obj.city = row[5];

                // Validate Status
                const statusRaw = row[6];
                if (Object.values(CustomerStatus).includes(statusRaw)) {
                    obj.status = statusRaw;
                } else {
                    obj.status = 'Prospect'; // Default
                }

                obj.employeeCount = parseInt(row[7]) || 0;
                obj.annualRevenue = parseFloat(row[8]) || 0;
                obj.phoneNumber = row[9];
                obj.website = row[10];
                obj.followingSalesMember = row[11];
                obj.tags = row[12] ? row[12].toString().split(',').map((s: string) => s.trim()) : [];
                obj.importBackground = row[13];
                obj.supplierPlatform = row[14];

                // Construct addresses array from location fields
                if (obj.city || obj.country || obj.region) {
                    const parts = [obj.city, obj.country, obj.region].filter(Boolean);
                    obj.addresses = [{ type: 'HQ', address: parts.join(', ') }];
                }

                return obj;
            }).filter(Boolean); // Remove nulls

            setPreviewData(mappedData);
        } catch (err) {
            console.error(err);
            setError(t('customer.import.error.parseFailed') || 'Failed to parse file. Please ensure it is a valid Excel file.');
        }
    };

    const handleImport = async () => {
        if (previewData.length === 0) return;
        setIsProcessing(true);
        try {
            await onImport(previewData);
            onClose();
        } catch (e) {
            setError(t('customer.import.error.uploadFailed') || 'Failed to upload data. Please try again.');
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-fade-in">
                <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                    <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                        <FileSpreadsheet className="text-green-600" size={20} />
                        {t('customer.import.title')}
                    </h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
                        <X size={20} />
                    </button>
                </div>

                <div className="p-6 space-y-6">
                    {/* Step 1: Download Template */}
                    <div className="bg-blue-50 p-4 rounded-lg border border-blue-100">
                        <h4 className="text-sm font-semibold text-blue-800 mb-1">{t('customer.import.step1')}</h4>
                        <p className="text-xs text-blue-600 mb-3">{t('customer.import.step1.desc')}</p>
                        <button
                            onClick={handleDownloadTemplate}
                            className="text-xs flex items-center gap-1 bg-white border border-blue-200 text-blue-700 px-3 py-1.5 rounded hover:bg-blue-50 transition-colors font-medium shadow-sm"
                        >
                            <Download size={14} /> {t('customer.import.downloadTemplate')}
                        </button>
                    </div>

                    {/* Step 2: Upload */}
                    <div>
                        <h4 className="text-sm font-semibold text-gray-800 mb-2">{t('customer.import.step2')}</h4>
                        <div
                            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${file ? 'border-green-300 bg-green-50' : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50 cursor-pointer'}`}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <input
                                type="file"
                                ref={fileInputRef}
                                className="hidden"
                                accept=".xlsx, .xls"
                                onChange={handleFileChange}
                            />
                            {file ? (
                                <div className="flex flex-col items-center text-green-700">
                                    <CheckCircle size={32} className="mb-2" />
                                    <span className="font-medium text-sm">{file.name}</span>
                                    <span className="text-xs opacity-75">
                                        {previewData.length} {t('customer.import.recordsFound') || 'records found'}
                                    </span>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center text-gray-500">
                                    <Upload size={32} className="mb-2 opacity-50" />
                                    <span className="text-sm font-medium">{t('customer.import.dragDrop')}</span>
                                    <span className="text-xs opacity-75">{t('customer.import.onlyExcelFiles') || 'Only .xlsx or .xls files'}</span>
                                </div>
                            )}
                        </div>

                        <div className="text-xs text-gray-500 mt-2">
                            <p className="font-semibold">{t('customer.import.formatRequirements') || 'Format Requirements:'}</p>
                            <ul className="list-disc pl-4 space-y-1 mt-1">
                                <li>{t('customer.import.requirement.fileType') || 'File must be .xlsx or .xls'}</li>
                                <li>{t('customer.import.requirement.companyNameRequired') || 'Company Name is required.'}</li>
                                <li>{t('customer.import.requirement.validStatus') || 'Valid Status values: Active, Prospect, Churned, InActive.'}</li>
                                <li>{t('customer.import.requirement.emptyCompanySkipped') || 'Rows with empty Company Name will be skipped.'}</li>
                            </ul>
                        </div>
                    </div>

                    {error && (
                        <div className="flex items-start gap-2 bg-red-50 text-red-600 p-3 rounded-lg text-sm">
                            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    )}
                </div>

                <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors text-sm font-medium"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        onClick={handleImport}
                        disabled={!file || previewData.length === 0 || isProcessing}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isProcessing ? <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full"></span> : <Upload size={16} />}
                        {t('customer.import.confirm')}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default CustomerImportModal;
