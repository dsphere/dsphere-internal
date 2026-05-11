
import React, { useState, useEffect } from 'react';
import { X, Plus, Box, Search } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { ProductFeature, ProductLine } from '../../types';
import FeatureFormDrawer from './FeatureFormDrawer';
import QuoteSettingsList from './QuoteSettingsList';

interface QuoteSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const QuoteSettingsModal: React.FC<QuoteSettingsModalProps> = ({ isOpen, onClose }) => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const [features, setFeatures] = useState<ProductFeature[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');

    const [priceRules, setPriceRules] = useState<Record<string, number>>({
        Diamond: 60, Gold: 40, Silver: 20, Personal: 10
    });

    const [isEditing, setIsEditing] = useState(false);
    const [currentFeature, setCurrentFeature] = useState<Partial<ProductFeature>>({});
    const [productLineMap, setProductLineMap] = useState<Record<string, { name: string; logoUrl?: string }>>({});

    useEffect(() => {
        if (isOpen) {
            loadData();
            setIsEditing(false);
            setCurrentFeature({});
            setSearchTerm('');
        }
    }, [isOpen]);

    const loadData = async () => {
        setLoading(true);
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
                setPriceRules(prev => ({ ...prev, ...rules.agentRules }));
            }
        } catch (error) {
            console.error('Failed to load data', error);
            showApiError(error, t('error.load.generic') || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    const handleAddNew = () => {
        setCurrentFeature({
            id: '',
            name: '',
            description: '',
            category: 'Functionality',
            deploymentTypes: ['SaaS'],
            priceDsphere: 0,
            minUnitLimit: 1
        });
        setIsEditing(true);
    };

    const handleRowClick = (feature: ProductFeature) => {
        setCurrentFeature({
            ...feature,
            deploymentTypes: feature.deploymentTypes || []
        });
        setIsEditing(true);
    };

    const handleCopy = (feature: ProductFeature) => {
        const { id, ...rest } = feature;
        setCurrentFeature({
            ...rest,
            name: `${rest.name} ${t('quote.settings.copySuffix')}`,
            deploymentTypes: rest.deploymentTypes || []
        });
        setIsEditing(true);
    };

    const handleSaveFeature = async (featureToSave: Partial<ProductFeature>) => {
        setSaving(true);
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
            console.error("Failed to save", error);
            showNotification(error.message || t('settings.error'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteFeature = async (id: string) => {
        setSaving(true);
        try {
            await api.deleteProductFeature(id);
            setFeatures(prev => prev.filter(f => f.id !== id));
            setIsEditing(false);
            showNotification(t('quote.settings.moduleDeleted'), 'success');
        } catch (error: any) {
            console.error(error);
            showNotification(error.message || t('quote.settings.deleteFailed'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const filteredFeatures = features.filter(f => {
        if (!searchTerm) return true;
        const q = searchTerm.toLowerCase();
        return f.name.toLowerCase().includes(q) || f.description?.toLowerCase().includes(q);
    });

    if (!isOpen) return null;

    return (
        <>
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={onClose} />
            <div className="fixed inset-y-0 right-0 w-full md:w-[900px] bg-white shadow-2xl z-50 transform transition-transform animate-slide-in flex flex-col">
                {/* Header */}
                <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-blue-700 flex justify-between items-center">
                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                        <Box className="text-white" size={24} />
                        {t('settings.modules.title')}
                    </h3>
                    <button onClick={onClose} className="p-2 rounded-full hover:bg-white/20 text-white transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto bg-gray-50/50 p-6">
                    {/* Toolbar */}
                    <div className="flex flex-col gap-4 mb-6">
                        <div className="flex justify-between items-center gap-4">
                            <div className="relative flex-1 max-w-md">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                <input
                                    type="text"
                                    placeholder={t('quote.settings.searchPlaceholder')}
                                    className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                            <button
                                onClick={handleAddNew}
                                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm whitespace-nowrap"
                            >
                                <Plus size={18} /> {t('settings.modules.add')}
                            </button>
                        </div>
                    </div>

                    {/* List Table */}
                    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
                        <QuoteSettingsList
                            features={filteredFeatures}
                            loading={loading}
                            onRowClick={handleRowClick}
                            onCopy={handleCopy}
                            productLineMap={productLineMap}
                            emptyMessage={t('settings.modules.empty')}
                        />
                    </div>
                </div>
            </div>

            <FeatureFormDrawer
                isOpen={isEditing}
                onClose={() => setIsEditing(false)}
                initialFeature={currentFeature}
                priceRules={priceRules}
                onSave={handleSaveFeature}
                onDelete={handleDeleteFeature}
                isSaving={saving}
            />
        </>
    );
};

export default QuoteSettingsModal;
