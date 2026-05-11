import React, { useState } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { CheckCircle, Circle, Clock, AlertCircle, Briefcase } from 'lucide-react';

interface BusinessStage {
    id: string;
    titleKey: string;
    descriptionKey: string;
    status: 'pending' | 'in_progress' | 'completed' | 'issue';
    date?: string;
}

const ProjectDrawerBusiness: React.FC = () => {
    const { t } = useLanguage();

    const [stages, setStages] = useState<BusinessStage[]>([
        {
            id: '1',
            titleKey: 'project.business.stage.nda.title',
            descriptionKey: 'project.business.stage.nda.description',
            status: 'completed',
            date: '2023-09-15'
        },
        {
            id: '2',
            titleKey: 'project.business.stage.needsAnalysis.title',
            descriptionKey: 'project.business.stage.needsAnalysis.description',
            status: 'completed',
            date: '2023-09-20'
        },
        {
            id: '3',
            titleKey: 'project.business.stage.technicalProposal.title',
            descriptionKey: 'project.business.stage.technicalProposal.description',
            status: 'completed',
            date: '2023-09-25'
        },
        {
            id: '4',
            titleKey: 'project.business.stage.initialQuote.title',
            descriptionKey: 'project.business.stage.initialQuote.description',
            status: 'in_progress',
            date: '2023-09-28'
        },
        {
            id: '5',
            titleKey: 'project.business.stage.budgetApproval.title',
            descriptionKey: 'project.business.stage.budgetApproval.description',
            status: 'pending'
        },
        {
            id: '6',
            titleKey: 'project.business.stage.contractNegotiation.title',
            descriptionKey: 'project.business.stage.contractNegotiation.description',
            status: 'pending'
        },
        {
            id: '7',
            titleKey: 'project.business.stage.purchaseOrder.title',
            descriptionKey: 'project.business.stage.purchaseOrder.description',
            status: 'pending'
        },
        {
            id: '8',
            titleKey: 'project.business.stage.invoicingPayment.title',
            descriptionKey: 'project.business.stage.invoicingPayment.description',
            status: 'pending'
        }
    ]);

    const handleStatusChange = (id: string, newStatus: BusinessStage['status']) => {
        setStages(prev => prev.map(s => s.id === id ? { ...s, status: newStatus } : s));
    };

    return (
        <div className="space-y-6 animate-fade-in p-4">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-lg font-medium text-gray-900">{t('project.business.title')}</h3>
                    <p className="text-sm text-gray-500">{t('project.business.subtitle')}</p>
                </div>
                <div className="text-sm text-gray-500 bg-gray-50 px-3 py-1 rounded-full border border-gray-200">
                    {t('project.business.estimatedClosing')}: <span className="font-medium text-gray-900">{t('project.business.estimatedClosingDate')}</span>
                </div>
            </div>

            <div className="relative">
                {/* Vertical Line */}
                <div className="absolute left-6 top-4 bottom-4 w-0.5 bg-gray-200" />

                <div className="space-y-8">
                    {stages.map((stage) => (
                        <div key={stage.id} className="relative flex items-start gap-4">
                            {/* Icon */}
                            <div className="relative z-10 flex-shrink-0 bg-white">
                                {stage.status === 'completed' && (
                                    <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center text-green-600 border-4 border-white shadow-sm">
                                        <CheckCircle size={24} />
                                    </div>
                                )}
                                {stage.status === 'in_progress' && (
                                    <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 border-4 border-white shadow-sm ring-4 ring-blue-50/50">
                                        <Clock size={24} className="animate-pulse" />
                                    </div>
                                )}
                                {stage.status === 'pending' && (
                                    <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 border-4 border-white shadow-sm">
                                        <Circle size={24} />
                                    </div>
                                )}
                                {stage.status === 'issue' && (
                                    <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center text-red-600 border-4 border-white shadow-sm">
                                        <AlertCircle size={24} />
                                    </div>
                                )}
                            </div>

                            {/* Content */}
                            <div className={`flex-1 pt-1 ${stage.status === 'pending' ? 'opacity-60' : ''}`}>
                                <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
                                    <div className="flex items-start justify-between mb-2">
                                        <h4 className="font-semibold text-gray-900">{t(stage.titleKey)}</h4>
                                        {stage.date && (
                                            <span className="text-xs text-gray-500 font-medium bg-gray-50 px-2 py-1 rounded">
                                                {stage.date}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-gray-600 text-sm mb-4">{t(stage.descriptionKey)}</p>

                                    {/* Actions for Demo */}
                                    <div className="flex gap-2">
                                        {stage.status !== 'completed' && (
                                            <button
                                                onClick={() => handleStatusChange(stage.id, 'completed')}
                                                className="text-xs px-2 py-1 bg-green-50 text-green-700 rounded border border-green-100 hover:bg-green-100 transition-colors"
                                            >
                                                {t('project.business.action.markComplete')}
                                            </button>
                                        )}
                                        {stage.status !== 'in_progress' && stage.status !== 'completed' && (
                                            <button
                                                onClick={() => handleStatusChange(stage.id, 'in_progress')}
                                                className="text-xs px-2 py-1 bg-blue-50 text-blue-700 rounded border border-blue-100 hover:bg-blue-100 transition-colors"
                                            >
                                                {t('project.business.action.start')}
                                            </button>
                                        )}
                                        {stage.status !== 'issue' && stage.status !== 'completed' && (
                                            <button
                                                onClick={() => handleStatusChange(stage.id, 'issue')}
                                                className="text-xs px-2 py-1 bg-red-50 text-red-700 rounded border border-red-100 hover:bg-red-100 transition-colors"
                                            >
                                                {t('project.business.action.reportIssue')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="mt-8 p-4 bg-purple-50 border border-purple-100 rounded-lg text-sm text-purple-800 flex items-start gap-3">
                <Briefcase size={18} className="mt-0.5 flex-shrink-0" />
                <div>
                    <strong>{t('project.business.commercialNote')}:</strong> {t('project.business.commercialNoteText')}
                </div>
            </div>
        </div>
    );
};

export default ProjectDrawerBusiness;
