
import React, { useState, useEffect } from 'react';
import { Order } from '../../types';
import { Upload, Eye, ExternalLink, FileText, FileKey, ScrollText, X, Loader2 } from 'lucide-react';

import { fetchAndDecryptFile, isEncryptedFile, revokeObjectURL, getFilePath as getEncryptedFilePath, isPdfFile, isImageFile, isTextFile, getFileName } from '../../utils/previewEncryptedFile';

interface OrderDrawerFilesProps {
    formData: Partial<Order>;
    handleInvoiceUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleContractUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleLicenseUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
    isUploadingInvoice: boolean;
    isUploadingContract: boolean;
    isUploadingLicense: boolean;
    onPreviewInvoice: (url: string) => void;
    readOnly?: boolean;
    t: (key: string) => string;
}

const OrderDrawerFiles: React.FC<OrderDrawerFilesProps> = ({
    formData,
    handleInvoiceUpload,
    handleContractUpload,
    handleLicenseUpload,
    isUploadingInvoice,
    isUploadingContract,
    isUploadingLicense,
    onPreviewInvoice,
    readOnly,
    t
}) => {
    const isUploadDisabled = readOnly;

    // Extract URL strings safely
    const contractUrlString = getEncryptedFilePath(formData.contractUrl);
    const invoiceUrlString = getEncryptedFilePath(formData.invoiceUrl);
    const licenseUrlString = getEncryptedFilePath(formData.licenseUrl);

    // Keep preview state local so route/location state is never mutated.
    const [previewFile, setPreviewFile] = useState<{ type: 'contract' | 'invoice' | 'license'; data: any } | null>(null);

    const [textContent, setTextContent] = useState<string>('');
    const [loadingText, setLoadingText] = useState(false);
    const [decryptedUrl, setDecryptedUrl] = useState<string | null>(null);
    const [isDecrypting, setIsDecrypting] = useState(false);
    const [isDecryptedFile, setIsDecryptedFile] = useState(false); // Track if current preview is a decrypted file

    // Cleanup decrypted URL when preview closes
    useEffect(() => {
        return () => {
            if (decryptedUrl) {
                revokeObjectURL(decryptedUrl);
            }
        };
    }, [decryptedUrl]);

    const handlePreview = async (type: 'contract' | 'invoice' | 'license', data: any) => {
        // Check if file is encrypted using the module helper
        const isEncrypted = isEncryptedFile(data);

        // If encrypted, set decrypting state BEFORE opening modal
        if (isEncrypted) {
            setIsDecrypting(true);
        }

        // Open the modal
        setPreviewFile({ type, data });
        setTextContent('');
        setIsDecryptedFile(false); // Reset flag

        // Clean up previous decrypted URL
        if (decryptedUrl) {
            revokeObjectURL(decryptedUrl);
            setDecryptedUrl(null);
        }

        // console.log('[OrderDrawerFiles] Preview data:', { data, isEncrypted });

        // Handle Encrypted File
        if (isEncrypted) {
            try {
                // Fetch and decrypt using the shared module
                // Defaulting to PDF MIME type as per original logic
                const blobUrl = await fetchAndDecryptFile(data, 'application/pdf');

                setDecryptedUrl(blobUrl);
                setIsDecryptedFile(true);
            } catch (error) {
                console.error('[OrderDrawerFiles] Failed to decrypt file:', error);
                setTextContent(t('order.files.decryptFailed'));
            } finally {
                setIsDecrypting(false);
            }
            return;
        }

        // Handle Non-Encrypted Files
        // Construct Proxy URL manually for non-encrypted files (or reusable helper if available)
        const filePath = getEncryptedFilePath(data);
        let finalUrl = filePath;
        if (filePath && !filePath.startsWith('http') && !filePath.startsWith('/api')) {
            finalUrl = `/api/oss/proxy?key=${encodeURIComponent(filePath)}`;
        }

        // If it's a text file, fetch content to display
        if (isTextFile(data)) {
            setLoadingText(true);
            try {
                const response = await fetch(finalUrl);
                if (!response.ok) throw new Error('Failed to fetch text file');
                const text = await response.text();
                setTextContent(text);
            } catch (error) {
                console.error('Failed to load text file:', error);
                setTextContent(t('order.files.loadContentFailed'));
            } finally {
                setLoadingText(false);
            }
        } else {
            // For standard PDF/Images, just use the proxy URL
            setDecryptedUrl(finalUrl);
        }
    };

    const getFileTypeLabel = (type: 'contract' | 'invoice' | 'license'): string => {
        switch (type) {
            case 'contract': return t('order.files.salesContract');
            case 'invoice': return t('order.files.invoice');
            case 'license': return t('order.files.license');
            default: return t('order.files.file');
        }
    };

    return (
        <div className="space-y-6 animate-fade-in">

            {/* Contract Upload */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <ScrollText size={16} /> {t('order.files.salesContract')}
                </h3>
                <div className="space-y-3">
                    <div className="flex items-center gap-3">
                        <input
                            type="file"
                            id="contract-upload"
                            className="hidden"
                            onChange={handleContractUpload}
                            disabled={isUploadingContract || isUploadDisabled}
                        />
                        <label
                            htmlFor="contract-upload"
                            className={`flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700 ${isUploadingContract || isUploadDisabled ? 'opacity-50 cursor-not-allowed bg-gray-50' : 'cursor-pointer'}`}
                        >
                            {isUploadingContract ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-gray-500 border-t-transparent"></span> : <Upload size={16} />}
                            {contractUrlString ? t('order.contract.replace') : t('order.contract.upload')}
                        </label>
                        {contractUrlString && (
                            <button
                                type="button"
                                onClick={() => handlePreview('contract', formData.contractUrl)}
                                className="text-blue-600 hover:text-blue-800 text-sm flex items-center gap-1 font-medium"
                            >
                                {isPdfFile(formData.contractUrl) ? <Eye size={16} /> : <ExternalLink size={16} />}
                                {isPdfFile(formData.contractUrl) ? t('order.contract.preview') : t('order.contract.view')}
                            </button>
                        )}
                    </div>
                    {contractUrlString && (
                        <p className="text-xs text-gray-500 truncate flex items-center gap-1">
                            <FileText size={12} className="flex-shrink-0" />
                            {getFileName(formData.contractUrl)}
                        </p>
                    )}
                </div>
            </div>

            {/* Invoice Upload */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <FileText size={16} /> {t('order.files.invoice')}
                </h3>
                <div className="space-y-3">
                    <div className="flex items-center gap-3">
                        <input
                            type="file"
                            id="invoice-upload"
                            className="hidden"
                            onChange={handleInvoiceUpload}
                            disabled={isUploadingInvoice || readOnly}
                        />
                        <label
                            htmlFor="invoice-upload"
                            className={`flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700 ${isUploadingInvoice || readOnly ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                            {isUploadingInvoice ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-gray-500 border-t-transparent"></span> : <Upload size={16} />}
                            {invoiceUrlString ? t('order.invoice.replace') : t('order.invoice.upload')}
                        </label>
                        {invoiceUrlString && (
                            <button
                                type="button"
                                onClick={() => handlePreview('invoice', formData.invoiceUrl)}
                                className="text-blue-600 hover:text-blue-800 text-sm flex items-center gap-1 font-medium"
                            >
                                {isPdfFile(formData.invoiceUrl) ? <Eye size={16} /> : <ExternalLink size={16} />}
                                {isPdfFile(formData.invoiceUrl) ? t('order.invoice.preview') : t('order.invoice.view')}
                            </button>
                        )}
                    </div>
                    {invoiceUrlString && (
                        <p className="text-xs text-gray-500 truncate flex items-center gap-1">
                            <FileText size={12} className="flex-shrink-0" />
                            {getFileName(formData.invoiceUrl)}
                        </p>
                    )}
                </div>
            </div>

            {/* License Upload */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <FileKey size={16} /> {t('order.license.title')}
                </h3>
                <div className="space-y-3">
                    <div className="flex items-center gap-3">
                        <input
                            type="file"
                            id="license-upload"
                            className="hidden"
                            onChange={handleLicenseUpload}
                            disabled={isUploadingLicense || readOnly}
                        />
                        <label
                            htmlFor="license-upload"
                            className={`flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700 ${isUploadingLicense || readOnly ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                            {isUploadingLicense ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-gray-500 border-t-transparent"></span> : <Upload size={16} />}
                            {licenseUrlString ? t('order.license.replace') : t('order.license.upload')}
                        </label>
                        {licenseUrlString && (
                            <button
                                type="button"
                                onClick={() => handlePreview('license', formData.licenseUrl)}
                                className="text-blue-600 hover:text-blue-800 text-sm flex items-center gap-1 font-medium"
                            >
                                {isPdfFile(formData.licenseUrl) ? <Eye size={16} /> : <ExternalLink size={16} />}
                                {isPdfFile(formData.licenseUrl) ? t('order.license.preview') : t('order.license.view')}
                            </button>
                        )}
                    </div>
                    {licenseUrlString && (
                        <p className="text-xs text-gray-500 truncate flex items-center gap-1">
                            <FileText size={12} className="flex-shrink-0" />
                            {getFileName(formData.licenseUrl)}
                        </p>
                    )}
                </div>
            </div>

            {/* Preview Modal */}
            {previewFile && (
                <>
                    {/* Backdrop */}
                    <div
                        className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]"
                        onClick={() => setPreviewFile(null)}
                    />

                    {/* Modal */}
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                        <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] flex flex-col">
                            {/* Header */}
                            <div className="flex items-center justify-between p-4 border-b border-gray-200">
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-lg font-bold text-gray-900">{getFileTypeLabel(previewFile.type)}</h3>
                                    <p className="text-sm text-gray-500 mt-1 truncate flex items-center gap-1">
                                        <FileText size={14} className="flex-shrink-0" />
                                        {getFileName(previewFile.data)}
                                    </p>
                                </div>
                                <button
                                    onClick={() => setPreviewFile(null)}
                                    className="ml-4 p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            {/* Content */}
                            <div className="flex-1 overflow-auto bg-gray-50 p-4">
                                {isDecrypting ? (
                                    <div className="flex items-center justify-center h-full min-h-[600px]">
                                        <div className="flex flex-col items-center gap-3">
                                            <Loader2 className="h-16 w-16 text-blue-600 animate-spin" />
                                            <p className="text-lg font-medium text-gray-700">{t('order.files.decrypting')}</p>
                                            <p className="text-sm text-gray-500">{t('order.files.decryptingPleaseWait')}</p>
                                        </div>
                                    </div>
                                ) : isDecryptedFile || isPdfFile(previewFile.data) ? (
                                    <iframe
                                        src={decryptedUrl || ''}
                                        className="w-full h-full min-h-[600px] rounded-lg border border-gray-200"
                                        title={getFileTypeLabel(previewFile.type)}
                                    />
                                ) : isImageFile(previewFile.data) ? (
                                    <div className="flex items-center justify-center h-full">
                                        <img
                                            src={decryptedUrl || ''}
                                            alt={getFileTypeLabel(previewFile.type)}
                                            className="max-w-full max-h-full object-contain rounded-lg shadow-lg"
                                        />
                                    </div>
                                ) : isTextFile(previewFile.data) ? (
                                    <div className="w-full h-full min-h-[600px] bg-white rounded-lg border border-gray-200 p-4">
                                        {loadingText || isDecrypting ? (
                                            <div className="flex items-center justify-center h-full">
                                                <div className="flex flex-col items-center gap-3">
                                                    <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent"></div>
                                                    <p className="text-sm text-gray-500">
                                                        {isDecrypting ? t('order.files.decrypting') : t('order.files.loadingContent')}
                                                    </p>
                                                </div>
                                            </div>
                                        ) : (
                                            <pre className="text-sm font-mono whitespace-pre-wrap break-words overflow-auto max-h-full">
                                                {textContent}
                                            </pre>
                                        )}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center h-full text-gray-500 py-16">
                                        <FileText size={64} className="mb-4 opacity-50" />
                                        <p className="text-lg font-medium mb-2">{t('order.files.previewNotAvailable')}</p>
                                        <p className="text-sm">{t('order.files.cannotPreview')}</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default OrderDrawerFiles;
