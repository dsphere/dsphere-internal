import React from 'react';
import { Award, Calendar, Building2, Hash, CheckCircle, AlertCircle } from 'lucide-react';
import { Candidate } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface CertificatesTabProps {
    formData: Partial<Candidate>;
    setFormData: (data: Partial<Candidate>) => void;
    isEditMode?: boolean;
}

const CertificatesTab: React.FC<CertificatesTabProps> = ({ formData }) => {
    const { t } = useLanguage();

    const formatDate = (dateString: string | undefined) => {
        if (!dateString) return null;
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
    };

    const isExpired = (expiryDate: string | undefined) => {
        if (!expiryDate) return false;
        return new Date(expiryDate) < new Date();
    };

    if (!formData.certificates || formData.certificates.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <Award size={48} className="mb-3 opacity-50" />
                <p className="text-sm">No certificates recorded</p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {formData.certificates.map((certificate, index) => {
                const expired = isExpired(certificate.expiryDate);

                return (
                    <div
                        key={index}
                        className={`bg-white border-2 rounded-xl p-5 shadow-sm hover:shadow-md transition-all ${expired ? 'border-red-200 bg-red-50/30' : 'border-amber-200 bg-gradient-to-br from-amber-50 to-yellow-50'
                            }`}
                    >
                        {/* Certificate Icon & Status */}
                        <div className="flex items-start justify-between mb-3">
                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-md">
                                <Award size={24} className="text-white" />
                            </div>
                            {certificate.expiryDate && (
                                <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${expired
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-green-100 text-green-700'
                                    }`}>
                                    {expired ? (
                                        <>
                                            <AlertCircle size={12} />
                                            <span>Expired</span>
                                        </>
                                    ) : (
                                        <>
                                            <CheckCircle size={12} />
                                            <span>Valid</span>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Certificate Name */}
                        <h3 className="text-base font-bold text-gray-900 mb-2 line-clamp-2">
                            {certificate.name || 'Certificate name not specified'}
                        </h3>

                        {/* Issuer */}
                        {certificate.issuer && (
                            <div className="flex items-center gap-2 text-sm text-gray-600 mb-2">
                                <Building2 size={14} className="text-amber-600" />
                                <span className="font-medium">{certificate.issuer}</span>
                            </div>
                        )}

                        {/* Credential ID */}
                        {certificate.credentialId && (
                            <div className="flex items-center gap-2 text-xs text-gray-500 mb-3">
                                <Hash size={12} className="text-gray-400" />
                                <span className="font-mono">{certificate.credentialId}</span>
                            </div>
                        )}

                        {/* Dates */}
                        <div className="space-y-1.5 pt-3 border-t border-gray-200">
                            {certificate.issueDate && (
                                <div className="flex items-center gap-2 text-xs text-gray-600">
                                    <Calendar size={12} className="text-gray-400" />
                                    <span>Issued: {formatDate(certificate.issueDate)}</span>
                                </div>
                            )}
                            {certificate.expiryDate && (
                                <div className={`flex items-center gap-2 text-xs ${expired ? 'text-red-600 font-medium' : 'text-gray-600'
                                    }`}>
                                    <Calendar size={12} className={expired ? 'text-red-400' : 'text-gray-400'} />
                                    <span>Expires: {formatDate(certificate.expiryDate)}</span>
                                </div>
                            )}
                            {!certificate.expiryDate && certificate.issueDate && (
                                <div className="flex items-center gap-2 text-xs text-green-600 font-medium">
                                    <CheckCircle size={12} />
                                    <span>No expiration</span>
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default CertificatesTab;
