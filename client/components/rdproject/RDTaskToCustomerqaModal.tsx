import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle, ChevronDown, Loader2, Sparkles, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';

export interface ConvertTaskInput {
  taskId?: string;
  projectName?: string;
  taskTitle: string;
  description?: string;
  expectation?: string;
  status?: string;
  priority?: string;
  category?: string;
  productLineName?: string;
  productPage?: string;
  iterationName?: string;
  assigneeName?: string;
  customerIds: string[];
  customerNames: string[];
  followUps: Array<{ userName?: string; content?: string; createdAt?: string }>;
}

interface RDTaskToCustomerqaModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: ConvertTaskInput;
  onCreated: (entryId: number) => void | Promise<void>;
}

const normalizePriority = (raw: string): 'low' | 'medium' | 'high' | 'urgent' => {
  const value = String(raw || '').toLowerCase();
  if (value.includes('critical') || value.includes('urgent')) return 'urgent';
  if (value.includes('high')) return 'high';
  if (value.includes('low')) return 'low';
  return 'medium';
};

const stripHtml = (html: string) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const RDTaskToCustomerqaModal: React.FC<RDTaskToCustomerqaModalProps> = ({ isOpen, onClose, task, onCreated }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [activeModel, setActiveModel] = useState<{ provider: string; modelName: string } | null>(null);
  const [availableModels, setAvailableModels] = useState<any[]>([]);
  const [showModelSelector, setShowModelSelector] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'analyzing' | 'creating' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');
  const [createdEntryId, setCreatedEntryId] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const modelSelectorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (modelSelectorRef.current && !modelSelectorRef.current.contains(event.target as Node)) {
        setShowModelSelector(false);
      }
    };
    if (showModelSelector) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [showModelSelector]);

  useEffect(() => {
    if (!isOpen) return;
    setPhase('idle');
    setError('');
    setCreatedEntryId(null);
    setStarted(false);
    (async () => {
      try {
        const [active, allConfigs] = await Promise.all([
          api.getActiveAiModel().catch(() => null),
          api.getAiConfigs().catch(() => [])
        ]);
        if (active) setActiveModel(active);
        if (Array.isArray(allConfigs)) {
          setAvailableModels(allConfigs.filter((m: any) => m.hasKey));
        }
      } catch (e) {
        setError(t('rdtask.convertCustomerqa.error.noModel') || 'No AI model is configured.');
        setPhase('error');
      }
    })();
  }, [isOpen, t]);

  useEffect(() => {
    if (!isOpen || !activeModel || started) return;
    setStarted(true);
    void runConversion();
  }, [isOpen, activeModel, started]);

  const runConversion = async () => {
    if (!activeModel) return;
    setError('');
    setPhase('analyzing');
    try {
      const followupText = task.followUps
        .slice(0, 20)
        .map((f, idx) => `${idx + 1}. [${f.createdAt || ''}] ${f.userName || 'Unknown'}: ${stripHtml(f.content || '')}`)
        .join('\n');

      const contextText = [
        `Task ID: ${task.taskId || '-'}`,
        `Project: ${task.projectName || '-'}`,
        `Title: ${task.taskTitle || '-'}`,
        `Category: ${task.category || '-'}`,
        `Priority: ${task.priority || '-'}`,
        `Status: ${task.status || '-'}`,
        `Product Line: ${task.productLineName || '-'}`,
        `Product Page: ${task.productPage || '-'}`,
        `Iteration: ${task.iterationName || '-'}`,
        `Assignee: ${task.assigneeName || '-'}`,
        `Related Customers: ${(task.customerNames || []).join(', ') || '-'}`,
        `Description: ${stripHtml(task.description || '') || '-'}`,
        `Expectation: ${stripHtml(task.expectation || '') || '-'}`,
        `Follow-ups:\n${followupText || '-'}`
      ].join('\n');

      const messages = [
        {
          role: 'system',
          content: `You are a CRM assistant that converts R&D task info into a high-quality customer Q&A knowledge entry.
Return JSON only:
{
  "title": "string",
  "problem_description": "string",
  "solution": "string",
  "priority": "low|medium|high|urgent",
  "status": "draft|published|archived",
  "category_name": "string",
  "tags": ["string"]
}`
        },
        { role: 'user', content: contextText }
      ];

      const aiResp = await api.sendAiChat(activeModel.provider, messages);
      const text = aiResp?.content || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error(t('rdtask.convertCustomerqa.error.parse') || 'Failed to parse AI output');
      }
      const parsed = JSON.parse(jsonMatch[0]);

      setPhase('creating');
      const [categories, tags] = await Promise.all([
        api.getKnowledgeCategories().catch(() => []),
        api.getKnowledgeTags().catch(() => [])
      ]);

      const matchedCategory = (Array.isArray(categories) ? categories : []).find(
        (c: any) => String(c.name || '').toLowerCase() === String(parsed.category_name || '').toLowerCase()
      );
      const matchedTagIds = Array.isArray(parsed.tags)
        ? (Array.isArray(tags) ? tags : [])
            .filter((tag: any) => parsed.tags.some((name: string) => String(tag.name || '').toLowerCase() === String(name || '').toLowerCase()))
            .map((tag: any) => tag.id)
        : [];

      const formData = new FormData();
      formData.append('title', parsed.title || task.taskTitle || 'Customer Q&A');
      formData.append('problemDescription', parsed.problem_description || stripHtml(task.description || ''));
      formData.append('solution', parsed.solution || stripHtml(task.expectation || ''));
      formData.append('priority', normalizePriority(parsed.priority || task.priority || 'medium'));
      formData.append('status', parsed.status || 'draft');
      if (matchedCategory?.id) formData.append('categoryId', String(matchedCategory.id));
      if (task.customerIds?.length > 0) formData.append('customerIds', JSON.stringify(task.customerIds));
      if (matchedTagIds.length > 0) formData.append('tagIds', JSON.stringify(matchedTagIds));

      const created = await api.createKnowledgeEntry(formData);
      setCreatedEntryId(created.id);
      setPhase('success');
      await onCreated(created.id);
    } catch (err: any) {
      console.error('Convert to customerqa failed', err);
      setError(err?.message || t('rdtask.convertCustomerqa.error.general') || 'Conversion failed.');
      setPhase('error');
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in" onClick={onClose} />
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
                        {t('rdtask.convertCustomerqa.title') || 'Convert to Customer Q&A'}
                        <span className="px-2 py-0.5 bg-gradient-to-r from-purple-100 to-blue-100 text-blue-700 rounded-full text-[10px] font-bold uppercase tracking-wider border border-blue-200/50 shadow-sm">
                          {activeModel.provider}
                        </span>
                        <ChevronDown size={14} className={`text-gray-400 transition-transform duration-200 ${showModelSelector ? 'rotate-180' : ''}`} />
                      </h2>
                      <p className="text-sm text-gray-600">{t('ticket.ai.poweredBy') || 'Powered by'} {activeModel.modelName || activeModel.provider}</p>
                    </button>
                    {showModelSelector && (
                      <div className="absolute top-full left-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-50 animate-fade-in ring-1 ring-black/5">
                        <div className="px-4 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-50 mb-1">
                          {t('ticket.ai.selectModel') || 'Select AI Model'}
                        </div>
                        {availableModels.map((model) => (
                          <button
                            key={model.provider}
                            onClick={() => {
                              setActiveModel(model);
                              setShowModelSelector(false);
                            }}
                            className={`w-full text-left px-4 py-3 text-sm transition-all hover:bg-gray-50 flex items-center justify-between ${activeModel.provider === model.provider ? 'bg-blue-50/50' : ''}`}
                          >
                            <div>
                              <div className={`font-semibold capitalize ${activeModel.provider === model.provider ? 'text-blue-700' : 'text-gray-700'}`}>{model.provider}</div>
                              <div className="text-xs text-gray-500 mt-0.5">{model.modelName}</div>
                            </div>
                            {activeModel.provider === model.provider && <div className="w-2 h-2 rounded-full bg-blue-600 shadow-sm ring-2 ring-blue-100" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <h2 className="text-xl font-bold text-gray-900">{t('rdtask.convertCustomerqa.title') || 'Convert to Customer Q&A'}</h2>
                    <p className="text-sm text-gray-600">{t('rdtask.convertCustomerqa.subtitle') || 'AI is extracting task details and creating a record'}</p>
                  </>
                )}
              </div>
            </div>
            <button onClick={onClose} className="p-2 rounded-full hover:bg-white/50 text-gray-500 transition-colors">
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="p-4 border border-gray-200 rounded-xl bg-gray-50">
              <p className="text-sm text-gray-500">{t('rdtask.convertCustomerqa.task') || 'Task'}</p>
              <p className="text-base font-semibold text-gray-900">{task.taskTitle || '-'}</p>
              <p className="text-sm text-gray-600 mt-1">{task.projectName || '-'}</p>
            </div>

            {(phase === 'analyzing' || phase === 'creating') && (
              <div className="p-5 border border-blue-100 rounded-xl bg-blue-50">
                <div className="flex items-center gap-3 text-blue-700">
                  <Loader2 size={20} className="animate-spin" />
                  <span className="font-medium">
                    {phase === 'analyzing'
                      ? (t('rdtask.convertCustomerqa.analyzing') || 'Analyzing task details with AI...')
                      : (t('rdtask.convertCustomerqa.creating') || 'Creating Customer Q&A record...')}
                  </span>
                </div>
              </div>
            )}

            {phase === 'success' && (
              <div className="p-5 border border-green-100 rounded-xl bg-green-50">
                <div className="flex items-center gap-3 text-green-700">
                  <CheckCircle size={20} />
                  <span className="font-medium">{t('rdtask.convertCustomerqa.success') || 'Customer Q&A record created successfully.'}</span>
                </div>
              </div>
            )}

            {phase === 'error' && (
              <div className="p-5 border border-red-100 rounded-xl bg-red-50">
                <p className="text-sm text-red-700">{error || (t('rdtask.convertCustomerqa.error.general') || 'Conversion failed.')}</p>
              </div>
            )}
          </div>

          <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end items-center gap-3">
            {phase === 'error' && (
              <button
                type="button"
                onClick={() => {
                  setStarted(true);
                  void runConversion();
                }}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700"
              >
                {t('common.retry') || 'Retry'}
              </button>
            )}
            {phase === 'success' && createdEntryId && (
              <button
                type="button"
                onClick={() => {
                  navigate(`/knowledge/${createdEntryId}`);
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                {t('rdtask.convertCustomerqa.viewRecord') || 'View Record'}
              </button>
            )}
            <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-100">
              {t('common.close') || 'Close'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default RDTaskToCustomerqaModal;
