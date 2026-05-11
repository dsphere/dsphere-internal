
import React, { useState, useEffect, useCallback } from 'react';
import { Tag, Box, Percent, Plus, Save, ShieldCheck, Award, User, Layers, Trash2, Clock } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { ProductFeature, ProductLine } from '../../types';
import StandardCardList, { STANDARD_CARD_LIST_STYLES, StandardCardListTab } from '../uicontrols/StandardCardList';
import FeatureFormDrawer from '../quote/FeatureFormDrawer';
import QuoteSettingsList from '../quote/QuoteSettingsList';

type PriceTab = 'FEATURES' | 'RULES';
type RulesSubTab = 'AGENT' | 'TIERED' | 'ONETIME';
type PriceManagementMode = 'full' | 'features' | 'rules';

interface TieredRule {
    min: number;
    max: number | null;
    discount: number;
}

interface PriceManagementProps {
    mode?: PriceManagementMode;
}

const PriceManagement: React.FC<PriceManagementProps> = ({ mode = 'full' }) => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const [searchParams, setSearchParams] = useSearchParams();
    const forcedTab: PriceTab | null = mode === 'features' ? 'FEATURES' : mode === 'rules' ? 'RULES' : null;

    const activeTab: PriceTab = forcedTab ?? ((searchParams.get('priceTab') as PriceTab) === 'RULES' ? 'RULES' : 'FEATURES');
    const setActiveTab = (tab: string) => {
        if (forcedTab) return;
        setSearchParams(prev => {
            const p = new URLSearchParams(prev);
            p.set('priceTab', tab);
            p.delete('rulesSubTab');
            return p;
        }, { replace: true });
    };

    const rulesSubTab: RulesSubTab = (['AGENT', 'TIERED', 'ONETIME'].includes(searchParams.get('rulesSubTab') || '') ? searchParams.get('rulesSubTab') : 'AGENT') as RulesSubTab;
    const setRulesSubTab = (tab: RulesSubTab) => {
        setSearchParams(prev => {
            const p = new URLSearchParams(prev);
            p.set('rulesSubTab', tab);
            return p;
        }, { replace: true });
    };

    // --- Product Features state ---
    const [features, setFeatures] = useState<ProductFeature[]>([]);
    const [featuresLoading, setFeaturesLoading] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [isEditing, setIsEditing] = useState(false);
    const [currentFeature, setCurrentFeature] = useState<Partial<ProductFeature>>({});
    const [featureSaving, setFeatureSaving] = useState(false);

    // --- Price Rules state ---
    const [agentRules, setAgentRules] = useState<Record<string, number>>({ Diamond: 60, Gold: 75, Silver: 90, Personal: 100 });
    const [tieredRules, setTieredRules] = useState<TieredRule[]>([
        { min: 1, max: 10, discount: 100 },
        { min: 11, max: 50, discount: 95 },
        { min: 51, max: null, discount: 90 }
    ]);
    const [oneTimeRules, setOneTimeRules] = useState({ firstYearMultiplier: 3, secondYearMaintenance: 20 });
    const [rulesLoading, setRulesLoading] = useState(false);
    const [rulesSaving, setRulesSaving] = useState(false);

    // --- Price Rules for feature drawer (agent %) ---
    const [priceRulesForDrawer, setPriceRulesForDrawer] = useState<Record<string, number>>({ Diamond: 60, Gold: 40, Silver: 20, Personal: 10 });
    const [productLineMap, setProductLineMap] = useState<Record<string, { name: string; logoUrl?: string }>>({});

    const loadFeatures = useCallback(async () => {
        setFeaturesLoading(true);
        try {
            const [featData, plLines, rules] = await Promise.all([
                api.getProductFeatures(),
                api.getProductLinesDirectory(),
                api.getPriceRules().catch(() => null),
            ]);
            setFeatures(featData);
            const plMap: Record<string, { name: string; logoUrl?: string }> = {};
            plLines.forEach((pl: ProductLine) => { plMap[pl.id] = { name: pl.name, logoUrl: pl.logo_url }; });
            setProductLineMap(plMap);
            if (rules?.agentRules) {
                setPriceRulesForDrawer(prev => ({ ...prev, ...rules.agentRules }));
            }
        } catch (error) {
            showApiError(error, t('error.load.generic') || 'Failed to load');
        } finally {
            setFeaturesLoading(false);
        }
    }, []);

    const loadRules = useCallback(async () => {
        setRulesLoading(true);
        try {
            const rules = await api.getPriceRules();
            if (rules.agentRules && Object.keys(rules.agentRules).length > 0) setAgentRules(rules.agentRules);
            if (rules.tieredRules && Array.isArray(rules.tieredRules) && rules.tieredRules.length > 0) setTieredRules(rules.tieredRules);
            if (rules.oneTimeRules) setOneTimeRules(prev => ({ ...prev, ...rules.oneTimeRules }));
        } catch (error) {
            showNotification(t('price.config.error.load'), 'error');
        } finally {
            setRulesLoading(false);
        }
    }, []);

    useEffect(() => {
        if (activeTab === 'FEATURES') loadFeatures();
        else loadRules();
    }, [activeTab]);

    // --- Features handlers ---
    const handleAddNew = () => {
        setCurrentFeature({ id: '', name: '', description: '', category: 'Functionality', deploymentTypes: ['SaaS'], priceDsphere: 0, minUnitLimit: 1 });
        setIsEditing(true);
    };

    const handleEdit = (feature: ProductFeature) => {
        setCurrentFeature({ ...feature, deploymentTypes: feature.deploymentTypes || [] });
        setIsEditing(true);
    };

    const handleCopy = (feature: ProductFeature) => {
        const { id, ...rest } = feature;
        setCurrentFeature({ ...rest, name: `${rest.name} ${t('quote.settings.copySuffix')}`, deploymentTypes: rest.deploymentTypes || [] });
        setIsEditing(true);
    };

    const handleSaveFeature = async (featureToSave: Partial<ProductFeature>) => {
        setFeatureSaving(true);
        try {
            if (featureToSave.id) {
                const updated = await api.updateProductFeature(featureToSave as ProductFeature);
                setFeatures(prev => prev.map(f => f.id === updated.id ? updated : f));
                showNotification(t('quote.settings.moduleUpdated'), 'success');
            } else {
                const created = await api.createProductFeature(featureToSave as Omit<ProductFeature, 'id'>);
                setFeatures(prev => [created, ...prev]);
                showNotification(t('quote.settings.moduleCreated'), 'success');
            }
            setIsEditing(false);
        } catch (error: any) {
            showNotification(error.message || t('settings.error'), 'error');
        } finally {
            setFeatureSaving(false);
        }
    };

    const handleDeleteFeature = async (id: string) => {
        setFeatureSaving(true);
        try {
            await api.deleteProductFeature(id);
            setFeatures(prev => prev.filter(f => f.id !== id));
            setIsEditing(false);
            showNotification(t('quote.settings.moduleDeleted'), 'success');
        } catch (error: any) {
            showNotification(error.message || t('quote.settings.deleteFailed'), 'error');
        } finally {
            setFeatureSaving(false);
        }
    };

    const filteredFeatures = features.filter(f => {
        if (!searchTerm) return true;
        const q = searchTerm.toLowerCase();
        return f.name.toLowerCase().includes(q) || f.description?.toLowerCase().includes(q);
    });

    // --- Price Rules handlers ---
    const handleAgentRuleChange = (level: string, value: string) => {
        const numValue = parseFloat(value);
        if (!isNaN(numValue) && numValue >= 0 && numValue <= 100) setAgentRules(prev => ({ ...prev, [level]: numValue }));
    };

    const handleOneTimeRuleChange = (field: 'firstYearMultiplier' | 'secondYearMaintenance', value: string) => {
        const numValue = parseFloat(value);
        if (!isNaN(numValue) && numValue >= 0) setOneTimeRules(prev => ({ ...prev, [field]: numValue }));
    };

    const handleTierChange = (index: number, field: keyof TieredRule, value: string) => {
        const newRules = [...tieredRules];
        if (value === '' && field === 'max') {
            newRules[index].max = null;
        } else {
            const num = parseFloat(value);
            if (!isNaN(num) && num >= 0) newRules[index] = { ...newRules[index], [field]: num };
        }
        setTieredRules(newRules);
    };

    const addTier = () => {
        const lastMax = tieredRules.length > 0 ? tieredRules[tieredRules.length - 1].max : 0;
        const newMin = lastMax ? lastMax + 1 : (tieredRules.length * 10 + 1);
        setTieredRules([...tieredRules, { min: newMin, max: null, discount: 100 }]);
    };

    const removeTier = (index: number) => setTieredRules(tieredRules.filter((_, i) => i !== index));

    const handleSaveRules = async () => {
        setRulesSaving(true);
        try {
            await api.savePriceRules({ agentRules, tieredRules, oneTimeRules });
            showNotification(t('price.config.success.save'), 'success');
        } catch (error) {
            showNotification(t('settings.error'), 'error');
        } finally {
            setRulesSaving(false);
        }
    };

    const getIcon = (level: string) => {
        switch (level) {
            case 'Diamond': return <Award className="text-cyan-500" size={20} />;
            case 'Gold': return <Award className="text-amber-500" size={20} />;
            case 'Silver': return <ShieldCheck className="text-slate-400" size={20} />;
            default: return <User className="text-blue-500" size={20} />;
        }
    };

    const getColor = (level: string) => {
        switch (level) {
            case 'Diamond': return 'bg-cyan-50 border-cyan-100 text-cyan-900';
            case 'Gold': return 'bg-amber-50 border-amber-100 text-amber-900';
            case 'Silver': return 'bg-slate-50 border-slate-100 text-slate-900';
            default: return 'bg-blue-50 border-blue-100 text-blue-900';
        }
    };

    const getAgentLabel = (level: string) => {
        const keyMap: Record<string, string> = { Diamond: 'price.config.agent.diamond', Gold: 'price.config.agent.gold', Silver: 'price.config.agent.silver', Personal: 'price.config.agent.personal' };
        return t(keyMap[level] || 'price.config.agent.personal');
    };

    const isFeaturesMode = activeTab === 'FEATURES';
    const showTabs = mode === 'full';

    // --- Tab config ---
    const tabs: StandardCardListTab[] = [
        { id: 'FEATURES', label: t('settings.modules.title') || 'Product Features', icon: <Box size={16} /> },
        { id: 'RULES', label: t('price.config.title') || 'Price Rules', icon: <Percent size={16} /> },
    ];

    const headerActions = isFeaturesMode ? (
        <button onClick={handleAddNew} className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}>
            <Plus size={18} /> {t('settings.modules.add')}
        </button>
    ) : undefined;

    return (
        <>
            <StandardCardList
                title={mode === 'features' ? (t('sidebar.salesModule') || 'Sales Module') : (t('sidebar.price') || 'Price')}
                titleIcon={mode === 'features' ? <Box size={22} className="text-indigo-600" /> : <Tag size={22} className="text-indigo-600" />}
                searchPlaceholder={isFeaturesMode ? t('quote.settings.searchPlaceholder') : undefined}
                searchValue={isFeaturesMode ? searchTerm : undefined}
                onSearchChange={isFeaturesMode ? setSearchTerm : undefined}
                onSearchClear={isFeaturesMode ? () => setSearchTerm('') : undefined}
                headerActions={isFeaturesMode ? headerActions : undefined}
                tabs={showTabs ? tabs : undefined}
                activeTab={showTabs ? activeTab : undefined}
                onTabChange={showTabs ? setActiveTab : undefined}
            >
                {isFeaturesMode ? (
                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                        <QuoteSettingsList
                            features={filteredFeatures}
                            loading={featuresLoading}
                            onRowClick={handleEdit}
                            onCopy={handleCopy}
                            productLineMap={productLineMap}
                            emptyMessage={t('settings.modules.empty')}
                        />
                    </div>
                ) : (
                    <div className="flex flex-col flex-1">
                        {/* Rules sub-tab bar */}
                        <div className="flex border-b border-gray-200 px-5">
                            <button
                                onClick={() => setRulesSubTab('AGENT')}
                                className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${rulesSubTab === 'AGENT' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                            >
                                <User size={16} /> {t('price.config.tab.agent')}
                            </button>
                            <button
                                onClick={() => setRulesSubTab('TIERED')}
                                className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${rulesSubTab === 'TIERED' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                            >
                                <Layers size={16} /> {t('price.config.tab.tiered')}
                            </button>
                            <button
                                onClick={() => setRulesSubTab('ONETIME')}
                                className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${rulesSubTab === 'ONETIME' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                            >
                                <Clock size={16} /> {t('price.config.tab.onetime')}
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto">
                            {/* AGENT RULES */}
                            {rulesSubTab === 'AGENT' && (
                                <div className="animate-fade-in">
                                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                                        <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                                            <thead>
                                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('price.config.agent.col.level')}</th>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap text-right w-[160px]`}>{t('price.config.agent.col.rate')}</th>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap w-[160px]`}></th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {['Diamond', 'Gold', 'Silver', 'Personal'].map((level) => (
                                                    <tr key={level} className="hover:bg-gray-50">
                                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                            <div className="flex items-center gap-3">
                                                                <div className="p-1.5 bg-white rounded-full shadow-sm border border-gray-100">{getIcon(level)}</div>
                                                                <div>
                                                                    <span className="font-semibold text-sm text-gray-800">{getAgentLabel(level)}</span>
                                                                    <p className="text-xs text-gray-400">{t('price.config.agent.rate')}</p>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right`}>
                                                            <div className="relative w-24 inline-block">
                                                                <input type="number" min="0" max="100" value={agentRules[level]} onChange={(e) => handleAgentRuleChange(level, e.target.value)} className="w-full pl-3 pr-8 py-1.5 border border-gray-300 rounded-lg text-right font-mono font-medium focus:ring-2 focus:ring-blue-500 outline-none" />
                                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold">%</span>
                                                            </div>
                                                        </td>
                                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-400`}>
                                                            {t('price.config.agent.ofBasePrice')}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* TIERED RULES */}
                            {rulesSubTab === 'TIERED' && (
                                <div className="animate-fade-in">
                                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                                        <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                                            <thead>
                                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('price.config.tiered.minQty')}</th>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('price.config.tiered.maxQty')}</th>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('price.config.tiered.priceRate')}</th>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-12`}></th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {tieredRules.map((rule, idx) => (
                                                    <tr key={idx} className="hover:bg-gray-50 group">
                                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                            <input type="number" value={rule.min} onChange={(e) => handleTierChange(idx, 'min', e.target.value)} className="w-24 px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                                        </td>
                                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                            <div className="flex items-center gap-2">
                                                                <span className="text-gray-400 text-xs">{t('price.config.tiered.to')}</span>
                                                                <input type="number" value={rule.max ?? ''} onChange={(e) => handleTierChange(idx, 'max', e.target.value)} placeholder="∞" className="w-24 px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                                                            </div>
                                                        </td>
                                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                            <div className="relative w-24">
                                                                <input type="number" value={rule.discount} onChange={(e) => handleTierChange(idx, 'discount', e.target.value)} className="w-full pl-3 pr-7 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-right font-medium text-green-600" />
                                                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs">%</span>
                                                            </div>
                                                        </td>
                                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-center`}>
                                                            <button onClick={() => removeTier(idx)} className="text-gray-300 hover:text-red-500 transition-colors p-1 rounded hover:bg-red-50 opacity-0 group-hover:opacity-100"><Trash2 size={15} /></button>
                                                        </td>
                                                    </tr>
                                                ))}
                                                {tieredRules.length === 0 && (
                                                    <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-400">{t('price.config.tiered.noRules')}</td></tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                    <button onClick={addTier} className="flex items-center gap-2 px-4 py-2 text-sm text-blue-600 bg-blue-50 border-2 border-dashed border-blue-200 rounded-lg hover:bg-blue-100 transition-colors w-full justify-center">
                                        <Plus size={16} /> {t('price.config.tiered.addTier')}
                                    </button>
                                </div>
                            )}

                            {/* ONE TIME RULES */}
                            {rulesSubTab === 'ONETIME' && (
                                <div className="animate-fade-in">
                                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                                        <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                                            <thead>
                                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('price.config.onetime.col.rule')}</th>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('price.config.onetime.col.description')}</th>
                                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap text-right w-[180px]`}>{t('price.config.onetime.col.value')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                <tr className="hover:bg-gray-50">
                                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                        <span className="font-semibold text-sm text-gray-800">{t('price.config.onetime.firstYear.title')}</span>
                                                    </td>
                                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-xs text-gray-500`}>
                                                        {t('price.config.onetime.firstYear.description')}
                                                    </td>
                                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right`}>
                                                        <div className="flex items-center gap-2 justify-end">
                                                            <span className="text-sm font-medium text-gray-500">x</span>
                                                            <input type="number" min="1" step="1" value={oneTimeRules.firstYearMultiplier} onChange={(e) => handleOneTimeRuleChange('firstYearMultiplier', e.target.value)} className="w-20 px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold" />
                                                        </div>
                                                    </td>
                                                </tr>
                                                <tr className="hover:bg-gray-50">
                                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                                        <span className="font-semibold text-sm text-gray-800">{t('price.config.onetime.secondYear.title')}</span>
                                                    </td>
                                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-xs text-gray-500`}>
                                                        {t('price.config.onetime.secondYear.description')}
                                                    </td>
                                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right`}>
                                                        <div className="relative w-24 inline-block">
                                                            <input type="number" min="0" max="100" step="1" value={oneTimeRules.secondYearMaintenance} onChange={(e) => handleOneTimeRuleChange('secondYearMaintenance', e.target.value)} className="w-full pl-3 pr-8 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-right font-bold" />
                                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 font-medium">%</span>
                                                        </div>
                                                    </td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Save footer for rules */}
                        <div className="p-5 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                            <button
                                onClick={handleSaveRules}
                                disabled={rulesSaving || rulesLoading}
                                className="flex items-center gap-2 px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors font-medium shadow-sm disabled:opacity-70"
                            >
                                {rulesSaving ? t('price.config.saving') : <><Save size={18} /> {t('price.config.save')}</>}
                            </button>
                        </div>
                    </div>
                )}
            </StandardCardList>

            <FeatureFormDrawer
                isOpen={isEditing}
                onClose={() => setIsEditing(false)}
                initialFeature={currentFeature}
                priceRules={priceRulesForDrawer}
                onSave={handleSaveFeature}
                onDelete={handleDeleteFeature}
                isSaving={featureSaving}
            />
        </>
    );
};

export default PriceManagement;
