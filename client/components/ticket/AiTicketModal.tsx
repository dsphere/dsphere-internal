import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { X, Sparkles, Loader2, CheckCircle, ChevronDown, Edit, Eye } from 'lucide-react';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { Customer, SalesMember } from '../../types';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import CustomerSelect from '../uicontrols/CustomerSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';

interface AiTicketModalProps {
    isOpen: boolean;
    onClose: () => void;
    onTicketCreated: () => Promise<void>;
}

interface ParsedTicketData {
    customerId: string;
    customerName: string;
    title: string;
    description: string;
    priority: 'Low' | 'Medium' | 'High' | 'Urgent';
    category: string;
    assignedTo: string;
    watcherIds: string[];
}

const normalizeMemberText = (value: string) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[()（）[\]【】<>《》"'`]/g, '')
    .replace(/\s+/g, ' ');

const compactMemberText = (value: string) => normalizeMemberText(value).replace(/[\s._-]+/g, '');

const buildMemberCandidates = (member: SalesMember) => {
    const emailPrefix = String(member.email || '').split('@')[0] || '';
    const rawCandidates = [
        member.name,
        member.email,
        emailPrefix,
        member.title,
        member.roleTitle,
        member.teamName,
        member.employeeNo
    ];

    return Array.from(new Set(
        rawCandidates
            .flatMap((item) => {
                const normalized = normalizeMemberText(String(item || ''));
                const compact = compactMemberText(String(item || ''));
                return [normalized, compact].filter(Boolean);
            })
    ));
};

const stripPersonNoise = (raw: string) => {
    let v = String(raw || '').trim();
    if (!v) return '';

    v = v.replace(/^@+/, '');
    v = v
        .replace(/^(?:负责人|处理人|经办人|跟进人|owner|assignee)\s*[:：]?\s*/i, '')
        .replace(/^(?:分配给|指派给|指派|交给|让|请|麻烦|assign(?:ed)?\s*to)\s*[:：]?\s*/i, '')
        .replace(/^(?:抄送|关注人|关注|cc|知会|通知|watcher(?:s)?|follower(?:s)?)\s*[:：]?\s*/i, '')
        .replace(/^由\s*/i, '')
        .trim();

    v = v.replace(/\s*(?:来)?(?:负责|处理|跟进|对接|推进|看一下|看看)\s*$/i, '').trim();
    return v;
};

const extractMentionCandidates = (rawValue: string) => {
    const text = String(rawValue || '').trim();
    if (!text) return [];

    const pieces = text
        .split(/[、,，;；/|]/)
        .map((part) => stripPersonNoise(part))
        .map((part) => part.trim())
        .filter(Boolean);

    const atMentions = Array.from(text.matchAll(/@([^\s、,，;；/|]+)/g))
        .map((match) => stripPersonNoise(String(match[1] || '')))
        .filter(Boolean);

    const roleMatches: string[] = [];
    const patterns: RegExp[] = [
        /(?:负责人|处理人|经办人|跟进人|owner|assignee)\s*[:：]?\s*@?([^\s、,，;；/|]+)/gi,
        /(?:分配给|指派给|指派|交给|让|assign(?:ed)?\s*to)\s*@?([^\s、,，;；/|]+)/gi,
        /由\s*@?([^\s、,，;；/|]+)\s*(?:负责|处理|跟进)/gi,
        /(?:抄送|关注人|关注|cc|知会|通知|watcher(?:s)?|follower(?:s)?)\s*[:：]?\s*@?([^\s、,，;；/|]+)/gi,
    ];
    patterns.forEach((re) => {
        for (const m of text.matchAll(re)) {
            const g = stripPersonNoise(String(m[1] || ''));
            if (g) roleMatches.push(g);
        }
    });

    return Array.from(new Set(
        [text, ...pieces, ...atMentions, ...roleMatches]
            .flatMap((item) => {
                const cleaned = stripPersonNoise(item);
                return [normalizeMemberText(cleaned), compactMemberText(cleaned)].filter(Boolean);
            })
            .filter(Boolean)
    ));
};

const findMemberByMention = (members: SalesMember[], rawName: string) => {
    const mentions = extractMentionCandidates(rawName);
    if (mentions.length === 0) return null;

    return members.find((member) => {
        const candidates = buildMemberCandidates(member);

        return mentions.some((mention) => candidates.some((candidate) => (
            candidate === mention
            || candidate.includes(mention)
            || mention.includes(candidate)
        )));
    }) || null;
};

const AiTicketModal: React.FC<AiTicketModalProps> = ({ isOpen, onClose, onTicketCreated }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [input, setInput] = useState('');
    const [isParsing, setIsParsing] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [error, setError] = useState('');
    const [parsedData, setParsedData] = useState<ParsedTicketData | null>(null);
    const [activeModel, setActiveModel] = useState<{ provider: string; modelName: string } | null>(null);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const modelSelectorRef = useRef<HTMLDivElement>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [showUsageRules, setShowUsageRules] = useState(false);

    const [availableModels, setAvailableModels] = useState<any[]>([]);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);

    const searchCustomersFn = React.useCallback(async (search: string): Promise<Customer[]> => {
        if (!search.trim()) return [];
        const res = await api.getCustomers({ search, limit: 50, page: 1 });
        const rows = Array.isArray((res as any)?.data) ? (res as any).data : [];
        return rows.map((c: any) => ({
            id: c.id,
            companyName: c.companyName ?? c.company_name ?? '',
            shortName: c.shortName ?? c.short_name ?? null,
            logo: c.logo,
            industry: c.industry || '',
            status: c.status,
            addresses: c.addresses || [],
            website: c.website || '',
            contacts: c.contacts || [],
            interactions: c.interactions || [],
            followingSalesMember: c.followingSalesMember || '',
            tags: c.tags || []
        }));
    }, []);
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
            loadModels();
        }
    }, [isOpen]);

    const loadModels = async () => {
        try {
            const [active, allConfigs, simpleMembers] = await Promise.all([
                api.getActiveAiModel().catch(() => null),
                api.getAiConfigs().catch(() => []),
                api.getMemberSimpleDirectory().catch(() => []),
            ]);

            const usableModels = Array.isArray(allConfigs)
                ? allConfigs
                    .filter((m: any) => m.hasKey)
                    .map((m: any) => ({
                        provider: m.provider,
                        modelName: m.model_name || m.modelName || m.provider,
                        hasKey: true,
                    }))
                : [];

            if (active) {
                setActiveModel(active);
            } else if (usableModels.length > 0) {
                setActiveModel({
                    provider: usableModels[0].provider,
                    modelName: usableModels[0].modelName,
                });
            }
            setAvailableModels(usableModels);
            const sm = Array.isArray(simpleMembers) ? simpleMembers : [];
            setMembers(
                sm.map((m: any) => ({
                    id: m.id,
                    name: m.name || '',
                    email: '',
                    role: LOGGED_IN_USER_ROLE_NAME,
                    roles: [LOGGED_IN_USER_ROLE_NAME],
                    activeClients: 0,
                    totalRevenue: 0,
                    avatarUrl: m.avatarUrl || undefined,
                    roleTitle: undefined,
                    teamName: m.team || undefined
                }))
            );
        } catch (e) {
            console.error('Failed to load AI models', e);
            setError(t('ticket.ai.error.noModel'));
        }
    };

    if (!isOpen) return null;

    const handleParse = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!hasInputContent || !activeModel) return;

        setIsParsing(true);
        setError('');
        setParsedData(null);

        try {
            // Call AI to parse the input (NOT create the ticket yet)
            const messages = [
                {
                    role: 'system',
                    content: `You are a CRM assistant that parses customer issue descriptions. 

When the user describes an issue, you should:
1. Customer identification:
   - If the text mentions a company name, customer name, or short name (alias), use the 'search_customers' tool to find the customer.
   - If NO customer is mentioned, or the search returns nothing, set customer_id to null and customer_name to "".
   - Do NOT return an error when the customer is missing — the user can select it manually.
2. Extract: title (brief summary), description (detailed), priority (Low/Medium/High/Urgent), category (Technical/Billing/Feature Request/Other)
3. Assignee parsing (assigned_to_name):
   - If the user explicitly mentions a person as the assignee/owner/负责人/处理人, extract that person.
   - Supported phrasings include (not exhaustive): "分配给X", "指派给X", "负责人是X", "由X负责", "交给X处理", "让X跟进", "assign to X", "owner: X", "assignee: X".
   - Return ONLY the person token(s), not the prefix words. Keep @mentions / English names / email-style identifiers if present.
4. Watchers parsing (watcher_names):
   - If the user explicitly mentions watchers/cc/关注人/抄送人, extract those people.
   - Supported phrasings include: "关注人：A,B", "抄送A、B", "CC A", "知会A", "通知A、B", "add watchers A,B".
   - Return ONLY the person token(s), not the prefix words. Keep @mentions / English names / email-style identifiers if present.
5. If the text contains both assignee and watchers, keep them separated correctly.
6. ALWAYS respond in JSON format with this structure (never return an error object):
{
  "customer_id": <number or null>,
  "customer_name": "<name or empty string>",
  "title": "<brief title in Simplified Chinese>",
  "description": "<detailed description in Simplified Chinese>",
  "priority": "<Low|Medium|High|Urgent>",
  "category": "<category>",
  "assigned_to_name": "<member name or empty string>",
  "watcher_names": ["<member name 1>", "<member name 2>"]
}

IMPORTANT: Always generate the 'title' and 'description' in Simplified Chinese (zh-CN), regardless of the input language.
Only extract assigned_to_name or watcher_names when the user clearly mentions people. Do not invent names.
Keep @mentions, English names, Feishu-style nicknames, and email-style identifiers if they appear in the user text.

Examples:
- "Acme 登录超时，分配给@张三处理，抄送李四、王五" -> customer_name="Acme", assigned_to_name="@张三", watcher_names=["李四","王五"]
- "负责人是 Alice，关注人：bob@example.com" -> customer_id=null, customer_name="", assigned_to_name="Alice", watcher_names=["bob@example.com"]
- "codex 代码审查收费，交给张三处理" -> customer_id=null, customer_name="", assigned_to_name="张三"

Do NOT create the ticket yet - only parse and return the JSON.`
                },
                {
                    role: 'user',
                    content: input
                }
            ];

            const result = await api.sendAiChat(activeModel.provider, messages);
            const responseContent = result.content || '';

            // Try to extract JSON from the response
            const jsonMatch = responseContent.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);

                if (parsed.error && !parsed.title) {
                    setError(parsed.error);
                } else {
                    const assignedMember = findMemberByMention(members, parsed.assigned_to_name || '');
                    const watcherIds: string[] = Array.isArray(parsed.watcher_names)
                        ? Array.from(new Set(
                            parsed.watcher_names
                                .map((name: string) => findMemberByMention(members, name))
                                .filter(Boolean)
                                .map((member) => String((member as SalesMember).id))
                        ))
                        : [];

                    setParsedData({
                        customerId: parsed.customer_id?.toString() || '',
                        customerName: parsed.customer_name || '',
                        title: parsed.title || '',
                        description: mergeDescriptionWithPastedImages(parsed.description || ''),
                        priority: parsed.priority || 'Medium',
                        category: parsed.category || '',
                        assignedTo: assignedMember ? String(assignedMember.id) : '',
                        watcherIds
                    });
                }
            } else {
                setError(t('ticket.ai.error.parseFailed'));
            }

        } catch (err: any) {
            console.error('AI Parsing Error:', err);
            setError(err.message || t('ticket.ai.error.processFailed'));
        } finally {
            setIsParsing(false);
        }
    };

    const handleCreateTicket = async () => {
        if (!parsedData || !user) return;

        setIsCreating(true);
        setError('');

        const customerIdTrim = String(parsedData.customerId || '').trim();
        if (!customerIdTrim || !/^\d+$/.test(customerIdTrim)) {
            setError(t('ticket.ai.error.customerRequired') || '请先确认客户（AI 需解析出有效客户）后再创建工单。');
            setIsCreating(false);
            return;
        }

        try {
            await api.createTicket({
                customerId: customerIdTrim,
                title: parsedData.title,
                description: parsedData.description,
                priority: parsedData.priority,
                category: parsedData.category,
                assignedTo: parsedData.assignedTo || undefined,
                watcherIds: parsedData.watcherIds,
                createdBy: user.id
            });
            reportUsage('TICKETS', 'create');
            // Success! Refresh and close
            await onTicketCreated();
            handleClose();
        } catch (err: any) {
            console.error('Ticket Creation Error:', err);
            const status = err?.status;
            const apiMsg = String(err?.data?.error || err?.message || '');
            if (status === 400 && /customerid/i.test(apiMsg)) {
                setError(t('ticket.ai.error.customerRequired'));
            } else if (/prisma|argument\s+[`'"]?\w+[`'"]?\s+is missing/i.test(apiMsg)) {
                setError(t('ticket.ai.error.createFailedGeneric') || t('ticket.ai.error.createFailed'));
            } else {
                setError(apiMsg && apiMsg.length < 200 ? apiMsg : t('ticket.ai.error.createFailed'));
            }
        } finally {
            setIsCreating(false);
        }
    };

    const handleClose = () => {
        setInput('');
        setError('');
        setParsedData(null);
        setIsEditing(false);
        setShowUsageRules(false);
        onClose();
    };

    return (
        <>
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black bg-opacity-50 z-40 animate-fade-in"
                onClick={handleClose}
            />

            {/* Modal */}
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
                                                {t('ticket.ai.title')}
                                                <span className="px-2 py-0.5 bg-gradient-to-r from-purple-100 to-blue-100 text-blue-700 rounded-full text-[10px] font-bold uppercase tracking-wider border border-blue-200/50 shadow-sm">
                                                    {activeModel.provider}
                                                </span>
                                                <ChevronDown size={14} className={`text-gray-400 transition-transform duration-200 ${showModelSelector ? 'rotate-180' : ''}`} />
                                            </h2>
                                            <p className="text-sm text-gray-600 flex items-center gap-1 mt-0.5">
                                                <span className="opacity-75">{t('ticket.ai.poweredBy') || 'Powered by'}</span>
                                                <span className="font-medium text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-blue-600">
                                                    {activeModel.modelName || activeModel.provider}
                                                </span>
                                            </p>
                                        </button>

                                        {showModelSelector && (
                                            <div className="absolute top-full left-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-50 animate-fade-in ring-1 ring-black/5">
                                                <div className="px-4 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-50 mb-1">
                                                    {t('ticket.ai.selectModel') || 'Select AI Model'}
                                                </div>
                                                {availableModels.map((model) => (
                                                    <button
                                                        key={`${model.provider}::${model.modelName || ''}`}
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
                                        <h2 className="text-xl font-bold text-gray-900">{t('ticket.ai.title')}</h2>
                                        <p className="text-sm text-gray-600">
                                            {activeModel ? `Powered by ${activeModel.modelName || activeModel.provider}` : t('ticket.ai.subtitle')}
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
                        {/* Step 1: Input */}
                        {!parsedData && (
                            <form onSubmit={handleParse} className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('ticket.ai.inputLabel')}
                                    </label>
                                    <RichTextEditor
                                        value={input}
                                        onChange={setInput}
                                        placeholder={t('ticket.ai.placeholder')}
                                        className="min-h-[180px]"
                                        readOnly={isParsing}
                                    />
                                    <div className="mt-3 rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-4">
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <p className="text-sm font-semibold text-gray-800">
                                                    {t('ticket.ai.rules.title')}
                                                </p>
                                                <p className="mt-1 text-xs text-gray-600">
                                                    {t('ticket.ai.hint')}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setShowUsageRules((prev) => !prev)}
                                                className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white/80 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-white"
                                            >
                                                {t(showUsageRules ? 'ticket.ai.rules.collapse' : 'ticket.ai.rules.expand')}
                                                <ChevronDown size={14} className={`transition-transform ${showUsageRules ? 'rotate-180' : ''}`} />
                                            </button>
                                        </div>
                                        {showUsageRules && (
                                            <div className="mt-3 space-y-2 text-xs text-gray-700">
                                                <div className="rounded-lg bg-white/80 px-3 py-2">
                                                    <span className="font-semibold text-gray-900">{t('ticket.ai.rules.required')}:</span> {t('ticket.ai.rules.requiredValue')}
                                                </div>
                                                <div className="rounded-lg bg-white/80 px-3 py-2">
                                                    <span className="font-semibold text-gray-900">{t('ticket.ai.rules.recommended')}:</span> {t('ticket.ai.rules.recommendedValue')}
                                                </div>
                                                <div className="rounded-lg bg-white/80 px-3 py-2">
                                                    <span className="font-semibold text-gray-900">{t('ticket.ai.rules.images')}:</span> {t('ticket.ai.rules.imagesValue')}
                                                </div>
                                                <div className="rounded-lg border border-dashed border-blue-200 bg-blue-50/70 px-3 py-2 text-gray-700">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <span><span className="font-semibold text-gray-900">{t('ticket.ai.rules.example')}:</span> {t('ticket.ai.rules.exampleValue')}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setInput(t('ticket.ai.rules.exampleValue'))}
                                                            className="shrink-0 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                                                        >
                                                            {t('ticket.ai.rules.useExample')}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Error Message */}
                                {error && (
                                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                                        <p className="text-sm text-red-700">{error}</p>
                                    </div>
                                )}

                                {/* Parse Button */}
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
                                                {t('ticket.ai.parsing')}
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles size={18} />
                                                {t('ticket.ai.parse')}
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        )}

                        {/* Step 2: Review Parsed Data */}
                        {parsedData && (
                            <div className="space-y-4">
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2 text-green-600">
                                        <CheckCircle size={20} />
                                        <span className="font-semibold">{t('ticket.ai.parsed')}</span>
                                    </div>
                                    {!isEditing && (
                                        <button
                                            onClick={() => setIsEditing(true)}
                                            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                                        >
                                            <Edit size={16} />
                                            {t('common.edit')}
                                        </button>
                                    )}
                                </div>

                                <div className="space-y-4">
                                    {/* Customer — always editable so users can fix AI misses without re-parse */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('ticket.ai.label.customer')}</label>
                                        <CustomerSelect
                                            customers={customers}
                                            value={parsedData.customerId || ''}
                                            onChange={(v) => {
                                                const id = String(Array.isArray(v) ? v[0] : v);
                                                const cust = customers.find((c) => String(c.id) === id);
                                                setParsedData({
                                                    ...parsedData,
                                                    customerId: id,
                                                    customerName: cust
                                                        ? String(cust.shortName || cust.companyName || '').trim() || parsedData.customerName
                                                        : parsedData.customerName,
                                                });
                                            }}
                                            disabled={isCreating}
                                            placeholder="搜索客户..."
                                            className="w-full"
                                            searchFn={searchCustomersFn}
                                        />
                                        {parsedData.customerName ? (
                                            <p className="mt-1 text-xs text-gray-500">
                                                {t('ticket.ai.hint.customerFromAi') || 'AI matched name:'} {parsedData.customerName}
                                            </p>
                                        ) : !parsedData.customerId && (
                                            <p className="mt-1 text-xs text-amber-600">
                                                {t('ticket.ai.hint.customerNotDetected') || 'AI 未识别到客户，请手动选择'}
                                            </p>
                                        )}
                                    </div>

                                    {/* Title */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('ticket.ai.label.title')}</label>
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={parsedData.title}
                                                onChange={(e) => setParsedData({ ...parsedData, title: e.target.value })}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                                placeholder={t('ticket.ai.placeholderTitle') || 'Ticket title'}
                                            />
                                        ) : (
                                            <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg">{parsedData.title}</p>
                                        )}
                                    </div>

                                    {/* Description */}
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('ticket.ai.label.description')}</label>
                                        {isEditing ? (
                                            <textarea
                                                value={parsedData.description}
                                                onChange={(e) => setParsedData({ ...parsedData, description: e.target.value })}
                                                rows={4}
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none resize-none"
                                                placeholder={t('ticket.ai.placeholderDescription') || 'Ticket description'}
                                            />
                                        ) : (
                                            <p className="text-gray-700 text-sm px-3 py-2 bg-gray-50 rounded-lg whitespace-pre-wrap">{parsedData.description}</p>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        {/* Priority */}
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('ticket.ai.label.priority')}</label>
                                            {isEditing ? (
                                                <select
                                                    value={parsedData.priority}
                                                    onChange={(e) => setParsedData({ ...parsedData, priority: e.target.value as any })}
                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                                >
                                                    <option value="Low">{t('ticket.priority.low') || 'Low'}</option>
                                                    <option value="Medium">{t('ticket.priority.medium') || 'Medium'}</option>
                                                    <option value="High">{t('ticket.priority.high') || 'High'}</option>
                                                    <option value="Urgent">{t('ticket.priority.urgent') || 'Urgent'}</option>
                                                </select>
                                            ) : (
                                                <div className="px-3 py-2 bg-gray-50 rounded-lg">
                                                    <span className={`inline-block px-2 py-1 rounded text-xs font-medium ${parsedData.priority === 'Urgent' ? 'bg-red-100 text-red-700' :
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
                                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('ticket.ai.label.category')}</label>
                                            {isEditing ? (
                                                <input
                                                    type="text"
                                                    value={parsedData.category}
                                                    onChange={(e) => setParsedData({ ...parsedData, category: e.target.value })}
                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
                                                    placeholder={t('ticket.ai.placeholderCategory') || 'Category'}
                                                />
                                            ) : (
                                                <p className="text-gray-900 px-3 py-2 bg-gray-50 rounded-lg">{parsedData.category}</p>
                                            )}
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('ticket.form.assignedTo')}</label>
                                        <MemberSingleSelect
                                            members={members}
                                            selectedId={parsedData.assignedTo || null}
                                            onChange={(id) => setParsedData({ ...parsedData, assignedTo: id ? String(id) : '' })}
                                            placeholder={t('ticket.form.selectAssignee')}
                                            allowClear={true}
                                            disabled={isCreating}
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5">
                                            <Eye size={14} /> {t('ticket.watchers.label')}
                                        </label>
                                        <MemberMultiSelect
                                            members={members}
                                            selectedIds={parsedData.watcherIds}
                                            onChange={(ids) => setParsedData({ ...parsedData, watcherIds: ids.map((id) => String(id)) })}
                                            placeholder={t('ticket.watchers.placeholder')}
                                            disabled={isCreating}
                                        />
                                    </div>
                                </div>

                                {/* Error Message */}
                                {error && (
                                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                                        <p className="text-sm text-red-700">{error}</p>
                                    </div>
                                )}

                                {/* Action Buttons */}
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
                                        onClick={handleCreateTicket}
                                        disabled={isCreating}
                                        className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isCreating ? (
                                            <>
                                                <Loader2 className="animate-spin" size={18} />
                                                {t('ticket.ai.creating')}
                                            </>
                                        ) : (
                                            <>
                                                <CheckCircle size={18} />
                                                {t('ticket.ai.createTicket')}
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

export default AiTicketModal;
