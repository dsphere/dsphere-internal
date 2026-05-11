import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Sparkles, Loader2, CheckCircle, Edit, ChevronDown } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { ProductLine, ProductLineFeature, QATestCase, SalesMember } from '../../types';
import RichTextEditor from '../uicontrols/RichTextEditor';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';

interface AiQATestCaseModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCreated: () => Promise<void>;
}

interface ParsedQaCase {
    title: string;
    expections: string;
    priority: NonNullable<QATestCase['priority']>;
    testCaseType: QATestCase['testCaseType'];
    applicablePhase: QATestCase['applicablePhase'];
    preconditions: string;
    testSteps: Array<{ stepNumber: number; stepDescription: string; expectedResult: string }>;
    tags: string[];
    assignedTo?: string | null;
    productLineId?: string | null;
    productPage?: string | null;
    featureName?: string | null;
}

const AiQATestCaseModal: React.FC<AiQATestCaseModalProps> = ({ isOpen, onClose, onCreated }) => {
    const { t } = useLanguage();
    const [input, setInput] = useState('');
    const [isParsing, setIsParsing] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [error, setError] = useState('');
    const [parsed, setParsed] = useState<ParsedQaCase | null>(null);
    const [activeModel, setActiveModel] = useState<{ provider: string; modelName?: string } | null>(null);
    const [availableModels, setAvailableModels] = useState<any[]>([]);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const modelSelectorRef = useRef<HTMLDivElement>(null);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [productFeatures, setProductFeatures] = useState<ProductLineFeature[]>([]);

    useEffect(() => {
        if (!isOpen) return;
        (async () => {
            try {
                const [model, aiConfigs, fetchedMembers, fetchedLines] = await Promise.all([
                    api.getActiveAiModel().catch(() => null),
                    api.getAiConfigs().catch(() => []),
                    api.getMembers().catch(() => []),
                    api.getProductLines().catch(() => [])
                ]);
                setActiveModel(model && model.provider ? model : null);
                setAvailableModels(Array.isArray(aiConfigs) ? aiConfigs.filter((m: any) => m.hasKey) : []);
                setMembers(Array.isArray(fetchedMembers) ? fetchedMembers : []);
                setProductLines(Array.isArray(fetchedLines) ? fetchedLines : []);
            } catch (e) {
                console.error('Failed to initialize AI QA modal:', e);
            }
        })();
    }, [isOpen]);

    useEffect(() => {
        const productLineId = String(parsed?.productLineId || '').trim();
        if (!productLineId) {
            setProductFeatures([]);
            return;
        }
        let active = true;
        (async () => {
            try {
                const features = await api.getProductLineFeatures(productLineId);
                if (active) setProductFeatures(Array.isArray(features) ? features : []);
            } catch (fetchError) {
                console.error('Failed to load product line features:', fetchError);
                if (active) setProductFeatures([]);
            }
        })();
        return () => {
            active = false;
        };
    }, [parsed?.productLineId]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (modelSelectorRef.current && !modelSelectorRef.current.contains(event.target as Node)) {
                setShowModelSelector(false);
            }
        };
        if (showModelSelector) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showModelSelector]);

    const resetAndClose = () => {
        setInput('');
        setError('');
        setParsed(null);
        setIsEditing(false);
        onClose();
    };

    const hasInputContent = (() => {
        const plain = input.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
        return plain.length > 0 || /<img[\s\S]*?>/i.test(input);
    })();

    const handleParse = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!hasInputContent || !activeModel) return;
        setIsParsing(true);
        setError('');
        setParsed(null);
        try {
            const messages = [
                {
                    role: 'system',
                    content: `You are a QA assistant. Convert the user's test idea into structured JSON only.
Return ONLY valid JSON with this exact shape:
{
  "title": "string",
  "expections": "string",
  "testCaseType": "Unit Testing|Interface Testing|Functional Testing|Performance Testing|Security Testing|Compatibility Testing|Reliability Testing|Others",
  "applicablePhase": ["Unit Testing Phase|Functional Testing Phase|Integration Testing Phase|System Testing Phase|Smoke Testing Phase|Version Verification Phase"],
  "preconditions": "string",
  "testSteps": [{"stepNumber":1,"stepDescription":"string","expectedResult":"string"}],
  "tags": ["string","string"]
}
No markdown, no explanations.`
                },
                { role: 'user', content: input }
            ];
            const result = await api.sendAiChat(activeModel.provider, messages);
            const responseContent = result.content || '';
            const jsonMatch = responseContent.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                setError(t('qa.ai.error.parseFailed') || 'Failed to parse AI response.');
                return;
            }
            const parsedJson = JSON.parse(jsonMatch[0]);
            setParsed({
                title: String(parsedJson.title || '').trim(),
                expections: String(parsedJson.expections || parsedJson.description || ''),
                priority: 'Level 3',
                testCaseType: (parsedJson.testCaseType || 'Unit Testing') as QATestCase['testCaseType'],
                applicablePhase: Array.isArray(parsedJson.applicablePhase)
                    ? parsedJson.applicablePhase.map((x: any) => String(x))
                    : (parsedJson.applicablePhase ? [String(parsedJson.applicablePhase)] : []),
                preconditions: String(parsedJson.preconditions || ''),
                testSteps: Array.isArray(parsedJson.testSteps) ? parsedJson.testSteps.map((s: any, i: number) => ({
                    stepNumber: Number(s?.stepNumber || i + 1),
                    stepDescription: String(s?.stepDescription || ''),
                    expectedResult: String(s?.expectedResult || '')
                })) : [],
                tags: Array.isArray(parsedJson.tags) ? parsedJson.tags.map((x: any) => String(x)) : []
            });
        } catch (err: any) {
            console.error('AI parse failed:', err);
            setError(err?.message || (t('qa.ai.error.processFailed') || 'Failed to process AI request.'));
        } finally {
            setIsParsing(false);
        }
    };

    const handleCreate = async () => {
        if (!parsed?.title?.trim()) return;
        setIsCreating(true);
        setError('');
        try {
            await api.createQATestCase({
                title: parsed.title.trim(),
                expections: parsed.expections || '',
                priority: parsed.priority || 'Level 3',
                testCaseType: parsed.testCaseType || 'Unit Testing',
                applicablePhase: parsed.applicablePhase || [],
                preconditions: parsed.preconditions || '',
                testSteps: parsed.testSteps || [],
                tags: parsed.tags || [],
                assignedTo: parsed.assignedTo || null,
                productLineId: parsed.productLineId || null,
                productPage: parsed.productPage || null,
                featureName: parsed.featureName || null
            });
            await onCreated();
            resetAndClose();
        } catch (err: any) {
            console.error('AI create QA test case failed:', err);
            setError(err?.message || (t('qa.ai.error.createFailed') || 'Failed to create test case.'));
        } finally {
            setIsCreating(false);
        }
    };

    const selectedProductLineIds = parsed?.productLineId ? [parsed.productLineId] : [];
    const productPageOptions = useMemo(
        () => Array.from(new Set(productFeatures.map((feature) => String(feature.page_menu || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
        [productFeatures]
    );
    const featureNameOptions = useMemo(() => {
        const selectedPage = String(parsed?.productPage || '').trim();
        return Array.from(
            new Set(
                productFeatures
                    .filter((feature) => !selectedPage || String(feature.page_menu || '').trim() === selectedPage)
                    .map((feature) => String(feature.feature_name || '').trim())
                    .filter(Boolean)
            )
        ).sort((a, b) => a.localeCompare(b));
    }, [productFeatures, parsed?.productPage]);

    if (!isOpen) return null;

    return (
        <>
            <div
                className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in"
                onClick={resetAndClose}
            />
            <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl animate-scale-in max-h-[90vh] flex flex-col">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50 flex-shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                                <Sparkles className="text-white" size={20} />
                            </div>
                            {activeModel && availableModels.length > 0 ? (
                                <div className="relative" ref={modelSelectorRef}>
                                    <button
                                        type="button"
                                        onClick={() => setShowModelSelector(!showModelSelector)}
                                        className="text-left group -ml-2 px-2 py-1 rounded-lg hover:bg-white/50 transition-colors"
                                    >
                                        <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                            {t('qa.ai.title') || 'AI Create Test Case'}
                                            <span className="px-2 py-0.5 bg-gradient-to-r from-purple-100 to-blue-100 text-blue-700 rounded-full text-[10px] font-bold uppercase tracking-wider border border-blue-200/50 shadow-sm">
                                                {activeModel.provider}
                                            </span>
                                            <ChevronDown size={14} className={`text-gray-400 transition-transform duration-200 ${showModelSelector ? 'rotate-180' : ''}`} />
                                        </h2>
                                        <p className="text-sm text-gray-600 flex items-center gap-1 mt-0.5">
                                            <span className="opacity-75">{t('qa.ai.poweredBy') || 'Powered by'}</span>
                                            <span className="font-medium text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-blue-600">
                                                {activeModel.modelName || activeModel.provider}
                                            </span>
                                        </p>
                                    </button>
                                    {showModelSelector && (
                                        <div className="absolute top-full left-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-50 animate-fade-in ring-1 ring-black/5">
                                            <div className="px-4 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-50 mb-1">
                                                {t('qa.ai.selectModel') || 'Select AI Model'}
                                            </div>
                                            {availableModels.map((model) => (
                                                <button
                                                    key={`${model.provider}::${model.modelName || ''}`}
                                                    type="button"
                                                    onClick={() => {
                                                        setActiveModel(model);
                                                        setShowModelSelector(false);
                                                    }}
                                                    className={`w-full text-left px-4 py-3 text-sm transition-all hover:bg-gray-50 flex items-center justify-between group/item ${activeModel.provider === model.provider ? 'bg-blue-50/50' : ''}`}
                                                >
                                                    <div>
                                                        <div className={`font-semibold capitalize ${activeModel.provider === model.provider ? 'text-blue-700' : 'text-gray-700'}`}>
                                                            {model.provider}
                                                        </div>
                                                        <div className="text-xs text-gray-500 mt-0.5 group-hover/item:text-gray-600">
                                                            {model.modelName}
                                                        </div>
                                                    </div>
                                                    {activeModel.provider === model.provider && (
                                                        <div className="w-2 h-2 rounded-full bg-blue-600 shadow-sm ring-2 ring-blue-100"></div>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div>
                                    <h2 className="text-xl font-bold text-gray-900">{t('qa.ai.title') || 'AI Create Test Case'}</h2>
                                    <p className="text-sm text-gray-600">
                                        {activeModel ? `${t('qa.ai.poweredBy') || 'Powered by'} ${activeModel.modelName || activeModel.provider}` : (t('qa.ai.subtitle') || 'AI assistant')}
                                    </p>
                                </div>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={resetAndClose}
                            className="p-2 rounded-full hover:bg-white/50 text-gray-500 transition-colors"
                            disabled={isParsing || isCreating}
                        >
                            <X size={20} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-6 space-y-4">
                        {!parsed ? (
                            <form onSubmit={handleParse} className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('qa.ai.inputLabel') || 'Describe the test case you want to generate'}
                                    </label>
                                    <RichTextEditor
                                        value={input}
                                        onChange={setInput}
                                        placeholder={t('qa.ai.placeholder') || 'e.g. Verify user login lockout after 5 failed attempts...'}
                                        className="min-h-[180px]"
                                        readOnly={isParsing}
                                    />
                                </div>

                                {!activeModel && (
                                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                                        <p className="text-sm text-amber-700">{t('qa.ai.error.noModel') || 'No active AI model configured.'}</p>
                                    </div>
                                )}
                                {error && (
                                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                                        <p className="text-sm text-red-700">{error}</p>
                                    </div>
                                )}

                                <div className="flex items-center justify-end gap-3">
                                    <button
                                        type="button"
                                        onClick={resetAndClose}
                                        disabled={isParsing}
                                        className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
                                    >
                                        {t('common.cancel')}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={!hasInputContent || isParsing || !activeModel}
                                        className="flex items-center gap-2 px-6 py-2 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg hover:from-purple-700 hover:to-blue-700 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isParsing ? (
                                            <>
                                                <Loader2 className="animate-spin" size={18} />
                                                {t('qa.ai.generating') || 'Generating...'}
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles size={18} />
                                                {t('qa.ai.generate') || 'Generate'}
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="space-y-4">
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2 text-green-600">
                                        <CheckCircle size={20} />
                                        <span className="font-semibold">{t('qa.ai.parsedSuccessfully') || 'Parsed successfully'}</span>
                                    </div>
                                    {!isEditing && (
                                        <button
                                            type="button"
                                            onClick={() => setIsEditing(true)}
                                            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                                        >
                                            <Edit size={16} />
                                            {t('common.edit')}
                                        </button>
                                    )}
                                </div>

                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.title')}</label>
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={parsed.title}
                                                onChange={(e) => setParsed((prev) => prev ? { ...prev, title: e.target.value } : prev)}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                            />
                                        ) : (
                                            <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg">{parsed.title}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.expections')}</label>
                                        <RichTextEditor
                                            value={parsed.expections}
                                            onChange={(value) => setParsed((prev) => prev ? { ...prev, expections: value } : prev)}
                                            className="min-h-[150px]"
                                            readOnly={!isEditing}
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.owner')}</label>
                                            <MemberSingleSelect
                                                members={members}
                                                selectedId={parsed.assignedTo || null}
                                                onChange={(id) => setParsed((prev) => prev ? { ...prev, assignedTo: id ? String(id) : null } : prev)}
                                                placeholder={t('qa.field.owner')}
                                                disabled={isCreating}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.priority')}</label>
                                            <select
                                                value={parsed.priority || 'Level 3'}
                                                onChange={(e) => setParsed((prev) => prev ? { ...prev, priority: (e.target.value || 'Level 3') as NonNullable<QATestCase['priority']> } : prev)}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none disabled:bg-gray-100 disabled:text-gray-500"
                                                disabled={!isEditing}
                                            >
                                                {(['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'] as const).map((priority) => (
                                                    <option key={priority} value={priority}>{t(`qa.option.testCasePriority.${priority.toLowerCase().replace(/\s+/g, '')}`)}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productLine')}</label>
                                        <ProductLineMultiSelect
                                            productLines={productLines}
                                            selectedIds={selectedProductLineIds}
                                            onChange={(ids) => setParsed((prev) => prev ? { ...prev, productLineId: ids[0] || null, productPage: null, featureName: null } : prev)}
                                            showLabel={false}
                                            selectionMode="single"
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productPage')}</label>
                                            <div className="relative">
                                                <select
                                                    value={parsed.productPage || ''}
                                                    onChange={(e) => setParsed((prev) => prev ? { ...prev, productPage: e.target.value || null, featureName: null } : prev)}
                                                    disabled={!parsed.productLineId || productPageOptions.length === 0 || !isEditing}
                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 appearance-none disabled:bg-gray-100 disabled:text-gray-500"
                                                >
                                                    <option value="">{t('qa.field.productPage.select')}</option>
                                                    {productPageOptions.map((page) => (
                                                        <option key={page} value={page}>{page}</option>
                                                    ))}
                                                </select>
                                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.featureName')}</label>
                                            <div className="relative">
                                                <select
                                                    value={parsed.featureName || ''}
                                                    onChange={(e) => setParsed((prev) => prev ? { ...prev, featureName: e.target.value || null } : prev)}
                                                    disabled={!parsed.productLineId || featureNameOptions.length === 0 || !isEditing}
                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 appearance-none disabled:bg-gray-100 disabled:text-gray-500"
                                                >
                                                    <option value="">{t('qa.field.featureName.select')}</option>
                                                    {featureNameOptions.map((featureName) => (
                                                        <option key={featureName} value={featureName}>{featureName}</option>
                                                    ))}
                                                </select>
                                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {error && (
                                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                                        <p className="text-sm text-red-700">{error}</p>
                                    </div>
                                )}

                                <div className="flex items-center justify-end gap-3 pt-4">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setParsed(null);
                                            setIsEditing(false);
                                        }}
                                        disabled={isCreating}
                                        className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
                                    >
                                        {t('common.back')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleCreate}
                                        disabled={isCreating || !parsed.title.trim()}
                                        className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isCreating ? (
                                            <>
                                                <Loader2 className="animate-spin" size={18} />
                                                {t('common.saving') || 'Saving...'}
                                            </>
                                        ) : (
                                            <>
                                                <CheckCircle size={18} />
                                                {t('qa.ai.createTestCase') || 'Create Test Case'}
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
};

export default AiQATestCaseModal;

