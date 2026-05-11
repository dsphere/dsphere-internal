import React from 'react';
import { RDProject, SalesMember, Customer, ProductLine } from '../../types';
import { Flag, ChevronDown } from 'lucide-react';
import RichTextEditor from '../uicontrols/RichTextEditor';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import CustomerSelect from '../uicontrols/CustomerSelect';
import DatePicker from '../uicontrols/DatePicker';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';

interface RDProjectOverviewProps {
    formData: Partial<RDProject>;
    members: SalesMember[];
    customers: Customer[];
    productLines: ProductLine[];
    isEditing: boolean;
    onInputChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
    onFormDataChange: (data: Partial<RDProject> | ((prev: Partial<RDProject>) => Partial<RDProject>)) => void;
    onMembersChange: (memberIds: string[]) => void;
    t: (key: string) => string;
}

const RDProjectOverview: React.FC<RDProjectOverviewProps> = ({
    formData,
    members,
    customers,
    productLines,
    isEditing,
    onInputChange,
    onFormDataChange,
    onMembersChange,
    t
}) => {
    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-4">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Flag size={16} className="text-blue-500" />
                    {t('rdproject.drawer.section.basicInfo')}
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Project Name <span className="text-red-500">*</span></label>
                        <input
                            type="text"
                            name="name"
                            required
                            value={formData.name}
                            onChange={onInputChange}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all disabled:bg-gray-50 disabled:text-gray-500"
                            placeholder="e.g., Next Gen AI Model"
                            disabled={!isEditing}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Related Customers</label>
                        <CustomerSelect
                            value={formData.customerIds || []}
                            onChange={(value) => onFormDataChange({ ...formData, customerIds: value as string[] })}
                            customers={customers}
                            disabled={!isEditing}
                            placeholder="Select related customers"
                            multiple={true}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdproject.drawer.productLine')}</label>
                        <ProductLineMultiSelect
                            productLines={productLines}
                            selectedIds={formData.productLineId ? [String(formData.productLineId)] : []}
                            onChange={(ids) => onFormDataChange({ ...formData, productLineId: ids[0] || '' })}
                            selectionMode="single"
                            showLabel={false}
                            placeholder={t('rdproject.drawer.productLine.select')}
                            disabled={!isEditing}
                        />
                    </div>

                    <div>
                        <MemberMultiSelect
                            label="Team Members"
                            selectedIds={formData.members || []}
                            onChange={onMembersChange}
                            members={members}
                            disabled={!isEditing}
                            placeholder="Select team members"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdproject.drawer.status')}</label>
                        <div className="relative">
                            <select
                                name="status"
                                value={formData.status}
                                onChange={onInputChange}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none appearance-none bg-white disabled:bg-gray-50 disabled:text-gray-500"
                                disabled={!isEditing}
                            >
                                <option value="Planning">Planning</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Testing">Testing</option>
                                <option value="Completed">Completed</option>
                                <option value="On Hold">On Hold</option>
                                <option value="Cancelled">Cancelled</option>
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdproject.drawer.priority')}</label>
                        <div className="relative">
                            <select
                                name="priority"
                                value={formData.priority}
                                onChange={onInputChange}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none appearance-none bg-white disabled:bg-gray-50 disabled:text-gray-500"
                                disabled={!isEditing}
                            >
                                <option value="Low">Low</option>
                                <option value="Medium">Medium</option>
                                <option value="High">High</option>
                                <option value="Critical">Critical</option>
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                        </div>
                    </div>

                    <div>
                        <DatePicker
                            label="Start Date"
                            value={formData.startDate}
                            onChange={(date) => onFormDataChange({ ...formData, startDate: date })}
                            disabled={!isEditing}
                            placeholder="Select start date"
                        />
                    </div>

                    <div>
                        <DatePicker
                            label="Target Date"
                            value={formData.targetDate}
                            onChange={(date) => onFormDataChange({ ...formData, targetDate: date })}
                            disabled={!isEditing}
                            placeholder="Select target date"
                            min={formData.startDate}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Progress (%)
                            <span className="ml-2 text-xs font-normal text-gray-500 italic">Auto-calculated</span>
                        </label>
                        <div className="relative">
                            <input
                                type="number"
                                name="progress"
                                value={formData.progress || 0}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed"
                                disabled
                                min="0"
                                max="100"
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</div>
                        </div>
                        <div className="mt-2 bg-gray-200 rounded-full h-2 overflow-hidden">
                            <div
                                className="h-full bg-gradient-to-r from-blue-500 to-blue-600 transition-all"
                                style={{ width: `${formData.progress || 0}%` }}
                            />
                        </div>
                    </div>

                    <div>
                        <MemberSingleSelect
                            label="Team Lead"
                            selectedId={formData.teamLeadId || null}
                            onChange={(id) => onFormDataChange({ ...formData, teamLeadId: id as string || '' })}
                            members={members}
                            disabled={!isEditing}
                            placeholder="Select team lead"
                            allowClear={true}
                        />
                    </div>

                    <div className="col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdproject.drawer.description')}</label>
                        <RichTextEditor
                            value={formData.description || ''}
                            onChange={(html) => onFormDataChange((prev) => ({ ...prev, description: html }))}
                            placeholder={t('rdproject.drawer.descriptionPlaceholder')}
                            className={`min-h-[200px] ${!isEditing ? 'pointer-events-none bg-gray-50' : ''}`}
                            readOnly={!isEditing}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default RDProjectOverview;
