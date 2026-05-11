
import React from 'react';
import { Order, Customer, Project } from '../../types';
import CustomerSelect from '../uicontrols/CustomerSelect';
import { Building2 } from 'lucide-react';
import StandardCombox from '../uicontrols/StandardCombox';

interface OrderDrawerBasicInfoProps {
    formData: Partial<Order>;
    customers: Customer[];
    projects: Project[];
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
    readOnly?: boolean;
    t: (key: string) => string;
    /** When true (SETTINGS READ), project field is optional — matches server validation. */
    isProjectOptional?: boolean;
    className?: string;
}

export default function OrderDrawerBasicInfo({
    formData,
    customers,
    projects,
    handleChange,
    readOnly,
    t,
    isProjectOptional = false,
    className
}: OrderDrawerBasicInfoProps) {
    const isDisabled = readOnly;
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2';
    const cardIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';

    // Filter projects by selected customer
    const filteredProjects = projects.filter(p => p.customerId === formData.customerId);
    const projectOptions = filteredProjects.map((project) => ({ value: project.name, label: project.name }));

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Core Info */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className={cardTitleClass}>
                    <span className={cardIconClass}>
                        <Building2 size={14} />
                    </span>
                    <span>{t('order.form.project')}</span>
                </h3>

                <div className="space-y-3">
                    <div>
                        <label className="text-sm font-medium text-gray-700">{t('order.form.company')} *</label>
                        <CustomerSelect
                            value={formData.customerId || ''}
                            onChange={(val) => handleChange({ target: { name: 'customerId', value: val } } as any)}
                            customers={customers}
                            disabled={isDisabled}
                            required
                            name="customerId"
                            placeholder={t('order.basicInfo.selectCompany')}
                        />
                    </div>
                    <div>
                        <label className="text-sm font-medium text-gray-700">
                            {t('order.form.project')} {!isProjectOptional && '*'}
                            {isProjectOptional && <span className="text-xs text-gray-400 font-normal ml-2">({t('common.optional')})</span>}
                        </label>
                        <StandardCombox
                            options={projectOptions}
                            value={String(formData.projectName || '')}
                            onChange={(value) => handleChange({ target: { name: 'projectName', value: String(value || '') } } as any)}
                            disabled={isDisabled || !formData.customerId}
                            placeholder={t('order.basicInfo.selectProject')}
                        />
                        {formData.customerId && filteredProjects.length === 0 && (
                            <p className="text-xs text-orange-500 mt-1">{t('order.basicInfo.noActiveProjects')}</p>
                        )}
                    </div>
                    <div>
                        <label className="text-sm font-medium text-gray-700">{t('order.form.requirement')}</label>
                        <textarea
                            name="requirement"
                            value={formData.requirement || ''}
                            onChange={handleChange}
                            disabled={isDisabled}
                            rows={2}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none disabled:bg-gray-100 disabled:text-gray-500"
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};
