import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus, SlidersHorizontal, Tags, Trash2, Wand2, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { ExpenseCategory, ExpenseLimit } from '../../types';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';

const ExpenseSettingsPage: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const navigate = useNavigate();

    const [activeSettingsTab, setActiveSettingsTab] = useState<'CATEGORIES' | 'LIMITS'>('CATEGORIES');
    const [categories, setCategories] = useState<ExpenseCategory[]>([]);
    const [limits, setLimits] = useState<ExpenseLimit[]>([]);
    const [loading, setLoading] = useState(true);

    const [selectedCategoryOption, setSelectedCategoryOption] = useState('');
    const [customCategoryName, setCustomCategoryName] = useState('');
    const [newSubcategoryName, setNewSubcategoryName] = useState('');
    const [isCategoryCreateDrawerOpen, setIsCategoryCreateDrawerOpen] = useState(false);
    const [isCreatingCategory, setIsCreatingCategory] = useState(false);

    const [isCategoryDeleteDialogOpen, setIsCategoryDeleteDialogOpen] = useState(false);
    const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
    const [selectedCategory, setSelectedCategory] = useState<ExpenseCategory | null>(null);
    const [isCategoryDetailDrawerOpen, setIsCategoryDetailDrawerOpen] = useState(false);
    const [categoryDrawerForm, setCategoryDrawerForm] = useState({ name: '', subcategory: '' });
    const [generatingCategoryIconName, setGeneratingCategoryIconName] = useState<string | null>(null);
    const [generatingSubcategoryIconId, setGeneratingSubcategoryIconId] = useState<string | null>(null);

    const roles = ['Sales', 'Accountant', 'Admin', LOGGED_IN_USER_ROLE_NAME];

    const loadSettings = async () => {
        try {
            setLoading(true);
            const [fetchedCategories, fetchedLimits] = await Promise.all([
                api.getExpenseCategories(),
                api.getExpenseLimits()
            ]);
            setCategories(fetchedCategories);
            setLimits(fetchedLimits);
        } catch (err) {
            console.error('Failed to load expense settings', err);
            showApiError(err, t('expense.notification.loadSettingsFailed') || 'Failed to load expense settings');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadSettings();
    }, []);

    const categoryOptions = useMemo(
        () =>
            Array.from(new Set(categories.map((cat) => (cat.name || '').trim()).values()))
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b)),
        [categories]
    );

    const groupedCategories = useMemo(() => {
        const map = new Map<string, { name: string; iconSvg?: string | null; rows: ExpenseCategory[] }>();
        categories.forEach((cat) => {
            const key = (cat.name || '').trim() || '-';
            if (!map.has(key)) {
                map.set(key, {
                    name: key,
                    iconSvg: cat.icon_svg || null,
                    rows: []
                });
            }
            const group = map.get(key)!;
            if (!group.iconSvg && cat.icon_svg) {
                group.iconSvg = cat.icon_svg;
            }
            group.rows.push(cat);
        });
        return Array.from(map.values());
    }, [categories]);

    const resetCreateDrawerForm = () => {
        setSelectedCategoryOption('');
        setCustomCategoryName('');
        setNewSubcategoryName('');
    };

    const handleAddCategoryClick = async () => {
        const categoryName = (selectedCategoryOption === '__new__'
            ? customCategoryName
            : selectedCategoryOption).trim();
        if (!categoryName) {
            showNotification(t('expense.settings.categories.selectCategoryRequired') || 'Please select or enter a category', 'warning');
            return;
        }
        if (isCreatingCategory) return;
        try {
            setIsCreatingCategory(true);
            const normalizedSubcategory = newSubcategoryName.trim();
            const exactExisting = categories.find(
                (c) => (c.name || '').trim() === categoryName && (c.subcategory || '').trim() === normalizedSubcategory
            );
            if (exactExisting) {
                showNotification(t('expense.notification.categoryPairExists') || 'Category and subcategory already exist', 'warning');
                return;
            }

            const savedCategory = await api.createExpenseCategory({ name: categoryName, subcategory: normalizedSubcategory || undefined });
            setCategories(prev => [...prev, savedCategory]);

            showNotification(t('expense.notification.categoryAdded'), 'success');
            resetCreateDrawerForm();
            setIsCategoryCreateDrawerOpen(false);
        } catch (e) {
            showNotification(t('expense.notification.categoryAddFailed') || 'Failed to add category', 'error');
        } finally {
            setIsCreatingCategory(false);
        }
    };

    const handleGenerateCategoryIcons = async (id: string, scope: 'category' | 'subcategory' = 'subcategory') => {
        try {
            const target = categories.find((c) => String(c.id) === String(id));
            if (!target) return;

            if (scope === 'category') {
                setGeneratingCategoryIconName(target.name || '');
            } else {
                setGeneratingSubcategoryIconId(String(id));
            }

            const updated = await api.generateExpenseCategoryIcons(id, scope);
            await loadSettings();
            if (selectedCategory && String(selectedCategory.id) === String(id)) {
                setSelectedCategory(updated);
                setCategoryDrawerForm({
                    name: updated.name || '',
                    subcategory: updated.subcategory || ''
                });
            }

            showNotification(t('expense.settings.categories.generateSuccess') || 'Icons generated', 'success');
        } catch (e) {
            showNotification(t('expense.notification.categoryIconFailed') || 'Failed to generate icons', 'error');
        } finally {
            setGeneratingCategoryIconName(null);
            setGeneratingSubcategoryIconId(null);
        }
    };

    const handleUpdateCategory = async (id: string, payload: { name?: string; subcategory?: string }) => {
        try {
            const updated = await api.updateExpenseCategory(id, payload);
            setCategories(prev => prev.map(cat => (String(cat.id) === String(id) ? updated : cat)));
            if (selectedCategory && String(selectedCategory.id) === String(id)) {
                setSelectedCategory(updated);
                setCategoryDrawerForm({
                    name: updated.name || '',
                    subcategory: updated.subcategory || ''
                });
            }
            showNotification(t('expense.notification.categoryUpdated') || 'Category updated', 'success');
        } catch (e) {
            showNotification(t('expense.notification.categoryUpdateFailed') || 'Failed to update category', 'error');
        }
    };

    const handleDeleteCategory = (id: string) => {
        setDeletingCategoryId(id);
        setIsCategoryDeleteDialogOpen(true);
    };

    const confirmDeleteCategory = async () => {
        if (!deletingCategoryId) return;
        try {
            await api.deleteExpenseCategory(deletingCategoryId);
            setCategories(prev => prev.filter(c => c.id !== deletingCategoryId));
            if (selectedCategory && String(selectedCategory.id) === String(deletingCategoryId)) {
                setSelectedCategory(null);
                setIsCategoryDetailDrawerOpen(false);
            }
            showNotification(t('expense.notification.categoryDeleted'), 'success');
        } catch (e) {
            showNotification(t('expense.notification.categoryDeleteFailed') || 'Failed to delete category', 'error');
        } finally {
            setIsCategoryDeleteDialogOpen(false);
            setDeletingCategoryId(null);
        }
    };

    const handleUpdateLimit = async (role: string, categoryId: string, amount: number) => {
        try {
            await api.saveExpenseLimit({ role, categoryId, amount, currency: 'CNY' });
            setLimits(prevLimits => {
                const updated = [...prevLimits];
                const existingIndex = updated.findIndex(l => l.role === role && l.categoryId.toString() === categoryId.toString());
                if (existingIndex >= 0) {
                    updated[existingIndex].amount = amount;
                } else {
                    updated.push({
                        id: Date.now().toString(),
                        role,
                        categoryId,
                        amount,
                        currency: 'CNY'
                    });
                }
                return updated;
            });
            showNotification(t('expense.notification.limitUpdated'), 'success');
        } catch (e) {
            showNotification(t('expense.notification.limitUpdateFailed') || 'Failed to update limit', 'error');
        }
    };

    return (
        <div className="bg-white shadow-md overflow-hidden min-h-[600px] flex flex-col relative animate-fade-in">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4 bg-white">
                <div className="flex items-center gap-4">
                    <button
                        type="button"
                        onClick={() => navigate('/expense/claims')}
                        className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <div>
                        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                            {t('expense.settings.title')}
                        </h2>
                        <p className="text-sm text-gray-500 mt-1">{t('expense.settings.subtitle')}</p>
                    </div>
                </div>
                {activeSettingsTab === 'CATEGORIES' && (
                    <button
                        onClick={() => setIsCategoryCreateDrawerOpen(true)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
                    >
                        <Plus size={14} />
                        {t('expense.settings.categories.addNew')}
                    </button>
                )}
            </div>

            <div className="px-5 border-b border-gray-100 bg-white">
                <div className="flex gap-6 text-sm font-medium overflow-x-auto">
                    <button
                        type="button"
                        onClick={() => setActiveSettingsTab('CATEGORIES')}
                        className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeSettingsTab === 'CATEGORIES' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
                    >
                        <Tags size={16} />
                        {t('expense.settings.tab.categories')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSettingsTab('LIMITS')}
                        className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${activeSettingsTab === 'LIMITS' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
                    >
                        <SlidersHorizontal size={16} />
                        {t('expense.settings.tab.limits')}
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-gray-50/50">
                {loading ? (
                    <div className="text-sm text-gray-500 p-5">{t('expense.common.loading')}</div>
                ) : (
                    <>
                        {activeSettingsTab === 'CATEGORIES' && (
                            <div className="overflow-x-auto flex-1">
                                <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                                <th className="px-6 py-4 font-medium">{t('expense.settings.limits.category')}</th>
                                                <th className="px-6 py-4 font-medium">{t('expense.settings.categories.subcategoryColumn')}</th>
                                                <th className="px-6 py-4 font-medium">{t('expense.settings.categories.subcategoryIconColumn')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {groupedCategories.map((group) =>
                                                group.rows.map((cat, rowIndex) => (
                                                    <tr
                                                        key={cat.id}
                                                        className="hover:bg-gray-50 group relative cursor-pointer"
                                                        onClick={() => {
                                                            setSelectedCategory(cat);
                                                            setCategoryDrawerForm({
                                                                name: cat.name || '',
                                                                subcategory: cat.subcategory || ''
                                                            });
                                                            setIsCategoryDetailDrawerOpen(true);
                                                        }}
                                                    >
                                                        {rowIndex === 0 && (
                                                            <td rowSpan={group.rows.length} className="px-6 py-4 align-top bg-gray-50/30 border-r border-gray-100">
                                                                <div className="relative flex items-center gap-2 pr-28">
                                                                    {group.iconSvg ? (
                                                                        <span
                                                                            className="inline-flex w-9 h-9 items-center justify-center rounded-md border border-gray-200 bg-white"
                                                                            dangerouslySetInnerHTML={{ __html: group.iconSvg }}
                                                                        />
                                                                    ) : (
                                                                        <span className="inline-flex w-9 h-9 items-center justify-center rounded-md border border-gray-200 bg-white text-xs text-gray-400">-</span>
                                                                    )}
                                                                    <div className="flex flex-col">
                                                                        <span className="text-sm text-gray-800 font-medium">{group.name}</span>
                                                                        <span className="text-xs text-gray-400">{group.rows.length} {t('expense.settings.categories.subcategoryCountLabel')}</span>
                                                                    </div>
                                                                    <div className="absolute right-0 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto">
                                                                        <button
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                handleGenerateCategoryIcons(cat.id, 'category');
                                                                            }}
                                                                            disabled={generatingCategoryIconName === group.name}
                                                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-medium hover:bg-emerald-100 transition-colors disabled:opacity-60"
                                                                            title={t('expense.settings.categories.generateIcon')}
                                                                        >
                                                                            {generatingCategoryIconName === group.name ? (
                                                                                <Loader2 size={12} className="animate-spin" />
                                                                            ) : (
                                                                                <Wand2 size={12} />
                                                                            )}
                                                                            {t('expense.settings.categories.generateIcon')}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                        )}
                                                        <td className="px-6 py-4">
                                                            <span className="text-sm text-gray-700">{cat.subcategory || '-'}</span>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            {cat.subcategory_icon_svg ? (
                                                                <span
                                                                    className="inline-flex w-9 h-9 items-center justify-center rounded-md border border-gray-200 bg-white"
                                                                    dangerouslySetInnerHTML={{ __html: cat.subcategory_icon_svg }}
                                                                />
                                                            ) : (
                                                                <span className="text-xs text-gray-400">{t('expense.settings.categories.noSubcategoryIcon')}</span>
                                                            )}
                                                        </td>
                                                        <td className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto">
                                                            <div className="flex items-center gap-2">
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleGenerateCategoryIcons(cat.id, 'subcategory');
                                                                    }}
                                                                    disabled={generatingSubcategoryIconId === String(cat.id)}
                                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-medium hover:bg-emerald-100 transition-colors disabled:opacity-60"
                                                                    title={t('expense.settings.categories.generateIcon')}
                                                                >
                                                                    {generatingSubcategoryIconId === String(cat.id) ? (
                                                                        <Loader2 size={12} className="animate-spin" />
                                                                    ) : (
                                                                        <Wand2 size={12} />
                                                                    )}
                                                                    {t('expense.settings.categories.generateIcon')}
                                                                </button>
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleDeleteCategory(cat.id);
                                                                    }}
                                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100 transition-colors"
                                                                    title={t('expense.settings.categories.deleteAction')}
                                                                >
                                                                    <Trash2 size={12} />
                                                                    {t('expense.settings.categories.deleteAction')}
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                            {groupedCategories.length === 0 && (
                                                <tr>
                                                    <td colSpan={3} className="p-6 text-center text-gray-400 text-sm">
                                                        {t('expense.settings.categories.noCategories')}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                </table>
                            </div>
                        )}

                        {activeSettingsTab === 'LIMITS' && (
                            <div className="overflow-x-auto flex-1">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                            <th className="px-6 py-4 font-medium">{t('expense.settings.limits.category')}</th>
                                            <th className="px-6 py-4 font-medium">{t('expense.settings.categories.subcategoryColumn')}</th>
                                            {roles.map(role => (
                                                <th key={role} className="px-6 py-4 font-medium">{role} {t('expense.settings.limits.limitSymbol')}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {groupedCategories.map((group) =>
                                            group.rows.map((cat, rowIndex) => (
                                                <tr key={`${group.name}-${cat.id}`} className="hover:bg-gray-50">
                                                    {rowIndex === 0 && (
                                                        <td rowSpan={group.rows.length} className="px-6 py-4 font-medium text-gray-700 bg-gray-50/30 align-top border-r border-gray-100">
                                                            {group.name}
                                                        </td>
                                                    )}
                                                    <td className="px-6 py-4 text-sm text-gray-700">
                                                        {cat.subcategory || '-'}
                                                    </td>
                                                    {roles.map(role => {
                                                        const limit = limits.find(l => l.role === role && l.categoryId.toString() === cat.id.toString());
                                                        return (
                                                            <td key={`${cat.id}-${role}`} className="px-6 py-4">
                                                                <input
                                                                    type="number"
                                                                    className="w-24 px-2 py-1.5 border border-gray-200 rounded focus:ring-2 focus:ring-blue-500 outline-none text-right transition-shadow"
                                                                    placeholder={t('expense.settings.limits.noLimit')}
                                                                    defaultValue={limit ? limit.amount : ''}
                                                                    onBlur={(e) => {
                                                                        const val = parseFloat(e.target.value);
                                                                        if (!isNaN(val)) {
                                                                            handleUpdateLimit(role, cat.id, val);
                                                                        } else {
                                                                            handleUpdateLimit(role, cat.id, 0);
                                                                        }
                                                                    }}
                                                                />
                                                            </td>
                                                        );
                                                    })}
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                                <p className="text-xs text-gray-500 text-center bg-yellow-50 p-2 border border-yellow-100">
                                    {t('expense.settings.limits.note')}
                                </p>
                            </div>
                        )}

                    </>
                )}
            </div>

            {isCategoryCreateDrawerOpen && (
                <StandardDrawer
                    isOpen={isCategoryCreateDrawerOpen}
                    onClose={() => setIsCategoryCreateDrawerOpen(false)}
                    title={t('expense.settings.categories.createDrawerTitle')}
                    subtitle={t('expense.settings.title')}
                    widthClass="w-full md:w-[600px]"
                    headerIcon={<Plus size={22} />}
                    footerRightActions={[
                        {
                            id: 'cancel',
                            label: t('expense.common.cancel'),
                            onClick: () => {
                                setIsCategoryCreateDrawerOpen(false);
                                resetCreateDrawerForm();
                            },
                            disabled: isCreatingCategory,
                            variant: 'secondary'
                        },
                        {
                            id: 'create',
                            label: isCreatingCategory
                                ? (t('expense.settings.categories.creating') || 'Creating...')
                                : t('expense.common.add'),
                            icon: isCreatingCategory ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />,
                            onClick: handleAddCategoryClick,
                            disabled: isCreatingCategory || !(selectedCategoryOption === '__new__' ? customCategoryName.trim() : selectedCategoryOption.trim()),
                            variant: 'primary'
                        }
                    ]}
                >
                    <div className="space-y-4">
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('expense.settings.categories.dropdownLabel')}
                                </label>
                                <StandardCombox
                                    options={[
                                        { value: '', label: t('expense.settings.categories.dropdownPlaceholder') },
                                        { value: '__new__', label: t('expense.settings.categories.newCategoryOption') },
                                        ...categoryOptions.map((option) => ({ value: option, label: option }))
                                    ]}
                                    value={selectedCategoryOption}
                                    onChange={(next) => {
                                        if (typeof next !== 'string') return;
                                        setSelectedCategoryOption(next);
                                        if (next !== '__new__') setCustomCategoryName('');
                                    }}
                                />
                            </div>
                            {selectedCategoryOption === '__new__' && (
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        {t('expense.settings.categories.placeholder')}
                                    </label>
                                    <input
                                        type="text"
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                                        value={customCategoryName}
                                        onChange={(e) => {
                                            setCustomCategoryName(e.target.value);
                                        }}
                                        placeholder={t('expense.settings.categories.placeholder')}
                                    />
                                </div>
                            )}
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('expense.settings.categories.subcategoryPlaceholder')}
                                </label>
                                <input
                                    type="text"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                                    value={newSubcategoryName}
                                    onChange={(e) => setNewSubcategoryName(e.target.value)}
                                    placeholder={t('expense.settings.categories.subcategoryPlaceholder')}
                                />
                            </div>
                        </div>
                    </div>
                </StandardDrawer>
            )}
            {isCategoryDetailDrawerOpen && selectedCategory && (
                <StandardDrawer
                    isOpen={isCategoryDetailDrawerOpen}
                    onClose={() => setIsCategoryDetailDrawerOpen(false)}
                    title={t('expense.settings.categories.detailDrawerTitle')}
                    subtitle={selectedCategory.name || ''}
                    widthClass="w-full md:w-[600px]"
                    headerIcon={<Tags size={22} />}
                    footerDeleteAction={{
                        label: t('expense.settings.categories.deleteAction'),
                        icon: <Trash2 size={16} />,
                        onClick: () => handleDeleteCategory(selectedCategory.id)
                    }}
                    footerRightActions={[
                        {
                            id: 'generate-icon',
                            label: t('expense.settings.categories.generateIcon'),
                            icon: generatingSubcategoryIconId === String(selectedCategory.id)
                                ? <Loader2 size={14} className="animate-spin" />
                                : <Wand2 size={14} />,
                            onClick: () => handleGenerateCategoryIcons(selectedCategory.id, 'subcategory'),
                            disabled: generatingSubcategoryIconId === String(selectedCategory.id),
                            variant: 'secondary'
                        },
                        {
                            id: 'cancel',
                            label: t('expense.common.cancel'),
                            onClick: () => setIsCategoryDetailDrawerOpen(false),
                            variant: 'secondary'
                        },
                        {
                            id: 'save',
                            label: t('expense.common.save'),
                            onClick: () => handleUpdateCategory(selectedCategory.id, {
                                name: categoryDrawerForm.name.trim(),
                                subcategory: categoryDrawerForm.subcategory.trim() || undefined
                            }),
                            disabled: !categoryDrawerForm.name.trim(),
                            variant: 'primary'
                        }
                    ]}
                >
                    <div className="space-y-4">
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('expense.settings.limits.category')}
                                </label>
                                <input
                                    type="text"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                                    value={categoryDrawerForm.name}
                                    onChange={(e) => setCategoryDrawerForm(prev => ({ ...prev, name: e.target.value }))}
                                    placeholder={t('expense.settings.categories.placeholder')}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('expense.settings.categories.subcategoryPlaceholder')}
                                </label>
                                <input
                                    type="text"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                                    value={categoryDrawerForm.subcategory}
                                    onChange={(e) => setCategoryDrawerForm(prev => ({ ...prev, subcategory: e.target.value }))}
                                    placeholder={t('expense.settings.categories.subcategoryPlaceholder')}
                                />
                            </div>
                        </div>
                    </div>
                </StandardDrawer>
            )}

            <ConfirmDialog
                isOpen={isCategoryDeleteDialogOpen}
                onConfirm={confirmDeleteCategory}
                onCancel={() => setIsCategoryDeleteDialogOpen(false)}
                title={t('expense.notification.deleteCategoryConfirm')}
                message={t('expense.notification.deleteCategoryMessage') || 'This action cannot be undone.'}
                confirmText={t('common.delete') || 'Delete'}
                cancelText={t('common.cancel') || 'Cancel'}
                variant="danger"
            />
        </div>
    );
};

export default ExpenseSettingsPage;
