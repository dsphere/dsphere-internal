import React, { useState, useRef, useEffect } from 'react';
import { Calendar, Hash, X, ChevronDown, Layout, Layers3, User } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { ProductRoadmap, ProductLine, SalesMember } from '../../../../types';
import MemberSingleSelect from '../../../uicontrols/MemberSingleSelect';
import RichTextEditor from '../../../uicontrols/RichTextEditor';
import DatePicker from '../../../uicontrols/DatePicker';
import {
    StandardDrawerFormCard,
    StandardDrawerFormCardTitle,
    STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS,
} from '../../../uicontrols/StandardDrawer';

interface RoadmapOverviewProps {
    formData: Partial<ProductRoadmap>;
    setFormData: React.Dispatch<React.SetStateAction<Partial<ProductRoadmap>>>;
    productLines: ProductLine[];
    members: SalesMember[];
    handleInputChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
    tagInput: string;
    setTagInput: (value: string) => void;
    handleTagKeyDown: (e: React.KeyboardEvent) => void;
    removeTag: (tag: string) => void;
}

const RoadmapOverview: React.FC<RoadmapOverviewProps> = ({
    formData,
    setFormData,
    productLines,
    members,
    handleInputChange,
    tagInput,
    setTagInput,
    handleTagKeyDown,
    removeTag
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const [isProductLineOpen, setIsProductLineOpen] = useState(false);
    const productLineRef = useRef<HTMLDivElement>(null);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (productLineRef.current && !productLineRef.current.contains(event.target as Node)) {
                setIsProductLineOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const selectedProductLine = productLines.find(l => l.id === formData.productLineId);

    return (
        <div className="space-y-6 animate-fade-in">
            <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                <StandardDrawerFormCardTitle icon={<Layout size={16} />}>
                    {t('roadmap.drawer.tab.overview')}
                </StandardDrawerFormCardTitle>
                <div className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.name')}</label>
                        <input
                            type="text"
                            name="name"
                            value={formData.name || ''}
                            onChange={handleInputChange}
                            placeholder={t('roadmap.drawer.namePlaceholder')}
                            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.description')}</label>
                        <RichTextEditor
                            value={formData.description || ''}
                            onChange={(html) => setFormData({ ...formData, description: html })}
                            placeholder={t('roadmap.drawer.descriptionPlaceholder')}
                            className="[&>div:last-child]:min-h-[260px]"
                        />
                    </div>
                </div>
            </StandardDrawerFormCard>

            <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                <StandardDrawerFormCardTitle icon={<Layers3 size={16} />}>
                    {t('roadmap.drawer.productLine')}
                </StandardDrawerFormCardTitle>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div ref={productLineRef}>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.productLine')}</label>
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setIsProductLineOpen(!isProductLineOpen)}
                                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white text-left flex items-center justify-between hover:border-gray-300 transition-colors"
                            >
                                <div className="flex items-center gap-3">
                                    {selectedProductLine?.logo_url ? (
                                        <img
                                            src={selectedProductLine.logo_url}
                                            alt={selectedProductLine.name}
                                            className="w-6 h-6 object-contain rounded"
                                        />
                                    ) : (
                                        <div className="w-6 h-6 bg-gray-100 rounded flex items-center justify-center">
                                            <Hash size={14} className="text-gray-400" />
                                        </div>
                                    )}
                                    <span className={selectedProductLine ? 'text-gray-900' : 'text-gray-400'}>
                                        {selectedProductLine?.name || t('roadmap.drawer.selectProductLine')}
                                    </span>
                                </div>
                                <ChevronDown size={16} className={`text-gray-400 transition-transform ${isProductLineOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {isProductLineOpen && (
                                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-50 max-h-60 overflow-y-auto">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFormData(prev => ({ ...prev, productLineId: '', productLineName: '' }));
                                            setIsProductLineOpen(false);
                                        }}
                                        className="w-full px-4 py-2.5 text-left hover:bg-gray-50 transition-colors flex items-center gap-3 border-b border-gray-100"
                                    >
                                        <div className="w-6 h-6 bg-gray-100 rounded flex items-center justify-center">
                                            <Hash size={14} className="text-gray-400" />
                                        </div>
                                        <span className="text-gray-400">{t('roadmap.drawer.selectProductLine')}</span>
                                    </button>
                                    {productLines.map(line => (
                                        <button
                                            key={line.id}
                                            type="button"
                                            onClick={() => {
                                                setFormData(prev => ({ ...prev, productLineId: line.id, productLineName: line.name }));
                                                setIsProductLineOpen(false);
                                            }}
                                            className={`w-full px-4 py-2.5 text-left hover:bg-blue-50 transition-colors flex items-center gap-3 ${formData.productLineId === line.id ? 'bg-blue-50' : ''}`}
                                        >
                                            {line.logo_url ? (
                                                <img
                                                    src={line.logo_url}
                                                    alt={line.name}
                                                    className="w-6 h-6 object-contain rounded"
                                                />
                                            ) : (
                                                <div className="w-6 h-6 bg-gray-100 rounded flex items-center justify-center">
                                                    <Hash size={14} className="text-gray-400" />
                                                </div>
                                            )}
                                            <span className="text-gray-900">{line.name}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.version')}</label>
                        <div className="relative">
                            <Hash size={16} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                name="version"
                                value={formData.version || ''}
                                onChange={handleInputChange}
                                placeholder={t('roadmap.drawer.versionPlaceholder')}
                                className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.tags')}</label>
                        <div className="flex flex-wrap gap-2 p-2 border border-gray-200 rounded-lg bg-white min-h-[42px]">
                            {formData.tags?.map((tag, idx) => (
                                <span key={idx} className="bg-blue-50 text-blue-700 px-2 py-1 rounded text-sm flex items-center gap-1">
                                    {tag}
                                    <button onClick={() => removeTag(tag)} className="hover:text-blue-900"><X size={12} /></button>
                                </span>
                            ))}
                            <input
                                type="text"
                                value={tagInput}
                                onChange={(e) => setTagInput(e.target.value)}
                                onKeyDown={handleTagKeyDown}
                                placeholder={formData.tags?.length ? '' : t('roadmap.drawer.tagsPlaceholder')}
                                className="flex-1 min-w-[120px] outline-none text-sm"
                            />
                        </div>
                    </div>
                </div>
            </StandardDrawerFormCard>

            <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                <StandardDrawerFormCardTitle icon={<User size={16} />}>
                    {t('roadmap.drawer.priority')}
                </StandardDrawerFormCardTitle>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.owner')}</label>
                        <MemberSingleSelect
                            label=""
                            members={members}
                            selectedId={formData.ownerId}
                            onChange={(id) => {
                                const member = members.find(m => m.id === id);
                                setFormData(prev => ({ ...prev, ownerId: id as string, ownerName: member?.name }));
                            }}
                            placeholder={t('roadmap.drawer.selectOwner')}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.engineerOwner')}</label>
                        <MemberSingleSelect
                            label=""
                            members={members}
                            selectedId={formData.engineerOwnerId}
                            onChange={(id) => {
                                const member = members.find(m => m.id === id);
                                setFormData(prev => ({ ...prev, engineerOwnerId: id as string, engineerOwnerName: member?.name }));
                            }}
                            placeholder={t('roadmap.drawer.selectEngineerOwner')}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.projectOwner')}</label>
                        <MemberSingleSelect
                            label=""
                            members={members}
                            selectedId={formData.projectOwnerId}
                            onChange={(id) => {
                                const member = members.find(m => m.id === id);
                                setFormData(prev => ({ ...prev, projectOwnerId: id as string, projectOwnerName: member?.name }));
                            }}
                            placeholder={t('roadmap.drawer.selectProjectOwner')}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.status')}</label>
                        <div className="relative">
                            <select
                                name="status"
                                value={formData.status || 'Planning'}
                                onChange={handleInputChange}
                                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none appearance-none bg-white"
                            >
                                <option value="Planning">{t('roadmap.status.planning')}</option>
                                <option value="In Progress">{t('roadmap.status.inProgress')}</option>
                                <option value="Completed">{t('roadmap.status.completed')}</option>
                                <option value="On Hold">{t('roadmap.status.onHold')}</option>
                                <option value="Cancelled">{t('roadmap.status.cancelled')}</option>
                            </select>
                            <div className="absolute right-3 top-1/2 transform -translate-y-1/2 pointer-events-none">
                                <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                            </div>
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.drawer.priority')}</label>
                        <select
                            name="priority"
                            value={formData.priority || 'Medium'}
                            onChange={handleInputChange}
                            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
                        >
                            <option value="Low">{t('roadmap.priority.low')}</option>
                            <option value="Medium">{t('roadmap.priority.medium')}</option>
                            <option value="High">{t('roadmap.priority.high')}</option>
                            <option value="Critical">{t('roadmap.priority.critical')}</option>
                        </select>
                    </div>

                    <div>
                        <DatePicker
                            label={t('roadmap.drawer.startDate')}
                            value={formData.startDate ? new Date(formData.startDate).toISOString().split('T')[0] : ''}
                            onChange={(value) => setFormData(prev => ({ ...prev, startDate: value }))}
                            placeholder={t('roadmap.drawer.selectDate')}
                        />
                    </div>

                    <div>
                        <DatePicker
                            label={t('roadmap.drawer.endDate')}
                            value={formData.endDate ? new Date(formData.endDate).toISOString().split('T')[0] : ''}
                            onChange={(value) => setFormData(prev => ({ ...prev, endDate: value }))}
                            min={formData.startDate ? new Date(formData.startDate).toISOString().split('T')[0] : undefined}
                            placeholder={t('roadmap.drawer.selectDate')}
                        />
                    </div>
                </div>
            </StandardDrawerFormCard>
        </div>
    );
};

export default RoadmapOverview;
