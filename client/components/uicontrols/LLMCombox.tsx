import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, ChevronDown, Search } from 'lucide-react';
import { LanguageContext } from '../../contexts/LanguageContext';

export interface LLMComboxOption {
  value: string;
  label: string;
  provider?: string;
  modelName?: string;
  logoUrl?: string;
  meta?: string;
  disabled?: boolean;
}

export interface LLMGeneralModelSuggestion {
  provider: string;
  modelName: string;
  baseUrl: string;
}

export interface LLMProviderPreset {
  id: string;
  name: string;
  defaultUrl: string;
}

export const LLM_PROVIDER_PRESETS: LLMProviderPreset[] = [
  { id: 'deepseek', name: 'DeepSeek', defaultUrl: 'https://api.deepseek.com' },
  { id: 'tongyi', name: 'Qwen', defaultUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'doubao', name: 'Doubao', defaultUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
  { id: 'glm', name: 'GLM', defaultUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'kimi', name: 'Kimi', defaultUrl: 'https://api.moonshot.cn/v1' },
  { id: 'minimax', name: 'MiniMax', defaultUrl: 'https://api.minimax.chat/v1' },
  { id: 'chatgpt', name: 'OpenAI', defaultUrl: 'https://api.openai.com/v1' },
];

export const GENERAL_LLM_MODEL_SUGGESTIONS: LLMGeneralModelSuggestion[] = [
  { provider: 'openai', modelName: 'gpt-4.1', baseUrl: 'https://api.openai.com/v1' },
  { provider: 'openai', modelName: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
  { provider: 'anthropic', modelName: 'claude-3-7-sonnet', baseUrl: 'https://api.anthropic.com' },
  { provider: 'deepseek', modelName: 'deepseek-chat', baseUrl: 'https://api.deepseek.com' },
  { provider: 'google', modelName: 'gemini-2.0-flash', baseUrl: 'https://generativelanguage.googleapis.com' },
  { provider: 'qwen', modelName: 'qwen-max', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { provider: 'doubao', modelName: 'doubao-pro-32k', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
  { provider: 'glm', modelName: 'glm-4-plus', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { provider: 'kimi', modelName: 'moonshot-v1-8k', baseUrl: 'https://api.moonshot.cn/v1' },
  { provider: 'minimax', modelName: 'abab6.5s-chat', baseUrl: 'https://api.minimax.chat/v1' },
];

interface LLMComboxProps {
  options: LLMComboxOption[];
  value: string | string[];
  onChange: (value: string | string[]) => void;
  mode?: 'single' | 'multi';
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  onCustomSelect?: (value: string) => void;
  showOptionLogo?: boolean;
  showOptionMeta?: boolean;
  customOptionLabelPrefix?: string;
}

const PROVIDER_COLOR_MAP: Record<string, string> = {
  openai: 'bg-emerald-100 text-emerald-700',
  anthropic: 'bg-orange-100 text-orange-700',
  google: 'bg-blue-100 text-blue-700',
  gemini: 'bg-blue-100 text-blue-700',
  deepseek: 'bg-indigo-100 text-indigo-700',
  qwen: 'bg-cyan-100 text-cyan-700',
  doubao: 'bg-rose-100 text-rose-700',
  glm: 'bg-emerald-100 text-emerald-700',
  kimi: 'bg-fuchsia-100 text-fuchsia-700',
  minimax: 'bg-violet-100 text-violet-700',
  azure: 'bg-sky-100 text-sky-700',
};

const normalizeProvider = (raw?: string) => String(raw || '').trim().toLowerCase();
const normalizeModel = (raw?: string) => String(raw || '').trim().toLowerCase();
const normalizeImgPath = (raw: string) => {
  const value = String(raw || '').trim();
  if (!value) return '';
  return value.startsWith('/') ? value : `/${value}`;
};

const PROVIDER_LOGO_CANDIDATES: Record<string, string[]> = {
  openai: ['/static/imgs/openai.svg', '/static/imgs/OpenAI.svg'],
  anthropic: ['/static/imgs/anthropic.svg', '/static/imgs/Claude.svg', '/static/imgs/claude.svg'],
  google: ['/static/imgs/google.svg', '/static/imgs/gemini.svg', '/static/imgs/Gemini.svg'],
  gemini: ['/static/imgs/gemini.svg', '/static/imgs/Gemini.svg'],
  deepseek: ['/static/imgs/deepseek.svg', '/static/imgs/DeepSeek.svg'],
  qwen: ['/static/imgs/qwen.svg', '/static/imgs/Qwen.svg'],
  doubao: ['/static/imgs/doubao.svg', '/static/imgs/Doubao.svg'],
  glm: ['/static/imgs/glm.svg', '/static/imgs/GLM.svg'],
  minimax: ['/static/imgs/MiniMax.svg', '/static/imgs/minimax.svg'],
  azure: ['/static/imgs/azure.svg', '/static/imgs/Azure.svg'],
  moonshot: ['/static/imgs/moonshot.svg', '/static/imgs/Moonshot.svg'],
  kimi: ['/static/imgs/kimi.svg', '/static/imgs/Kimi.svg', '/static/imgs/moonshot.svg'],
};

const modelSpecificLogoCandidates = (modelName?: string): string[] => {
  const model = normalizeModel(modelName);
  if (!model) return [];
  if (model.includes('gpt')) return ['/static/imgs/openai.svg', '/static/imgs/OpenAI.svg'];
  if (model.includes('claude')) return ['/static/imgs/Claude.svg', '/static/imgs/claude.svg', '/static/imgs/anthropic.svg'];
  if (model.includes('gemini')) return ['/static/imgs/gemini.svg', '/static/imgs/Gemini.svg', '/static/imgs/google.svg'];
  if (model.includes('deepseek')) return ['/static/imgs/deepseek.svg', '/static/imgs/DeepSeek.svg'];
  if (model.includes('qwen')) return ['/static/imgs/qwen.svg', '/static/imgs/Qwen.svg'];
  if (model.includes('doubao')) return ['/static/imgs/doubao.svg', '/static/imgs/Doubao.svg'];
  if (model.includes('glm')) return ['/static/imgs/glm.svg', '/static/imgs/GLM.svg'];
  if (model.includes('minimax') || model.includes('abab')) return ['/static/imgs/MiniMax.svg', '/static/imgs/minimax.svg'];
  if (model.includes('kimi')) return ['/static/imgs/kimi.svg', '/static/imgs/Kimi.svg', '/static/imgs/moonshot.svg'];
  return [];
};

const resolveLogoCandidates = (option: LLMComboxOption): string[] => {
  const explicit = String(option.logoUrl || '').trim();
  const provider = normalizeProvider(option.provider);
  const providerCandidates = PROVIDER_LOGO_CANDIDATES[provider] || [];
  const modelCandidates = modelSpecificLogoCandidates(option.modelName);
  return [...new Set([explicit, ...modelCandidates, ...providerCandidates].map((entry) => normalizeImgPath(entry)).filter(Boolean))];
};

const getMetaBadgeClass = (meta?: string) => {
  const normalized = String(meta || '').trim().toLowerCase();
  if (normalized.includes('platform')) {
    return 'bg-blue-100 text-blue-700 border border-blue-200';
  }
  if (normalized.includes('custom')) {
    return 'bg-violet-100 text-violet-700 border border-violet-200';
  }
  return 'bg-gray-100 text-gray-600 border border-gray-200';
};

const buildInitials = (option: LLMComboxOption) => {
  const source = String(option.provider || option.modelName || option.label || '').trim();
  if (!source) return 'LL';
  const tokens = source.split(/[\s:/_-]+/).filter(Boolean);
  if (tokens.length >= 2) return `${tokens[0][0]}${tokens[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
};

export const LLMLogo: React.FC<{ option: LLMComboxOption; sizeClass?: string }> = ({ option, sizeClass = 'w-7 h-7' }) => {
  const candidates = useMemo(() => resolveLogoCandidates(option), [option]);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [candidates.join('|')]);
  const logoUrl = candidates[idx] || '';
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={option.provider || option.label}
        onError={() => {
          setIdx((prev) => prev + 1);
        }}
        className={`${sizeClass} rounded-full object-cover border border-gray-200 shrink-0 bg-white`}
      />
    );
  }
  const provider = normalizeProvider(option.provider);
  const colorClass = PROVIDER_COLOR_MAP[provider] || 'bg-gray-100 text-gray-700';
  return (
    <div className={`${sizeClass} rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0 ${colorClass}`}>
      {buildInitials(option)}
    </div>
  );
};

const LLMCombox: React.FC<LLMComboxProps> = ({
  options,
  value,
  onChange,
  mode = 'single',
  placeholder = '',
  className = '',
  disabled = false,
  allowCustom = false,
  onCustomSelect,
  showOptionLogo = true,
  showOptionMeta = true,
  customOptionLabelPrefix = '',
}) => {
  const languageContext = useContext(LanguageContext);
  const t = languageContext?.t || ((key: string) => key);
  const tr = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };
  const resolvedPlaceholder = placeholder || tr('settings.ai.combobox.selectModel', 'Select model...');
  const resolvedCustomOptionLabelPrefix = customOptionLabelPrefix || tr('settings.ai.combobox.usePrefix', 'Use');
  const searchPlaceholder = tr('settings.ai.combobox.searchModel', 'Search model...');
  const customValueLabel = tr('settings.ai.combobox.customValue', 'Custom Value');
  const noModelsFoundLabel = tr('settings.ai.combobox.noModelsFound', 'No models found');
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedValues = useMemo(
    () => (mode === 'multi' ? (Array.isArray(value) ? value : []) : [String(value || '')]),
    [mode, value]
  );

  const selectedOptions = useMemo(
    () => options.filter((opt) => selectedValues.includes(opt.value)),
    [options, selectedValues]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) =>
      [opt.label, opt.provider, opt.modelName, opt.meta]
        .map((entry) => String(entry || '').toLowerCase())
        .some((entry) => entry.includes(q))
    );
  }, [options, query]);
  const trimmedQuery = query.trim();
  const canCreateCustomOption = useMemo(() => {
    if (!allowCustom || !trimmedQuery) return false;
    return !options.some((opt) => {
      const valueText = String(opt.value || '').trim().toLowerCase();
      const labelText = String(opt.label || '').trim().toLowerCase();
      const providerText = String(opt.provider || '').trim().toLowerCase();
      const modelText = String(opt.modelName || '').trim().toLowerCase();
      const normalized = trimmedQuery.toLowerCase();
      return (
        valueText === normalized ||
        labelText === normalized ||
        providerText === normalized ||
        modelText === normalized
      );
    });
  }, [allowCustom, options, trimmedQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const onDocClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [isOpen]);

  const handleSingleSelect = (next: string) => {
    onChange(next);
    setIsOpen(false);
  };
  const handleCustomSelect = () => {
    if (!trimmedQuery) return;
    onCustomSelect?.(trimmedQuery);
    if (mode === 'single') {
      onChange(trimmedQuery);
      setIsOpen(false);
      return;
    }
    const current = Array.isArray(value) ? value : [];
    if (!current.includes(trimmedQuery)) {
      onChange([...current, trimmedQuery]);
    }
  };

  const handleMultiToggle = (next: string) => {
    const current = Array.isArray(value) ? value : [];
    if (current.includes(next)) {
      onChange(current.filter((entry) => entry !== next));
    } else {
      onChange([...current, next]);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => !prev);
        }}
        className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${
          disabled ? 'bg-gray-50 opacity-60 cursor-not-allowed' : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500'
        }`}
      >
        <div className="flex-1 min-w-0">
          {selectedOptions.length === 0 ? (
            mode === 'single' && String(value || '').trim() ? (
              <span className="text-sm text-gray-800 truncate">{String(value || '').trim()}</span>
            ) : (
              <span className="text-sm text-gray-400">{resolvedPlaceholder}</span>
            )
          ) : mode === 'multi' ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedOptions.map((option) => (
                <span
                  key={option.value}
                  className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-xs font-medium"
                >
                  {showOptionLogo ? <LLMLogo option={option} sizeClass="w-4 h-4" /> : null}
                  <span className="truncate max-w-[160px]">{option.label}</span>
                </span>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              {showOptionLogo ? <LLMLogo option={selectedOptions[0]} sizeClass="w-5 h-5" /> : null}
              <span className="text-sm text-gray-800 truncate">{selectedOptions[0].label}</span>
            </div>
          )}
        </div>
        <ChevronDown size={18} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && !disabled ? (
        <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-[360px] overflow-hidden animate-in fade-in slide-in-from-top-2">
          <div className="sticky top-0 bg-white border-b border-gray-200 p-2">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          </div>
          <div className="max-h-[300px] overflow-y-auto py-1">
            {canCreateCustomOption ? (
              <button
                type="button"
                onClick={handleCustomSelect}
                className="w-full px-3 py-2.5 text-left transition-colors flex items-center gap-3 border-b border-gray-100 hover:bg-gray-50 text-gray-700"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-gray-900 truncate">
                    {resolvedCustomOptionLabelPrefix} "{trimmedQuery}"
                  </div>
                  <div className="text-xs text-gray-500 truncate">{customValueLabel}</div>
                </div>
              </button>
            ) : null}
            {filteredOptions.length === 0 ? (
              <p className="text-sm text-gray-400 py-3 px-3 text-center">{noModelsFoundLabel}</p>
            ) : (
              filteredOptions.map((option) => {
                const isSelected = selectedValues.includes(option.value);
                const isDisabled = option.disabled === true;
                return (
                  <button
                    key={option.value}
                    type="button"
                    data-testid={`llm-combox-option-${String(option.value).replace(/[^a-zA-Z0-9_-]/g, '_')}`}
                    disabled={isDisabled}
                    onClick={() => {
                      if (isDisabled) return;
                      if (mode === 'multi') handleMultiToggle(option.value);
                      else handleSingleSelect(option.value);
                    }}
                    className={`w-full px-3 py-2.5 text-left transition-colors flex items-center gap-3 ${
                      isDisabled
                        ? 'bg-gray-50 text-gray-400 cursor-not-allowed opacity-60'
                        : isSelected
                          ? 'bg-blue-50 text-blue-700'
                          : 'hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    {mode === 'multi' ? (
                      <div className="w-4 h-4 flex items-center justify-center shrink-0">
                        {isSelected ? <CheckCircle size={16} className="text-blue-600" /> : null}
                      </div>
                    ) : null}
                    {showOptionLogo ? <LLMLogo option={option} /> : null}
                    <div className="min-w-0 flex-1">
                      <div className={`text-sm font-medium truncate ${isDisabled ? 'text-gray-400' : 'text-gray-900'}`}>{option.label}</div>
                      {showOptionMeta && option.meta ? (
                        <span className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${getMetaBadgeClass(option.meta)}`}>
                          {option.meta}
                        </span>
                      ) : null}
                    </div>
                    {mode === 'single' && isSelected ? <CheckCircle size={16} className="text-blue-600 shrink-0" /> : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default LLMCombox;
