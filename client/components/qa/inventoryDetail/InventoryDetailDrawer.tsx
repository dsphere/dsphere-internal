import React from 'react';
import { Save, Trash2, ClipboardList, CalendarDays, Users, Info } from 'lucide-react';
import { ProductLine, QAInventory, SalesMember } from '../../../types';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import DatePicker from '../../uicontrols/DatePicker';
import MemberMultiSelect from '../../uicontrols/MemberMultiSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

interface InventoryDetailDrawerProps {
    isOpen: boolean;
    t: (key: string) => string;
    form: Partial<QAInventory>;
    setForm: React.Dispatch<React.SetStateAction<Partial<QAInventory>>>;
    productLines: ProductLine[];
    selectedProductLineIds: string[];
    members: SalesMember[];
    iterationOptions: string[];
    inventoryStatusOptions: string[];
    involvedMemberIds: (string | number)[];
    setInvolvedMemberIds: React.Dispatch<React.SetStateAction<(string | number)[]>>;
    saveError: string;
    saving: boolean;
    deleting?: boolean;
    onClose: () => void;
    onSave: () => void;
    onDelete?: () => void;
}

const InventoryDetailDrawer: React.FC<InventoryDetailDrawerProps> = ({
    isOpen,
    t,
    form,
    setForm,
    productLines,
    selectedProductLineIds,
    members,
    iterationOptions,
    inventoryStatusOptions,
    involvedMemberIds,
    setInvolvedMemberIds,
    saveError,
    saving,
    deleting = false,
    onClose,
    onSave,
    onDelete
}) => {
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
    const iterationSelectOptions = [
        { value: '', label: tt('qa.inventory.unassigned', 'Unassigned') },
        ...iterationOptions.map((iteration) => ({ value: iteration, label: iteration })),
    ];
    const statusSelectOptions = inventoryStatusOptions.map((status) => ({ value: status, label: status }));
    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={String(form.title || '').trim() || t('qa.inventory.drawer.editTitle')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<div className="bg-white/20 p-2 rounded-lg"><ClipboardList size={22} className="text-white" /></div>}
            footer={(
                <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50 shrink-0">
                    <div>
                        {onDelete && (
                            <button
                                type="button"
                                onClick={onDelete}
                                disabled={deleting}
                                className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors text-sm font-medium disabled:opacity-60"
                            >
                                <Trash2 size={16} />
                                {deleting ? (t('common.deleting') || 'Deleting...') : (t('common.delete') || 'Delete')}
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={onSave}
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-60"
                        >
                            <Save size={16} />
                            {saving ? (t('common.saving') || 'Saving...') : t('common.save')}
                        </button>
                    </div>
                </div>
            )}
        >
            <div className="flex-1 overflow-y-auto bg-gray-50/50 p-5 space-y-4">
                    {/* Title Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Info size={14} />
                            </span>
                            <span>{tt('qa.inventory.drawer.section.basicInfo', 'Basic Info')}</span>
                        </h3>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.name')}</label>
                        <input
                            type="text"
                            value={form.title || ''}
                            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                    </div>

                    {/* Product Line & Owner Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Users size={14} />
                            </span>
                            <span>{tt('qa.inventory.drawer.section.productOwner', 'Product Line & Owner')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.productLine')}</label>
                                <ProductLineMultiSelect
                                    productLines={productLines}
                                    selectedIds={selectedProductLineIds}
                                    onChange={(ids) => setForm((prev) => ({ ...prev, productLineId: ids[0] || null }))}
                                    showLabel={false}
                                    selectionMode="single"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.owner')}</label>
                                <MemberSingleSelect
                                    members={members}
                                    selectedId={form.assignedTo || null}
                                    onChange={(memberId) => setForm((prev) => ({ ...prev, assignedTo: memberId ? String(memberId) : null }))}
                                    placeholder={t('qa.inventory.table.owner')}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Dates Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <CalendarDays size={14} />
                            </span>
                            <span>{tt('qa.inventory.drawer.section.dates', 'Dates')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.startDate')}</label>
                                <DatePicker
                                    value={form.startDate || ''}
                                    onChange={(value) => setForm((prev) => ({ ...prev, startDate: value || null }))}
                                    placeholder="YYYY-MM-DD"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.endDate')}</label>
                                <DatePicker
                                    value={form.endDate || ''}
                                    onChange={(value) => setForm((prev) => ({ ...prev, endDate: value || null }))}
                                    placeholder="YYYY-MM-DD"
                                    min={form.startDate || undefined}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Iteration & Status Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <ClipboardList size={14} />
                            </span>
                            <span>{tt('qa.inventory.drawer.section.iterationStatus', 'Iteration & Status')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.iteration')}</label>
                                <StandardCombox
                                    options={iterationSelectOptions}
                                    value={form.iteration || ''}
                                    onChange={(value) => setForm((prev) => ({ ...prev, iteration: String(value || '') }))}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.status')}</label>
                                <StandardCombox
                                    options={statusSelectOptions}
                                    value={form.status || 'Draft'}
                                    onChange={(value) => setForm((prev) => ({ ...prev, status: String(value || 'Draft') }))}
                                    className="w-full"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Involved Members Card */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Users size={14} />
                            </span>
                            <span>{tt('qa.inventory.drawer.section.involvedMembers', 'Involved Members')}</span>
                        </h3>
                        <MemberMultiSelect
                            members={members}
                            selectedIds={involvedMemberIds}
                            onChange={setInvolvedMemberIds}
                            label={t('qa.inventory.table.involvedMembers')}
                            placeholder={t('qa.inventory.table.involvedMembers')}
                        />
                    </div>

                    {saveError && (
                        <div className="text-sm text-red-600 bg-white p-3 rounded-lg border border-red-200">{saveError}</div>
                    )}
            </div>
        </StandardDrawer>
    );
};

export default InventoryDetailDrawer;
