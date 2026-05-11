import React from 'react';
import { ClipboardList, CalendarDays, Users, Info } from 'lucide-react';
import { ProductLine, QAInventory, SalesMember } from '../../../types';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import DatePicker from '../../uicontrols/DatePicker';
import MemberMultiSelect from '../../uicontrols/MemberMultiSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

interface QAInventoryDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    t: (key: string) => string;
    inventoryForm: Partial<QAInventory>;
    setInventoryForm: React.Dispatch<React.SetStateAction<Partial<QAInventory>>>;
    productLines: ProductLine[];
    selectedInventoryProductLineIds: string[];
    members: SalesMember[];
    inventoryIterationOptions: string[];
    inventoryStatusOptions: string[];
    inventoryInvolvedMemberIds: (string | number)[];
    setInventoryInvolvedMemberIds: React.Dispatch<React.SetStateAction<(string | number)[]>>;
    handleSaveInventoryRow: () => void;
}

const QAInventoryDrawer: React.FC<QAInventoryDrawerProps> = ({
    isOpen,
    onClose,
    t,
    inventoryForm,
    setInventoryForm,
    productLines,
    selectedInventoryProductLineIds,
    members,
    inventoryIterationOptions,
    inventoryStatusOptions,
    inventoryInvolvedMemberIds,
    setInventoryInvolvedMemberIds,
    handleSaveInventoryRow
}) => {
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
    const iterationOptions = [
        { value: '', label: tt('qa.inventory.unassigned', 'Unassigned') },
        ...inventoryIterationOptions.map((iteration) => ({ value: iteration, label: iteration })),
    ];
    const statusOptions = inventoryStatusOptions.map((status) => ({ value: status, label: status }));
    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.inventory.drawer.createTitle')}
            widthClass="MiddleDrawerWidth"
            headerIcon={<div className="bg-white/20 p-2 rounded-lg"><ClipboardList size={22} className="text-white" /></div>}
            footer={(
                <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={handleSaveInventoryRow}
                        className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
                    >
                        {t('common.save')}
                    </button>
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
                            value={inventoryForm.title || ''}
                            onChange={(e) => setInventoryForm((prev) => ({ ...prev, title: e.target.value }))}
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
                                    selectedIds={selectedInventoryProductLineIds}
                                    onChange={(ids) => setInventoryForm((prev) => ({ ...prev, productLineId: ids[0] || null }))}
                                    showLabel={false}
                                    selectionMode="single"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.owner')}</label>
                                <MemberSingleSelect
                                    members={members}
                                    selectedId={inventoryForm.assignedTo || null}
                                    onChange={(id) => setInventoryForm((prev) => ({ ...prev, assignedTo: id ? String(id) : null }))}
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
                                    value={inventoryForm.startDate || ''}
                                    onChange={(value) => setInventoryForm((prev) => ({ ...prev, startDate: value || null }))}
                                    placeholder="YYYY-MM-DD"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.endDate')}</label>
                                <DatePicker
                                    value={inventoryForm.endDate || ''}
                                    onChange={(value) => setInventoryForm((prev) => ({ ...prev, endDate: value || null }))}
                                    placeholder="YYYY-MM-DD"
                                    min={inventoryForm.startDate || undefined}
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
                                    options={iterationOptions}
                                    value={inventoryForm.iteration || ''}
                                    onChange={(value) => setInventoryForm((prev) => ({ ...prev, iteration: String(value || '') }))}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.inventory.table.status')}</label>
                                <StandardCombox
                                    options={statusOptions}
                                    value={inventoryForm.status || 'Draft'}
                                    onChange={(value) => setInventoryForm((prev) => ({ ...prev, status: String(value || 'Draft') }))}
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
                            selectedIds={inventoryInvolvedMemberIds}
                            onChange={setInventoryInvolvedMemberIds}
                            label={t('qa.inventory.table.involvedMembers')}
                            placeholder={t('qa.inventory.table.involvedMembers')}
                        />
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default QAInventoryDrawer;
