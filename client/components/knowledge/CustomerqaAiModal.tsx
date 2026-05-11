import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle, ChevronDown, Edit, Loader2, Sparkles, X } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import RichTextEditor from '../uicontrols/RichTextEditor';
import type { KnowledgeCategory, KnowledgeTag, KnowledgeEntryPriority, KnowledgeEntryStatus } from '../../types';

interface CustomerqaAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEntryCreated: (entryId: number) => Promise<void> | void;
}

interface ParsedKnowledgeData {
  customerId: string;
  customerName: string;
  title: string;
  problemDescription: string;
  solution: string;
  priority: KnowledgeEntryPriority;
  status: KnowledgeEntryStatus;
  categoryId: number | '';
  tagIds: number[];
}

const normalizePriority = (raw: string): KnowledgeEntryPriority => {
  const value = (raw || '').trim().toLowerCase();
  if (value === 'low') return 'low';
  if (value === 'high') return 'high';
  if (value === 'urgent' || value === 'critical') return 'urgent';
  return 'medium';
};

const normalizeStatus = (raw: string): KnowledgeEntryStatus => {
  const value = (raw || '').trim().toLowerCase();
  if (value === 'published') return 'published';
  if (value === 'archived') return 'archived';
  return 'draft';
};

const CustomerqaAiModal: React.FC<CustomerqaAiModalProps> = ({ isOpen, onClose, onEntryCreated }) => {
  const { t } = useLanguage();
  const [input, setInput] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const [parsedData, setParsedData] = useState<ParsedKnowledgeData | null>(null);
  const [activeModel, setActiveModel] = useState<{ provider: string; modelName: string } | null>(null);
  const [availableModels, setAvailableModels] = useState<any[]>([]);
  const [showModelSelector, setShowModelSelector] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [categories, setCategories] = useState<KnowledgeCategory[]>([]);
  const [tags, setTags] = useState<KnowledgeTag[]>([]);
  const modelSelectorRef = useRef<HTMLDivElement>(null);

  const hasInputContent = (() => {
    const plain = input.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
    return plain.length > 0 || /<img[\s\S]*?>/i.test(input);
  })();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (modelSelectorRef.current && !modelSelectorRef.current.contains(event.target as Node)) {
        setShowModelSelector(false);
      }
    };
    if (showModelSelector) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showModelSelector]);

  useEffect(() => {
    if (!isOpen) return;
    loadReferences();
  }, [isOpen]);

  const loadReferences = async () => {
    try {
      const [active, allConfigs, categoryRows, tagRows] = await Promise.all([
        api.getActiveAiModel().catch(() => null),
        api.getAiConfigs().catch(() => []),
        api.getKnowledgeCategories().catch(() => []),
        api.getKnowledgeTags().catch(() => [])
      ]);
      if (active) setActiveModel(active);
      if (Array.isArray(allConfigs)) setAvailableModels(allConfigs.filter((m: any) => m.hasKey));
      setCategories(Array.isArray(categoryRows) ? categoryRows : []);
      setTags(Array.isArray(tagRows) ? tagRows : []);
    } catch (e) {
      console.error('Failed to load AI references', e);
      setError(t('knowledge.ai.error.noModel') || 'No AI model is configured.');
    }
  };

  const handleClose = () => {
    setInput('');
    setError('');
    setParsedData(null);
    setIsEditing(false);
    onClose();
  };

  const handleParse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasInputContent || !activeModel) return;

    setIsParsing(true);
    setError('');
    setParsedData(null);

    try {
      const messages = [
        {
          role: 'system',
          content: `You are a CRM assistant that creates structured knowledge-base draft data from user issue descriptions.

Tasks:
1) Use the search_customers tool to identify the customer from full name or short name when possible.
2) Extract clean fields and respond with JSON only.
3) Keep content concise and useful for a knowledge entry.
4) MUST use Simplified Chinese for all text content (title, problem_description, solution, etc), regardless of the input language.
5) Format 'problem_description' and 'solution' using HTML tags for readability:
   - Use <p> for paragraphs.
   - Use <ul>/<li> or <ol>/<li> for lists.
   - Use <strong> for emphasis.
   - Do NOT use Markdown syntax.

JSON schema:
{
  "customer_id": <number|null>,
  "customer_name": "<name or empty>",
  "title": "<short title in Chinese>",
  "problem_description": "<problem summary in Chinese with HTML formatting>",
  "solution": "<proposed or known solution in Chinese with HTML formatting>",
  "priority": "<low|medium|high|urgent>",
  "status": "<draft|published|archived>",
  "category_name": "<best matching category name>",
  "tags": ["<tag1>", "<tag2>"]
}

Return JSON only, no markdown.`
        },
        { role: 'user', content: input }
      ];

      const result = await api.sendAiChat(activeModel.provider, messages);
      const responseContent = result?.content || '';
      const jsonMatch = responseContent.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        setError(t('knowledge.ai.error.parseFailed') || 'Failed to parse AI response.');
        return;
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const matchedCategory = categories.find((c) => (c.name || '').trim().toLowerCase() === String(parsed.category_name || '').trim().toLowerCase());
      const normalizedTagIds = Array.isArray(parsed.tags)
        ? tags
            .filter((tag) => parsed.tags.some((name: string) => (tag.name || '').trim().toLowerCase() === String(name || '').trim().toLowerCase()))
            .map((tag) => tag.id)
        : [];

      setParsedData({
        customerId: parsed.customer_id ? String(parsed.customer_id) : '',
        customerName: parsed.customer_name || '',
        title: parsed.title || '',
        problemDescription: parsed.problem_description || '',
        solution: parsed.solution || '',
        priority: normalizePriority(parsed.priority),
        status: normalizeStatus(parsed.status),
        categoryId: matchedCategory?.id ?? '',
        tagIds: normalizedTagIds
      });
    } catch (err: any) {
      console.error('AI parse knowledge error:', err);
      setError(err?.message || t('knowledge.ai.error.processFailed') || 'Failed to process request.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleCreateKnowledge = async () => {
    if (!parsedData) return;
    setIsCreating(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('title', parsedData.title);
      formData.append('problemDescription', parsedData.problemDescription);
      formData.append('solution', parsedData.solution);
      formData.append('priority', parsedData.priority);
      formData.append('status', parsedData.status);
      if (parsedData.categoryId) formData.append('categoryId', String(parsedData.categoryId));
      if (parsedData.customerId) formData.append('customerIds', JSON.stringify([parsedData.customerId]));
      if (parsedData.tagIds.length > 0) formData.append('tagIds', JSON.stringify(parsedData.tagIds));

      const created = await api.createKnowledgeEntry(formData);
      await onEntryCreated(created.id);
      handleClose();
    } catch (err: any) {
      console.error('AI create knowledge error:', err);
      setError(err?.message || t('knowledge.ai.error.createFailed') || 'Failed to create knowledge entry.');
    } finally {
      setIsCreating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in" onClick={handleClose} />
      <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl animate-scale-in max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-purple-50 to-blue-50 flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                <Sparkles className="text-white" size={20} />
              </div>
              <div>
                {activeModel && availableModels.length > 0 ? (
                  <div className="relative" ref={modelSelectorRef}>
                    <button onClick={() => setShowModelSelector(!showModelSelector)} className="text-left group -ml-2 px-2 py-1 rounded-lg hover:bg-white/50 transition-colors">
                      <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                        {t('knowledge.ai.title') || 'AI-Powered Knowledge Creation'}
                        <span className="px-2 py-0.5 bg-gradient-to-r from-purple-100 to-blue-100 text-blue-700 rounded-full text-[10px] font-bold uppercase tracking-wider border border-blue-200/50 shadow-sm">
                          {activeModel.provider}
                        </span>
                        <ChevronDown size={14} className={`text-gray-400 transition-transform duration-200 ${showModelSelector ? 'rotate-180' : ''}`} />
                      </h2>
                      <p className="text-sm text-gray-600 flex items-center gap-1 mt-0.5">
                        <span className="opacity-75">{t('knowledge.ai.poweredBy') || 'Powered by'}</span>
                        <span className="font-medium text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-blue-600">
                          {activeModel.modelName || activeModel.provider}
                        </span>
                      </p>
                    </button>
                    {showModelSelector && (
                      <div className="absolute top-full left-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-50 animate-fade-in ring-1 ring-black/5">
                        <div className="px-4 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-50 mb-1">
                          {t('knowledge.ai.selectModel') || 'Select AI Model'}
                        </div>
                        {availableModels.map((model) => (
                          <button
                            key={model.provider}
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
                              <div className="text-xs text-gray-500 mt-0.5 group-hover/item:text-gray-600">{model.modelName}</div>
                            </div>
                            {activeModel.provider === model.provider && <div className="w-2 h-2 rounded-full bg-blue-600 shadow-sm ring-2 ring-blue-100" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <h2 className="text-xl font-bold text-gray-900">{t('knowledge.ai.title') || 'AI-Powered Knowledge Creation'}</h2>
                    <p className="text-sm text-gray-600">{activeModel ? `Powered by ${activeModel.modelName || activeModel.provider}` : (t('knowledge.ai.subtitle') || 'Describe the issue naturally, AI will draft the entry')}</p>
                  </>
                )}
              </div>
            </div>
            <button onClick={handleClose} className="p-2 rounded-full hover:bg-white/50 text-gray-500 transition-colors" disabled={isParsing || isCreating}>
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {!parsedData && (
              <form onSubmit={handleParse} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">{t('knowledge.ai.inputLabel') || 'Describe the issue/solution context'}</label>
                  <RichTextEditor
                    value={input}
                    onChange={setInput}
                    placeholder={t('knowledge.ai.placeholder') || 'Example: "Customer ACME failed login after SSO rollout. Root cause was token clock skew. Fixed by syncing NTP and refreshing app secrets."'}
                    className="min-h-[180px]"
                    readOnly={isParsing}
                  />
                  <p className="text-xs text-gray-500 mt-2">{t('knowledge.ai.hint') || 'Mention customer name and key facts. AI will propose title/problem/solution and metadata.'}</p>
                </div>

                {error && (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                    <p className="text-sm text-red-700">{error}</p>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3">
                  <button type="button" onClick={handleClose} disabled={isParsing} className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50">
                    {t('common.cancel') || 'Cancel'}
                  </button>
                  <button type="submit" disabled={!hasInputContent || isParsing || !activeModel} className="flex items-center gap-2 px-6 py-2 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg hover:from-purple-700 hover:to-blue-700 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">
                    {isParsing ? (
                      <>
                        <Loader2 className="animate-spin" size={18} />
                        {t('knowledge.ai.parsing') || 'Parsing...'}
                      </>
                    ) : (
                      <>
                        <Sparkles size={18} />
                        {t('knowledge.ai.parse') || 'Parse with AI'}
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
                    <span className="font-semibold">{t('knowledge.ai.parsed') || 'Successfully Parsed'}</span>
                  </div>
                  {!isEditing && (
                    <button onClick={() => setIsEditing(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors">
                      <Edit size={16} />
                      {t('common.edit') || 'Edit'}
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('knowledge.ai.label.customer') || 'Customer'}</label>
                    <p className="text-gray-900 font-medium px-3 py-2 bg-gray-50 rounded-lg">{parsedData.customerName || '-'}</p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('knowledge.ai.label.title') || 'Title'}</label>
                    {isEditing ? (
                      <input
                        type="text"
                        value={parsedData.title}
                        onChange={(e) => setParsedData({ ...parsedData, title: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                      />
                    ) : (
                      <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg">{parsedData.title}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('knowledge.ai.label.problem') || 'Problem Description'}</label>
                    {isEditing ? (
                      <RichTextEditor
                        value={parsedData.problemDescription}
                        onChange={(value) => setParsedData({ ...parsedData, problemDescription: value })}
                        placeholder={t('knowledge.editor.problemPlaceholder') || 'Describe the problem...'}
                        className="min-h-[120px]"
                      />
                    ) : (
                      <div className="prose prose-sm max-w-none text-gray-700 bg-gray-50 rounded-lg p-3 max-h-60 overflow-y-auto" dangerouslySetInnerHTML={{ __html: parsedData.problemDescription }} />
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('knowledge.ai.label.solution') || 'Solution'}</label>
                    {isEditing ? (
                      <RichTextEditor
                        value={parsedData.solution}
                        onChange={(value) => setParsedData({ ...parsedData, solution: value })}
                        placeholder={t('knowledge.editor.solutionPlaceholder') || 'Describe the solution...'}
                        className="min-h-[120px]"
                      />
                    ) : (
                      <div className="prose prose-sm max-w-none text-gray-700 bg-gray-50 rounded-lg p-3 max-h-60 overflow-y-auto" dangerouslySetInnerHTML={{ __html: parsedData.solution }} />
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">{t('knowledge.ai.label.priority') || 'Priority'}</label>
                      {isEditing ? (
                        <select value={parsedData.priority} onChange={(e) => setParsedData({ ...parsedData, priority: e.target.value as KnowledgeEntryPriority })} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none">
                          <option value="low">{t('knowledge.priority.low') || 'Low'}</option>
                          <option value="medium">{t('knowledge.priority.medium') || 'Medium'}</option>
                          <option value="high">{t('knowledge.priority.high') || 'High'}</option>
                          <option value="urgent">{t('knowledge.priority.urgent') || 'Urgent'}</option>
                        </select>
                      ) : (
                        <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg capitalize">{parsedData.priority}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">{t('knowledge.ai.label.status') || 'Status'}</label>
                      {isEditing ? (
                        <select value={parsedData.status} onChange={(e) => setParsedData({ ...parsedData, status: e.target.value as KnowledgeEntryStatus })} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none">
                          <option value="draft">{t('knowledge.status.draft') || 'Draft'}</option>
                          <option value="published">{t('knowledge.status.published') || 'Published'}</option>
                          <option value="archived">{t('knowledge.status.archived') || 'Archived'}</option>
                        </select>
                      ) : (
                        <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg capitalize">{parsedData.status}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">{t('knowledge.ai.label.category') || 'Category'}</label>
                      {isEditing ? (
                        <select
                          value={parsedData.categoryId}
                          onChange={(e) => setParsedData({ ...parsedData, categoryId: e.target.value ? Number(e.target.value) : '' })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                        >
                          <option value="">{t('common.select') || 'Select...'}</option>
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg">
                          {categories.find((cat) => cat.id === parsedData.categoryId)?.name || '-'}
                        </p>
                      )}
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
                      setParsedData(null);
                      setIsEditing(false);
                    }}
                    disabled={isCreating}
                    className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
                  >
                    {t('common.back') || 'Back'}
                  </button>
                  <button
                    onClick={handleCreateKnowledge}
                    disabled={isCreating}
                    className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 className="animate-spin" size={18} />
                        {t('knowledge.ai.creating') || 'Creating...'}
                      </>
                    ) : (
                      <>
                        <CheckCircle size={18} />
                        {t('knowledge.ai.createEntry') || 'Create Entry'}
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

export default CustomerqaAiModal;
