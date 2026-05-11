import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { X, Sparkles, Loader2, CheckCircle, Edit, ChevronDown } from 'lucide-react';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import type { Member } from '../uicontrols/MemberSingleSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';

interface AiRDTaskModalProps {
    isOpen: boolean;
    onClose: () => void;
    onTaskCreated: (task: any) => void;
    projectId: string;
    members: Member[];
}

interface ParsedRDTaskData {
    title: string;
    description: string;
    priority: 'Low' | 'Medium' | 'High' | 'Critical';
    category: string;
    customerIds?: string[];
    customerNames?: string[];
    assignedTo?: number | string | null;
}

const AiRDTaskModal: React.FC<AiRDTaskModalProps> = ({ isOpen, onClose, onTaskCreated, projectId, members }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [input, setInput] = useState('');
    const [isParsing, setIsParsing] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [error, setError] = useState('');
    const [parsedData, setParsedData] = useState<ParsedRDTaskData | null>(null);
    const [activeModel, setActiveModel] = useState<{ provider: string; modelName: string } | null>(null);
    const [availableModels, setAvailableModels] = useState<Array<{ provider: string; modelName: string; isActive: boolean }>>([]);
    const [isEditing, setIsEditing] = useState(false);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const modelSelectorRef = useRef<HTMLDivElement>(null);
    const hasInputContent = (() => {
        const plain = input.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
        return plain.length > 0 || /<img[\s\S]*?>/i.test(input);
    })();

    const mergeDescriptionWithPastedImages = (description: string) => {
        const srcMatches = Array.from(input.matchAll(/<img[^>]*src=["']([^"']+)["'][^>]*>/gi))
            .map((match) => match[1])
            .filter(Boolean);

        if (srcMatches.length === 0) return description || '';

        const uniqueSrcs = Array.from(new Set(srcMatches)).filter((src) => !(description || '').includes(src));
        if (uniqueSrcs.length === 0) return description || '';

        const imageHtml = uniqueSrcs
            .map((src) => `<p><img src="${src}" alt="pasted-image" /></p>`)
            .join('');

        return `${description || ''}${description ? '<p></p>' : ''}<p><strong>Image Evidence</strong></p>${imageHtml}`;
    };

    useEffect(() => {
        // Close model selector when clicking outside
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

    useEffect(() => {
        if (isOpen) {
            loadActiveModel();
        }
    }, [isOpen]);

    const loadActiveModel = async () => {
        try {
            // Load all AI configs
            const configs = await api.getAiConfigs();
            // API returns is_active (snake_case), so we need to check that
            const activeConfigs = configs.filter((c: any) => c.is_active === 1 || c.is_active === true);

            setAvailableModels(activeConfigs.map((c: any) => ({
                provider: c.provider,
                modelName: c.model_name || c.provider,
                isActive: c.is_active
            })));

            // Set the first active model as default
            if (activeConfigs.length > 0) {
                setActiveModel({
                    provider: activeConfigs[0].provider,
                    modelName: activeConfigs[0].model_name || activeConfigs[0].provider
                });
            } else {
                setError('No AI model is configured. Please activate an AI model in Settings.');
            }
        } catch (e) {
            console.error('Failed to load AI models', e);
            setError('No AI model is configured. Please activate an AI model in Settings.');
        }
    };

    if (!isOpen) return null;

    const handleParse = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim() || !activeModel) return;

        setIsParsing(true);
        setError('');
        setParsedData(null);

        try {
            const messages = [
                {
                    role: 'system',
                    content: `You are a R&D Project Manager assistant that parses task descriptions.

When the user describes a task or issue, you should:
1. Search across database for customers if mentioned by name to get their IDs.
2. Extract: 
   - title (brief summary)
   - description (detailed)
   - priority (Low/Medium/High/Critical) - Critical is highest
   - category (Product Demand/Issue) - Default to Product Demand if not clear
3. Respond in JSON format ONLY with this structure:
{
  "title": "<brief title in Simplified Chinese>",
  "description": "<detailed description in Simplified Chinese>",
  "priority": "<Low|Medium|High|Critical>",
  "category": "<Product Demand|Issue>",
  "customer_names_found": ["<name1>", "<name2>"]
}

IMPORTANT: Always generate the 'title' and 'description' content in Simplified Chinese (zh-CN), regardless of the input language.
NEVER output English title/description unless the user explicitly asks to keep English wording.
For customer matching: If the user mentions "Customer A" or specific company names, list them in customer_names_found.
Do NOT create the task yet - only parse and return the JSON.`
                },
                {
                    role: 'user',
                    content: input
                }
            ];

            const result = await api.sendAiChat(activeModel.provider, messages);
            const responseContent = result.content || '';

            const jsonMatch = responseContent.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);

                let customerIds: string[] = [];
                let customerNames: string[] = [];

                // Attempt to resolve customer IDs from names (simplified client-side logic or server-side tool is better, 
                // but here we rely on what the AI *thinks* are the names, and we might need a real search)
                // Actually, let's use the API to searching customers if names are found
                if (parsed.customer_names_found && Array.isArray(parsed.customer_names_found)) {
                    // We will just store the names for now, or try to search in background
                    // For simplicity in this UI-first approach:
                    const customers = await api.getCustomerDirectory();

                    parsed.customer_names_found.forEach((name: string) => {
                        const found = customers.find(c =>
                            c.companyName.toLowerCase().includes(name.toLowerCase()) ||
                            c.shortName?.toLowerCase().includes(name.toLowerCase())
                        );
                        if (found) {
                            customerIds.push(found.id.toString());
                            customerNames.push(found.companyName);
                        }
                    });
                }

                setParsedData({
                    title: parsed.title || '',
                    description: mergeDescriptionWithPastedImages(parsed.description || ''),
                    priority: parsed.priority || 'Medium',
                    category: parsed.category || 'Product Demand',
                    customerIds: customerIds,
                    customerNames: customerNames,
                    assignedTo: null // Default to unassigned
                });
            } else {
                setError(t('rdtask.ai.error.parsing'));
            }

        } catch (err: any) {
            console.error('AI Parsing Error:', err);
            setError(err.message || 'Failed to process request.');
        } finally {
            setIsParsing(false);
        }
    };

    const handleCreateTask = async () => {
        if (!parsedData || !user) return;

        setIsCreating(true);
        setError('');

        try {
            const newTask = await api.createRDTask({
                projectId,
                title: parsedData.title,
                description: parsedData.description,
                priority: parsedData.priority,
                category: parsedData.category as any,
                status: 'New',
                customerIds: parsedData.customerIds,
                assignedTo: parsedData.assignedTo ? String(parsedData.assignedTo) : undefined
            });
            reportUsage('RD_PROJECTS', 'task_create');

            onTaskCreated(newTask);
            handleClose();
        } catch (err: any) {
            console.error('Task Creation Error:', err);
            setError(t('rdtask.ai.error.creating'));
        } finally {
            setIsCreating(false);
        }
    };

    const handleClose = () => {
        setInput('');
        setError('');
        setParsedData(null);
        setIsEditing(false);
        onClose();
    };

    return (
        <>
            <div
                className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in"
                onClick={handleClose}
            />

            <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl animate-scale-in max-h-[90vh] flex flex-col">
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50 flex-shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                                <Sparkles className="text-white" size={20} />
                            </div>
                            <div>
                                {activeModel && availableModels.length > 0 ? (
                                    <div className="relative" ref={modelSelectorRef}>
                                        <button
                                            onClick={() => setShowModelSelector(!showModelSelector)}
                                            className="text-left group -ml-2 px-2 py-1 rounded-lg hover:bg-white/50 transition-colors"
                                        >
                                            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                                {t('rdtask.ai.title')}
                                                <span className="px-2 py-0.5 bg-gradient-to-r from-purple-100 to-blue-100 text-blue-700 rounded-full text-[10px] font-bold uppercase tracking-wider border border-blue-200/50 shadow-sm">
                                                    {activeModel.provider}
                                                </span>
                                                <ChevronDown size={14} className={`text-gray-400 transition-transform duration-200 ${showModelSelector ? 'rotate-180' : ''}`} />
                                            </h2>
                                            <p className="text-sm text-gray-600 flex items-center gap-1 mt-0.5">
                                                <span className="opacity-75">Powered by</span>
                                                <span className="font-medium text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-blue-600">
                                                    {activeModel.modelName || activeModel.provider}
                                                </span>
                                            </p>
                                        </button>

                                        {showModelSelector && (
                                            <div className="absolute top-full left-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-50 animate-fade-in ring-1 ring-black/5">
                                                <div className="px-4 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-50 mb-1">
                                                    Select AI Model
                                                </div>
                                                {availableModels.map((model) => (
                                                    <button
                                                        key={model.provider}
                                                        onClick={() => {
                                                            setActiveModel(model);
                                                            setShowModelSelector(false);
                                                        }}
                                                        className={`w-full text-left px-4 py-3 text-sm transition-all hover:bg-gray-50 flex items-center justify-between group/item ${activeModel.provider === model.provider
                                                            ? 'bg-blue-50/50'
                                                            : ''
                                                            }`}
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
                                    <>
                                        <h2 className="text-xl font-bold text-gray-900">{t('rdtask.ai.title')}</h2>
                                        <p className="text-sm text-gray-600">
                                            {activeModel ? `Powered by ${activeModel.modelName || activeModel.provider}` : t('rdtask.ai.subtitle')}
                                        </p>
                                    </>
                                )}
                            </div>
                        </div>
                        <button
                            onClick={handleClose}
                            className="p-2 rounded-full hover:bg-white/50 text-gray-500 transition-colors"
                            disabled={isParsing || isCreating}
                        >
                            <X size={20} />
                        </button>
                    </div>

                    {/* Content */}
                    <div className="flex-1 overflow-y-auto p-6 space-y-4">
                        {!parsedData && (
                            <form onSubmit={handleParse} className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('rdtask.ai.inputLabel')}
                                    </label>
                                    <RichTextEditor
                                        value={input}
                                        onChange={setInput}
                                        placeholder={t('rdtask.ai.placeholder')}
                                        className="min-h-[180px]"
                                        readOnly={isParsing}
                                    />
                                    <p className="text-xs text-gray-500 mt-2">
                                        {t('rdtask.ai.hint')}
                                    </p>
                                    <p className="text-xs text-gray-500 mt-1">
                                        Paste image directly into editor.
                                    </p>
                                </div>

                                {error && (
                                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                                        <p className="text-sm text-red-700">{error}</p>
                                    </div>
                                )}

                                <div className="flex items-center justify-end gap-3">
                                    <button
                                        type="button"
                                        onClick={handleClose}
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
                                                {t('rdtask.ai.parsing')}
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles size={18} />
                                                {t('rdtask.ai.parse')}
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        )}

                        {parsedData && (
                            <div className="space-y-4">
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2 text-green-600">
                                        <CheckCircle size={20} />
                                        <span className="font-semibold">{t('rdtask.ai.parsed')}</span>
                                    </div>
                                    {!isEditing && (
                                        <button
                                            onClick={() => setIsEditing(true)}
                                            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                                        >
                                            <Edit size={16} />
                                            Edit
                                        </button>
                                    )}
                                </div>

                                <div className="space-y-4">
                                    {/* Title */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={parsedData.title}
                                                onChange={(e) => setParsedData({ ...parsedData, title: e.target.value })}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                                placeholder="Task title"
                                            />
                                        ) : (
                                            <p className="text-gray-900 font-medium px-3 py-2 bg-gray-50 rounded-lg">{parsedData.title}</p>
                                        )}
                                    </div>

                                    {/* Description */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                                        {isEditing ? (
                                            <textarea
                                                value={parsedData.description}
                                                onChange={(e) => setParsedData({ ...parsedData, description: e.target.value })}
                                                rows={4}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none resize-none"
                                                placeholder="Task description"
                                            />
                                        ) : (
                                            <p className="text-gray-700 text-sm px-3 py-2 bg-gray-50 rounded-lg whitespace-pre-wrap">{parsedData.description}</p>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        {/* Priority */}
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
                                            {isEditing ? (
                                                <select
                                                    value={parsedData.priority}
                                                    onChange={(e) => setParsedData({ ...parsedData, priority: e.target.value as any })}
                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                                >
                                                    <option value="Low">Low</option>
                                                    <option value="Medium">Medium</option>
                                                    <option value="High">High</option>
                                                    <option value="Critical">Critical</option>
                                                </select>
                                            ) : (
                                                <div className="px-3 py-2 bg-gray-50 rounded-lg">
                                                    <span className={`inline-block px-2 py-1 rounded text-xs font-medium ${parsedData.priority === 'Critical' ? 'bg-red-100 text-red-700' :
                                                        parsedData.priority === 'High' ? 'bg-orange-100 text-orange-700' :
                                                            parsedData.priority === 'Medium' ? 'bg-yellow-100 text-yellow-700' :
                                                                'bg-green-100 text-green-700'
                                                        }`}>
                                                        {parsedData.priority}
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Category */}
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                                            {isEditing ? (
                                                <select
                                                    value={parsedData.category}
                                                    onChange={(e) => setParsedData({ ...parsedData, category: e.target.value })}
                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                                >
                                                    <option value="Product Demand">Product Demand</option>
                                                    <option value="Issue">Issue</option>
                                                </select>
                                            ) : (
                                                <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg">{parsedData.category}</p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Assigned To */}
                                    <div>
                                        <MemberSingleSelect
                                            members={members}
                                            selectedId={parsedData.assignedTo}
                                            onChange={(id) => setParsedData({ ...parsedData, assignedTo: id })}
                                            label="Assigned To"
                                            placeholder="Select assignee..."
                                            allowClear={true}
                                            disabled={!isEditing}
                                        />
                                    </div>

                                    {parsedData.customerNames && parsedData.customerNames.length > 0 && (
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Related Customers</label>
                                            <div className="flex flex-wrap gap-2">
                                                {parsedData.customerNames.map((name, i) => (
                                                    <span key={i} className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs">
                                                        {name}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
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
                                            setParsedData(null);
                                            setIsEditing(false);
                                        }}
                                        disabled={isCreating}
                                        className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
                                    >
                                        {t('common.back')}
                                    </button>
                                    <button
                                        onClick={handleCreateTask}
                                        disabled={isCreating}
                                        className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isCreating ? (
                                            <>
                                                <Loader2 className="animate-spin" size={18} />
                                                {t('rdtask.ai.creating')}
                                            </>
                                        ) : (
                                            <>
                                                <CheckCircle size={18} />
                                                {t('rdtask.ai.createTask')}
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

export default AiRDTaskModal;
