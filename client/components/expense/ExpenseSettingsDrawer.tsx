import React, { useState, useEffect } from 'react';
import { Settings as SettingsIcon, Trash2, Save, Wand2, Tags, SlidersHorizontal } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { ExpenseCategory, ExpenseLimit } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';

interface ExpenseSettingsDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    categories: ExpenseCategory[];
    limits: ExpenseLimit[];
    onAddCategory: (payload: { name: string; subcategory?: string }) => Promise<void>;
    onUpdateCategory: (id: string, payload: { name?: string; subcategory?: string }) => Promise<void>;
    onGenerateCategoryIcons: (id: string) => Promise<void>;
    onDeleteCategory: (id: string) => Promise<void>;
    onUpdateLimit: (role: string, categoryId: string, amount: number) => Promise<void>;
}

const ExpenseSettingsDrawer: React.FC<ExpenseSettingsDrawerProps> = ({
    isOpen,
    onClose,
    categories,
    limits,
    onAddCategory,
    onUpdateCategory,
    onGenerateCategoryIcons,
    onDeleteCategory,
    onUpdateLimit
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showSuccess, showError, closeDialog } = useDialog();
    const [activeSettingsTab, setActiveSettingsTab] = useState<'CATEGORIES' | 'LIMITS'>('CATEGORIES');
    const [newCategoryName, setNewCategoryName] = useState('');
    const [newSubcategoryName, setNewSubcategoryName] = useState('');
    const [categoryEditMap, setCategoryEditMap] = useState<Record<string, { name: string; subcategory: string }>>({});
    useEffect(() => {
        const map: Record<string, { name: string; subcategory: string }> = {};
        categories.forEach((cat) => {
            map[String(cat.id)] = {
                name: cat.name || '',
                subcategory: cat.subcategory || ''
            };
        });
        setCategoryEditMap(map);
    }, [categories]);


    const roles = ['Sales', 'Accountant', 'Admin', LOGGED_IN_USER_ROLE_NAME];

    const handleAddCategoryClick = async () => {
        if (!newCategoryName.trim()) return;
        await onAddCategory({ name: newCategoryName.trim(), subcategory: newSubcategoryName.trim() || undefined });
        setNewCategoryName('');
        setNewSubcategoryName('');
    };

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={t('expense.settings.title')}
                subtitle={t('expense.settings.subtitle')}
                headerIcon={<SettingsIcon size={22} />}
                widthClass="w-full md:w-[750px]"
                headerTabItems={[
                    {
                        id: 'CATEGORIES',
                        label: t('expense.settings.tab.categories'),
                        icon: <Tags size={16} />,
                        isActive: activeSettingsTab === 'CATEGORIES',
                        onClick: () => setActiveSettingsTab('CATEGORIES'),
                    },
                    {
                        id: 'LIMITS',
                        label: t('expense.settings.tab.limits'),
                        icon: <SlidersHorizontal size={16} />,
                        isActive: activeSettingsTab === 'LIMITS',
                        onClick: () => setActiveSettingsTab('LIMITS'),
                    },
                ]}
            >
                    {activeSettingsTab === 'CATEGORIES' && (
                        <div className="space-y-6">
                            <div className="bg-blue-50/50 p-4 rounded-lg border border-blue-100">
                                <h4 className="text-sm font-semibold text-blue-900 mb-2">{t('expense.settings.categories.addNew')}</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    <input
                                        type="text"
                                        placeholder={t('expense.settings.categories.placeholder')}
                                        className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                        value={newCategoryName}
                                        onChange={e => setNewCategoryName(e.target.value)}
                                    />
                                    <input
                                        type="text"
                                        placeholder={t('expense.settings.categories.subcategoryPlaceholder') || 'Subcategory (optional)'}
                                        className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                        value={newSubcategoryName}
                                        onChange={e => setNewSubcategoryName(e.target.value)}
                                    />
                                </div>
                                <div className="mt-2 flex justify-end">
                                    <button
                                        onClick={handleAddCategoryClick}
                                        disabled={!newCategoryName.trim()}
                                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 font-medium"
                                    >
                                        {t('expense.common.add')}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <h4 className="text-sm font-semibold text-gray-700 mb-2">{t('expense.settings.categories.existing')}</h4>
                                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100">
                                    {categories.map(cat => (
                                        <div key={cat.id} className="p-3 hover:bg-gray-50 transition-colors">
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                <input
                                                    type="text"
                                                    className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                                    value={categoryEditMap[String(cat.id)]?.name ?? cat.name}
                                                    onChange={(e) => {
                                                        const value = e.target.value;
                                                        setCategoryEditMap((prev) => ({
                                                            ...prev,
                                                            [String(cat.id)]: {
                                                                name: value,
                                                                subcategory: prev[String(cat.id)]?.subcategory ?? (cat.subcategory || '')
                                                            }
                                                        }));
                                                    }}
                                                />
                                                <input
                                                    type="text"
                                                    className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                                                    placeholder={t('expense.settings.categories.subcategoryPlaceholder') || 'Subcategory (optional)'}
                                                    value={categoryEditMap[String(cat.id)]?.subcategory ?? (cat.subcategory || '')}
                                                    onChange={(e) => {
                                                        const value = e.target.value;
                                                        setCategoryEditMap((prev) => ({
                                                            ...prev,
                                                            [String(cat.id)]: {
                                                                name: prev[String(cat.id)]?.name ?? cat.name,
                                                                subcategory: value
                                                            }
                                                        }));
                                                    }}
                                                />
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    {cat.icon_svg ? (
                                                        <span
                                                            className="inline-flex w-8 h-8 items-center justify-center rounded-md border border-gray-200 bg-white"
                                                            dangerouslySetInnerHTML={{ __html: cat.icon_svg }}
                                                        />
                                                    ) : (
                                                        <span className="text-xs text-gray-400">{t('expense.settings.categories.noCategoryIcon') || 'No category icon'}</span>
                                                    )}
                                                    {cat.subcategory_icon_svg ? (
                                                        <span
                                                            className="inline-flex w-8 h-8 items-center justify-center rounded-md border border-gray-200 bg-white"
                                                            dangerouslySetInnerHTML={{ __html: cat.subcategory_icon_svg }}
                                                        />
                                                    ) : (
                                                        <span className="text-xs text-gray-400">{t('expense.settings.categories.noSubcategoryIcon') || 'No subcategory icon'}</span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        onClick={() => onUpdateCategory(cat.id, {
                                                            name: (categoryEditMap[String(cat.id)]?.name ?? cat.name).trim(),
                                                            subcategory: ((categoryEditMap[String(cat.id)]?.subcategory ?? cat.subcategory) || '').trim()
                                                        })}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors"
                                                        title={t('expense.common.save')}
                                                    >
                                                        <Save size={14} />
                                                        {t('expense.common.save')}
                                                    </button>
                                                    <button
                                                        onClick={() => onGenerateCategoryIcons(cat.id)}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition-colors"
                                                        title={t('expense.settings.categories.generateIcons') || 'Generate SVG icons'}
                                                    >
                                                        <Wand2 size={14} />
                                                        {t('expense.settings.categories.generateIcons') || 'Generate SVG'}
                                                    </button>
                                                    <button
                                                        onClick={() => onDeleteCategory(cat.id)}
                                                        className="text-gray-400 hover:text-red-600 p-2 rounded-md hover:bg-red-50 transition-all"
                                                        title={t('expense.settings.categories.deleteAction')}
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                    {categories.length === 0 && (
                                        <div className="p-4 text-center text-gray-400 text-sm">{t('expense.settings.categories.noCategories')}</div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeSettingsTab === 'LIMITS' && (
                        <div className="space-y-4">
                            <div className="overflow-x-auto rounded-lg border border-gray-200">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-gray-50 text-xs font-semibold uppercase text-gray-500">
                                            <th className="px-4 py-3 border-b border-gray-200">{t('expense.settings.limits.category')}</th>
                                            {roles.map(role => (
                                                <th key={role} className="px-4 py-3 border-b border-gray-200">{role} {t('expense.settings.limits.limitSymbol')}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {categories.map(cat => (
                                            <tr key={cat.id} className="hover:bg-gray-50">
                                                <td className="px-4 py-3 font-medium text-gray-700 bg-gray-50/30">{cat.name}</td>
                                                {roles.map(role => {
                                                    const limit = limits.find(l => l.role === role && l.categoryId.toString() === cat.id.toString());
                                                    return (
                                                        <td key={`${cat.id}-${role}`} className="px-4 py-3">
                                                            <input
                                                                type="number"
                                                                className="w-24 px-2 py-1.5 border border-gray-200 rounded focus:ring-2 focus:ring-blue-500 outline-none text-right transition-shadow"
                                                                placeholder={t('expense.settings.limits.noLimit')}
                                                                defaultValue={limit ? limit.amount : ''}
                                                                onBlur={(e) => {
                                                                    const val = parseFloat(e.target.value);
                                                                    if (!isNaN(val)) {
                                                                        onUpdateLimit(role, cat.id, val);
                                                                    } else {
                                                                        onUpdateLimit(role, cat.id, 0);
                                                                    }
                                                                }}
                                                            />
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <p className="text-xs text-gray-500 text-center mt-4 bg-yellow-50 p-2 rounded border border-yellow-100">
                                {t('expense.settings.limits.note')}
                            </p>
                        </div>
                    )}

            </StandardDrawer>
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default ExpenseSettingsDrawer;
