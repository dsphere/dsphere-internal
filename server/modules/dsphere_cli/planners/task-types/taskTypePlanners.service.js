import * as skillMarketplaceService from '../../../skill_marketplace/skillMarketplace.service.js';
import { suggestWebExtractCommands } from '../../webcli/webCliPlannerHeuristics.js';
import {
    callAiModel,
    getActiveAiModel,
    getAiModelForModule,
    getModuleAssignmentRawValue,
    parseModuleAssignmentStoredValue
} from '../../../../utils/aiModelHelper.js';
import { requireTenantId } from '../../../../utils/tenantScope.js';
import * as vibeCodingService from '../../vibe/dspherecli.vibeCoding.service.js';
import { parseJsonSafe, toNullableInt, parseJsonObjectFromText } from '../../shared/dspherecli.shared.js';

const VIBE_IDE_LABEL = {
    cursor: 'Cursor',
    qoder: 'Qoder',
    claude_code: 'Claude Code',
    trae: 'Trae',
    antigravity: 'Antigravity',
    codex: 'Codex',
    openclaw: 'OpenClaw',
    opencode: 'OpenCode',
    hermes: 'Hermes',
    gemini: 'Gemini',
    pi: 'Pi'
};

/**
 * ai_module_model_assignments.{endpointKey} -> dsphere_cli_default -> first active model fallback.
 * @param {string} endpointModuleKey
 * @param {string} tenantId - Required tenant context
 */
const resolveDsphereCliPlannerModel = async (endpointModuleKey, tenantId) => {
    const viaDefault = async () => {
        const { model } = await getAiModelForModule(
            'dsphere_cli_default',
            () => getActiveAiModel('dsphere_cli', tenantId),
            'dsphere_cli',
            tenantId
        );
        return model;
    };
    const { model } = await getAiModelForModule(endpointModuleKey, viaDefault, 'dsphere_cli', tenantId);
    return model;
};

const isNoActiveCliPlannerModelError = (err) => {
    const msg = String(err?.message || err || '').toLowerCase();
    return err?.code === 'NO_ACTIVE_AI_MODELS'
        || msg.includes('no active ai model');
};

const truncateUtf8StringToMaxBytes = (str, maxBytes) => {
    const s = String(str ?? '');
    const enc = new TextEncoder();
    const fullLen = enc.encode(s).length;
    if (fullLen <= maxBytes) {
        return { text: s, truncated: false, byteLength: fullLen };
    }
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (enc.encode(s.slice(0, mid)).length <= maxBytes) lo = mid;
        else hi = mid - 1;
    }
    const text = s.slice(0, lo);
    return { text, truncated: true, byteLength: enc.encode(text).length };
};

const normalizeSkillTokens = (value) => String(value || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2);

const keywordScoreForSkill = (goal, candidate) => {
    const goalTokens = normalizeSkillTokens(goal);
    if (goalTokens.length <= 0) return 0;
    const haystack = [
        candidate?.name,
        candidate?.description,
        ...(Array.isArray(candidate?.tags) ? candidate.tags : []),
        ...(Array.isArray(candidate?.skillIds) ? candidate.skillIds : [])
    ].join(' ').toLowerCase();
    let score = 0;
    for (const token of goalTokens) {
        if (haystack.includes(token)) score += 1;
    }
    return score;
};

const fallbackRankedSkillMatches = ({ goal, candidates, limit = 3 }) => {
    return [...candidates]
        .map((candidate) => {
            const score = keywordScoreForSkill(goal, candidate);
            return {
                skillRecordId: String(candidate.skillRecordId),
                name: String(candidate.name || '').trim(),
                selectedSkillIds: Array.isArray(candidate.skillIds) ? candidate.skillIds.slice(0, 5) : [],
                score,
                reason: score > 0 ? 'Matched by keyword overlap in skill metadata.' : 'Fallback relevance ranking.',
                source: 'fallback'
            };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(1, Number(limit) || 3));
};

export const matchCliSkillsForGoalByTaskType = async (payload = {}, fallbackUserId = null, tenantId) => {
    const tid = requireTenantId(tenantId, 'matchCliSkillsForGoalByTaskType');
    const goal = String(payload?.goal || payload?.commandText || '').trim();
    if (!goal) throw new Error('goal is required');
    // userId still tracked for audit, but not used for skill scoping (tenant-wide discovery)
    const _userId = toNullableInt(payload?.userId || fallbackUserId);
    const limit = Math.max(1, Math.min(3, Number(payload?.limit) || 3));
    // Use tenant-scoped candidates instead of user-scoped to discover any skill in the tenant
    const candidates = await skillMarketplaceService.getRuntimeSkillCandidatesForTenant(tid);
    if (!Array.isArray(candidates) || candidates.length <= 0) {
        return {
            aiWorker: null,
            matches: [],
            consideredCount: 0,
            requiresConfirmation: true
        };
    }
    const selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_skill_match', tid);
    if (!selectedModel) {
        return {
            aiWorker: null,
            matches: fallbackRankedSkillMatches({ goal, candidates, limit }),
            consideredCount: candidates.length,
            requiresConfirmation: true
        };
    }
    const compactCandidates = candidates.map((candidate, index) => ({
        candidateId: String(index + 1),
        skillRecordId: String(candidate.skillRecordId),
        name: String(candidate.name || '').trim(),
        description: String(candidate.description || '').trim(),
        tags: Array.isArray(candidate.tags) ? candidate.tags : [],
        skillIds: Array.isArray(candidate.skillIds) ? candidate.skillIds : []
    }));
    const messages = [
        {
            role: 'system',
            content: [
                'You rank installed DSphere browser skills for a user goal.',
                'Return strict JSON with one key: matches.',
                'matches must be array of up to 3 items:',
                '{candidateId:string, score:number, reason:string}',
                'Rules:',
                '- Prefer semantic intent alignment over keyword-only matches.',
                '- score range 0-1, higher is better.',
                '- Never include markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                goal,
                candidates: compactCandidates
            })
        }
    ];
    try {
        const aiText = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 1200,
            _meta: { operation: 'match_cli_skills_for_goal' }
        });
        const parsed = parseJsonSafe(aiText) || {};
        const matchesRaw = Array.isArray(parsed?.matches) ? parsed.matches : [];
        const byCandidateId = new Map(compactCandidates.map((item) => [item.candidateId, item]));
        const ranked = matchesRaw
            .map((item) => {
                const candidateId = String(item?.candidateId || '').trim();
                const candidate = byCandidateId.get(candidateId);
                if (!candidate) return null;
                return {
                    skillRecordId: candidate.skillRecordId,
                    name: candidate.name,
                    selectedSkillIds: candidate.skillIds.slice(0, 5),
                    score: Math.max(0, Math.min(1, Number(item?.score) || 0)),
                    reason: String(item?.reason || '').trim() || 'Semantic relevance match.',
                    source: 'llm'
                };
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
        const matches = ranked.length > 0 ? ranked : fallbackRankedSkillMatches({ goal, candidates, limit });
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            matches,
            consideredCount: candidates.length,
            requiresConfirmation: true
        };
    } catch {
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            matches: fallbackRankedSkillMatches({ goal, candidates, limit }),
            consideredCount: candidates.length,
            requiresConfirmation: true
        };
    }
};

export const createCliSkillPackageByTaskType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'createCliSkillPackageByTaskType');
    const name = String(payload?.name || '').trim();
    const description = String(payload?.description || '').trim();
    if (!name) throw new Error('name is required');
    if (!description) throw new Error('description is required');
    const selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_skill_match', tid);
    const messages = [
        {
            role: 'system',
            content: [
                'Generate a DSphere skill package spec.',
                'Return strict JSON only with keys: name, description, version, tags, skillIds, skillMarkdown.',
                'Do not include markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({ name, description })
        }
    ];
    const aiText = await callAiModel(selectedModel, messages, {
        temperature: 0.2,
        max_tokens: 1800,
        _meta: { operation: 'create_cli_skill_package' }
    });
    const parsed = parseJsonObjectFromText(aiText) || {};
    const skillName = String(parsed?.name || name).trim() || name;
    const skillDescription = String(parsed?.description || description).trim() || description;
    const version = String(parsed?.version || '1.0.0').trim() || '1.0.0';
    const tags = Array.isArray(parsed?.tags) ? parsed.tags.map((item) => String(item || '').trim()).filter(Boolean) : [];
    const skillIds = Array.isArray(parsed?.skillIds) ? parsed.skillIds.map((item) => String(item || '').trim()).filter(Boolean) : [];
    const skillMarkdown = String(parsed?.skillMarkdown || '').trim();
    if (!skillMarkdown) throw new Error('Skill matcher model returned empty skillMarkdown');
    return {
        aiWorker: {
            provider: String(selectedModel?.provider || '').trim() || null,
            modelName: String(selectedModel?.modelName || '').trim() || null
        },
        skillPackage: {
            name: skillName,
            description: skillDescription,
            version,
            tags,
            skillIds,
            skillMarkdown
        }
    };
};

export const classifyCliAutomationTaskByType = async (payload = {}) => {
    const commandText = String(payload?.commandText || payload?.goal || '').trim();
    if (!commandText) {
        return {
            primaryRoute: 'computer',
            runtimeScope: 'mixed',
            interactionMode: 'mixed',
            appScope: 'single_app',
            confidence: 0.5,
            reasons: ['empty_text']
        };
    }
    const browserSignals = [
        /\bhttps?:\/\//i,
        /\bwww\./i,
        /\b(browser|website|web page|url|tab|navigate)\b/i
    ].reduce((acc, p) => acc + (p.test(commandText) ? 1 : 0), 0);
    const nativeSignals = [
        /\b(local app|desktop app|application|native app)\b/i,
        /\b(open|launch|start)\s+[a-z0-9][a-z0-9 ._-]{1,50}\b/i,
        /\b(mouse|keyboard|hotkey|key press|notepad|calculator)\b/i
    ].reduce((acc, p) => acc + (p.test(commandText) ? 1 : 0), 0);
    const clickSignals = [/\b(click|tap|select|scroll)\b/i].reduce((acc, p) => acc + (p.test(commandText) ? 1 : 0), 0);
    const textSignals = [/\b(type|write|input|extract|content)\b/i].reduce((acc, p) => acc + (p.test(commandText) ? 1 : 0), 0);
    const runtimeScope = browserSignals > 0 && nativeSignals > 0
        ? 'mixed'
        : (browserSignals > 0 ? 'browser' : 'native');
    const interactionMode = clickSignals > 0 && textSignals > 0
        ? 'mixed'
        : (textSignals > 0 ? 'text_content' : (clickSignals > 0 ? 'click_through' : 'mixed'));
    const appScope = /\b(then switch to|in another app|between apps|across apps)\b/i.test(commandText) || runtimeScope === 'mixed'
        ? 'multi_app'
        : 'single_app';
    const primaryRoute = browserSignals > nativeSignals ? 'browser' : 'computer';
    const confidence = Math.max(0.52, Math.min(0.96, 0.56 + ((browserSignals + nativeSignals + clickSignals + textSignals) * 0.06)));
    const reasons = [
        browserSignals > 0 ? `browser_signals:${browserSignals}` : '',
        nativeSignals > 0 ? `native_signals:${nativeSignals}` : '',
        clickSignals > 0 ? `click_signals:${clickSignals}` : '',
        textSignals > 0 ? `text_signals:${textSignals}` : '',
        appScope === 'multi_app' ? 'multi_app_signals' : ''
    ].filter(Boolean);
    return {
        primaryRoute,
        runtimeScope,
        interactionMode,
        appScope,
        confidence: Number(confidence.toFixed(2)),
        reasons
    };
};

const normalizeCrawlStrategyValue = (value) => {
    const raw = String(value || '').trim().toLowerCase();
    return raw === 'url-listing' || raw === 'listing-extract' || raw === 'detail-crawl'
        ? raw
        : '';
};

const normalizeCrawlSchemaForPlanner = (schema = {}) => {
    const fields = Array.isArray(schema?.fields)
        ? schema.fields
            .map((field) => ({
                name: String(field?.name || '').trim(),
                required: field?.required === true
                    || String(field?.required || '').trim().toLowerCase() === 'true',
                type: String(field?.type || '').trim()
            }))
            .filter((field) => field.name)
            .slice(0, 64)
        : [];
    const requiredFields = Array.isArray(schema?.requiredFields)
        ? schema.requiredFields.map((field) => String(field || '').trim()).filter(Boolean).slice(0, 64)
        : [];
    return { fields, requiredFields };
};

/** Web crawl depth: CLI sends compiled listing markdown (same content as crawl archive `listing/listing.compiled.md`). Model from Technical Center `dsphere_cli_crawl_strategy` (fallback: `dsphere_cli_default`, then first active model). */
export const planCrawlStrategyByType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planCrawlStrategyByType');
    const goal = String(payload?.goal || '').trim();
    if (!goal) throw new Error('goal is required');
    const startUrl = String(payload?.startUrl || '').trim();
    const discoveredUrlCount = Math.max(0, Math.floor(Number(payload?.discoveredUrlCount) || 0));
    const sampleUrls = Array.isArray(payload?.sampleUrls)
        ? payload.sampleUrls.map((url) => String(url || '').trim()).filter(Boolean).slice(0, 12)
        : [];
    const extractionSchema = normalizeCrawlSchemaForPlanner(payload?.extractionSchema || {});
    const listingMarkdownRaw = String(payload?.listingMarkdown || '').trim();
    const listingMarkdown = truncateUtf8StringToMaxBytes(listingMarkdownRaw, 24_000);

    let selectedModel = null;
    try {
        selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_crawl_strategy', tid);
    } catch (err) {
        if (isNoActiveCliPlannerModelError(err)) {
            return {
                aiWorker: null,
                strategy: null,
                confidence: 0,
                reason: 'No active AI model is configured for crawl strategy planning.',
                signals: []
            };
        }
        throw err;
    }

    const messages = [
        {
            role: 'system',
            content: [
                'You decide whether a DSphere web extraction job should stop at the first listing page or crawl discovered detail URLs.',
                'Return strict JSON only with keys: strategy, confidence, reason, signals.',
                'strategy must be one of: "listing-extract", "detail-crawl", "url-listing".',
                'confidence must be a number between 0 and 1.',
                'reason must be one short sentence.',
                'signals must be an array of short strings.',
                'Rules:',
                '- Choose "url-listing" only when the user explicitly wants URLs, links, or pages themselves as output.',
                '- Choose "listing-extract" when the listing page already appears to contain the requested fields in repeated rows, cards, or a table.',
                '- Choose "detail-crawl" when the requested fields are more likely to live on individual profile/detail pages.',
                '- Prefer "detail-crawl" when the schema is rich, contact-heavy, profile-heavy, or long-form.',
                '- Prefer "detail-crawl" when the listing content mostly looks like summaries with detail links.',
                '- Prefer "listing-extract" when the visible listing content already exposes most requested fields.',
                '- If uncertain for a rich schema, prefer "detail-crawl".',
                '- Never return markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                goal,
                startUrl,
                discoveredUrlCount,
                sampleUrls,
                extractionSchema,
                listingMarkdown: listingMarkdown.text,
                listingMarkdownTruncated: listingMarkdown.truncated,
                listingMarkdownUtf8Bytes: listingMarkdown.byteLength
            })
        }
    ];

    try {
        const aiResponse = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 900,
            _meta: { operation: 'plan_crawl_strategy' }
        });
        const parsed = parseJsonObjectFromText(aiResponse) || {};
        const strategy = normalizeCrawlStrategyValue(parsed?.strategy);
        if (!strategy) throw new Error('AI response strategy is invalid');
        const confidenceRaw = Number(parsed?.confidence);
        const confidence = Number.isFinite(confidenceRaw)
            ? Math.max(0, Math.min(1, confidenceRaw))
            : 0;
        const signals = Array.isArray(parsed?.signals)
            ? parsed.signals.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 8)
            : [];
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            strategy,
            confidence,
            reason: String(parsed?.reason || '').trim() || 'AI crawl strategy decision.',
            signals
        };
    } catch (error) {
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            strategy: null,
            confidence: 0,
            reason: `AI crawl strategy request failed: ${String(error?.message || 'unknown error')}`,
            signals: []
        };
    }
};

export const planUnknownCliCommandByType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planUnknownCliCommandByType');
    const commandText = String(payload?.commandText || '').trim();
    if (!commandText) {
        throw new Error('commandText is required');
    }
    const cliHelpCatalog = String(payload?.cliHelpCatalog || '').trim();
    const imageInput = payload?.imageInput && typeof payload.imageInput === 'object'
        ? payload.imageInput
        : null;
    const automationProfile = payload?.automationProfile && typeof payload.automationProfile === 'object'
        ? payload.automationProfile
        : null;
    const imageBase64 = String(imageInput?.dataBase64 || '').trim();
    const plannerScope = String(payload?.cliPlannerScope || '').trim().toLowerCase();
    const endpointModuleKey = plannerScope === 'computer'
        ? 'dsphere_cli_computer_task_plan'
        : 'dsphere_cli_unknown_command_plan';
    let selectedModel = null;
    try {
        selectedModel = await resolveDsphereCliPlannerModel(endpointModuleKey, tid);
    } catch (err) {
        if (isNoActiveCliPlannerModelError(err)) {
            return {
                aiWorker: null,
                answer: '',
                reasoning: 'No active AI model is configured.',
                planningConversation: 'Activate at least one AI model, then retry the command.',
                suggestedCommands: []
            };
        }
        throw err;
    }
    const imageMimeType = String(imageInput?.mimeType || 'image/png').trim() || 'image/png';
    const plannerUserPayload = {
        commandText,
        automationProfile,
        ...(cliHelpCatalog ? { cliHelpCatalog } : {})
    };
    const userContent = imageBase64
        ? [
            {
                type: 'text',
                text: JSON.stringify(plannerUserPayload)
            },
            {
                type: 'image_url',
                image_url: {
                    url: `data:${imageMimeType};base64,${imageBase64}`
                }
            }
        ]
        : JSON.stringify(plannerUserPayload);
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere CLI command assistant.',
                'The user entered an unknown or non-matching command line.',
                'The user message JSON may include cliHelpCatalog: authoritative plain-text listing of registered commands, automation agents (browser, browser-extension, computer, terminal, file), common flags, and examples.',
                'Use cliHelpCatalog when present to map intent to real `dsphere ...` invocations; suggestedCommands must be concrete, copy-pasteable commands consistent with that reference.',
                'Mapping hint: when the user provides an http(s) or www URL and wants CSV/table/list/export/scrape/extract, prefer `dsphere web-extract --tab-url "<url>" --output "<path>.csv"` (browser extension + Cheerio); add `--table-selector` / `--row-selector` if the layout is not a default table. For heavy SPAs without a simple table, consider `dsphere browser --goal "..."`.',
                'Return strict JSON only with keys:',
                'answer, reasoning, planningConversation, suggestedCommands.',
                'Requirements:',
                '- answer: concise direct answer to user intent.',
                '- reasoning: explain why the input did not match a single known command and what logic leads to your recommendation.',
                '- planningConversation: explicit step-by-step plan the user can follow.',
                '- suggestedCommands: array of concrete dsphere commands (prefer forms documented in cliHelpCatalog).',
                '- If automationProfile exists, align strategy to runtimeScope/interactionMode/appScope.',
                'Do not include markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: userContent
        }
    ];

    try {
        const aiResponse = await callAiModel(selectedModel, messages, {
            temperature: 0.2,
            max_tokens: 1400,
            _meta: { operation: 'plan_unknown_cli_command' }
        });
        const parsed = parseJsonObjectFromText(aiResponse);
        const suggestedCommandsRaw = Array.isArray(parsed?.suggestedCommands) ? parsed.suggestedCommands : [];
        let suggestedCommands = suggestedCommandsRaw
            .map((item) => String(item || '').trim())
            .filter(Boolean)
            .slice(0, 8);
        let answer = String(parsed?.answer || '').trim();
        let reasoning = String(parsed?.reasoning || '').trim();
        let planningConversation = String(parsed?.planningConversation || '').trim();

        const heuristicWebExtract = suggestWebExtractCommands(commandText);
        const usedWebExtractHeuristic = suggestedCommands.length === 0 && heuristicWebExtract.length > 0;
        if (usedWebExtractHeuristic) {
            suggestedCommands = heuristicWebExtract;
            if (!answer) {
                answer = 'Matched URL + CSV/table export intent to `dsphere web-extract` (extension captures HTML; CLI parses with Cheerio). Run from your project root with `dsphere start` and the DSphere browser extension connected.';
            }
            if (!reasoning) {
                reasoning = 'Rule-based mapping: an http(s)/www URL plus CSV/export/scrape language matches the registered `web-extract` command (same fallback chain as `dsphere message`).';
            }
            if (!planningConversation) {
                planningConversation = [
                    '1) `dsphere start` and confirm the DSphere extension is signed in.',
                    '2) Run the suggested `dsphere web-extract` command; focus or open the target URL in a tab if needed.',
                    '3) If columns are wrong or the list is not a simple table, add `--table-selector` / `--row-selector`, or use `dsphere browser --goal "..."` for full NL browser automation.'
                ].join('\n');
            }
        }

        const fallbackSuggested = suggestedCommands.length > 0
            ? suggestedCommands
            : ['dsphere help', 'dsphere status', 'dsphere config'];
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: answer || `I could not map "${commandText}" to a built-in DSphere command.`,
            reasoning: reasoning || [
                'The command does not match a registered CLI task command.',
                'I checked active command routing and triggered AI fallback planning.',
                usedWebExtractHeuristic
                    ? 'A deterministic web-extract mapping was applied from URL + CSV intent.'
                    : 'The model returned an incomplete structure, so a safe fallback explanation is used.'
            ].join(' '),
            planningConversation: planningConversation || [
                '1) Start from `dsphere help` to find the closest task command.',
                '2) If this is daemon related, run `dsphere status` then `dsphere config`.',
                '3) Retry with a valid command and optional flags from help output.'
            ].join('\n'),
            suggestedCommands: fallbackSuggested
        };
    } catch (error) {
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: '',
            reasoning: `AI planning request failed: ${String(error?.message || 'unknown error')}`,
            planningConversation: 'Check AI model connectivity and retry. You can also run `dsphere help` to browse valid commands.',
            suggestedCommands: ['dsphere help']
        };
    }
};

export const chatWebAssistantByType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'chatWebAssistantByType');
    const message = String(payload?.message || '').trim();
    if (!message) throw new Error('message is required');

    const history = Array.isArray(payload?.history)
        ? payload.history
            .filter(h => h && (h.role === 'user' || h.role === 'assistant') && h.text)
            .slice(-10)
        : [];

    let selectedModel = null;
    try {
        selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_unknown_command_plan', tid);
    } catch (err) {
        if (isNoActiveCliPlannerModelError(err)) {
            return { reply: 'No active AI model is configured. Please activate one in Settings.' };
        }
        throw err;
    }

    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere AI Assistant — a friendly, knowledgeable assistant embedded in the DSphere browser extension side panel.',
                'You can help users with general questions, explain DSphere features, brainstorm ideas, draft text, and answer any topic.',
                'You are NOT restricted to CLI commands. Respond naturally and conversationally.',
                'If the user asks about DSphere automation, you can mention relevant CLI commands, but only when it fits the conversation.',
                'Keep responses concise and helpful. Use plain text (no markdown fences).',
                'Reply in the same language the user writes in.'
            ].join('\n')
        },
        ...history.map(h => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text })),
        { role: 'user', content: message }
    ];

    try {
        const aiResponse = await callAiModel(selectedModel, messages, {
            temperature: 0.7,
            max_tokens: 1200,
            _meta: { operation: 'web_assistant_chat' }
        });
        const reply = String(aiResponse || '').trim();
        return { reply: reply || 'Sorry, I could not generate a response.' };
    } catch (error) {
        return { reply: `Something went wrong: ${String(error?.message || 'unknown error')}. Please try again.` };
    }
};

export const planCodeCliCommandByType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planCodeCliCommandByType');
    const commandText = String(payload?.commandText || '').trim();
    if (!commandText) {
        throw new Error('commandText is required');
    }
    const cliHelpCatalog = String(payload?.cliHelpCatalog || '').trim();
    const userId = parseInt(String(payload?.userId ?? '').trim(), 10);

    const rawAssign = await getModuleAssignmentRawValue('dsphere_cli_code_plan', tid);
    const parsedAssign = parseModuleAssignmentStoredValue(rawAssign);

    if (parsedAssign.kind === 'codeagent' && parsedAssign.agentId) {
        if (Number.isFinite(userId) && userId > 0) {
            try {
                const agent = await vibeCodingService.getVibeCodeAgentByIdForUser(parsedAssign.agentId, userId);
                if (agent) {
                    const typeLbl = VIBE_IDE_LABEL[agent.agentType] || agent.agentType;
                    const agentPath = String(agent.agentPath || '').trim();
                    const cliPath = String(agent.agentCliPath || '').trim();
                    return {
                        plannerMode: 'codeagent_local',
                        codeAgent: {
                            id: agent.id,
                            agentType: agent.agentType,
                            agentName: agent.agentName,
                            platform: agent.platform,
                            agentPath,
                            agentCliPath: cliPath
                        },
                        aiWorker: null,
                        answer: `Use ${typeLbl} (${agent.agentName || 'agent'}) for this coding goal.`,
                        reasoning: [
                            'Technical Center -> DSphere CLI -> AI Model -> Code Planner is set to your configured Code Agent.',
                            'No server-side LLM call is made; run that agent locally using the paths below.'
                        ].join(' '),
                        planningConversation: [
                            `1) Open ${typeLbl} (${agent.agentName || typeLbl}).`,
                            agentPath
                                ? `2) Application or workspace path: ${agentPath}`
                                : '2) Set Agent Path under Technical Center -> Vibe Coding -> Code Agent if needed.',
                            cliPath
                                ? `3) CLI: ${cliPath}`
                                : '3) Set Agent CLI Path under Technical Center if you invoke the agent from a shell.',
                            `4) Implement or plan: ${commandText}`,
                            '5) Switch the assignment to an AI model if you want server-side planning instead.'
                        ].join('\n'),
                        suggestedCommands: []
                    };
                }
            } catch {
                // fall through to AI
            }
        }
    }

    if (parsedAssign.kind === 'vibe' && parsedAssign.ruleId) {
        if (Number.isFinite(userId) && userId > 0) {
            try {
                const cfg = await vibeCodingService.getVibeCodingRulesConfig(userId);
                const rules = Array.isArray(cfg?.rules) ? cfg.rules : [];
                const rule = rules.find(
                    (r) => String(r.id) === String(parsedAssign.ruleId) && r.isActive !== false
                );
                if (rule) {
                    const typeLbl = VIBE_IDE_LABEL[rule.type] || rule.type;
                    const localPath = String(rule.ruleFileLocalPath || rule.ruleFilePath || '').trim();
                    return {
                        plannerMode: 'vibe_local',
                        vibeRule: {
                            id: rule.id,
                            type: rule.type,
                            ruleName: rule.ruleName,
                            ruleFilePath: rule.ruleFilePath,
                            ruleFileLocalPath: rule.ruleFileLocalPath,
                            ruleFileUrl: rule.ruleFileUrl || null
                        },
                        aiWorker: null,
                        answer: `Use ${typeLbl} (${rule.ruleName || 'rule'}) for this coding goal.`,
                        reasoning: [
                            'Technical Center -> DSphere CLI -> AI Model is set to a Vibe Coding tool entry.',
                            'No server-side LLM call is made; apply your IDE / agent workflow locally using that rule.'
                        ].join(' '),
                        planningConversation: [
                            `1) Open ${typeLbl} for this repository.`,
                            localPath
                                ? `2) Load rules or context from: ${localPath}`
                                : '2) Open the rule file from your Technical Center Vibe Coding list.',
                            `3) Implement or plan: ${commandText}`,
                            '4) Re-run `dsphere code-plan` after changing the assignment if you want server AI assistance instead.'
                        ].join('\n'),
                        suggestedCommands: []
                    };
                }
            } catch {
                // fall through to AI
            }
        }
    }

    let selectedModel = null;
    try {
        selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_code_plan', tid);
    } catch (err) {
        if (isNoActiveCliPlannerModelError(err)) {
            return {
                plannerMode: 'ai',
                aiWorker: null,
                answer: '',
                reasoning: 'No active AI model is configured.',
                planningConversation:
                    'Activate at least one AI model, assign a Code Agent or AI model for Code Planner in Technical Center, then retry.',
                suggestedCommands: []
            };
        }
        throw err;
    }

    const plannerUserPayload = {
        commandText,
        ...(cliHelpCatalog ? { cliHelpCatalog } : {})
    };
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere CLI code planning assistant.',
                'The user wants implementation guidance, refactors, or coding tasks in their repository.',
                'The user message JSON may include cliHelpCatalog: reference for registered `dsphere` commands.',
                'Return strict JSON only with keys: answer, reasoning, planningConversation, suggestedCommands.',
                'Requirements:',
                '- answer: concise direct guidance.',
                '- reasoning: engineering rationale.',
                '- planningConversation: ordered steps (edit files, tests, CLI commands).',
                '- suggestedCommands: optional concrete `dsphere ...` lines when relevant.',
                'Do not include markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify(plannerUserPayload)
        }
    ];

    try {
        const aiResponse = await callAiModel(selectedModel, messages, {
            temperature: 0.2,
            max_tokens: 1800,
            _meta: { operation: 'plan_code_cli_command' }
        });
        const parsed = parseJsonObjectFromText(aiResponse);
        const suggestedCommandsRaw = Array.isArray(parsed?.suggestedCommands) ? parsed.suggestedCommands : [];
        const suggestedCommands = suggestedCommandsRaw
            .map((item) => String(item || '').trim())
            .filter(Boolean)
            .slice(0, 8);
        const answer = String(parsed?.answer || '').trim();
        const reasoning = String(parsed?.reasoning || '').trim();
        const planningConversation = String(parsed?.planningConversation || '').trim();
        return {
            plannerMode: 'ai',
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: answer || `Plan for: ${commandText}`,
            reasoning: reasoning || 'Model returned an incomplete structure.',
            planningConversation: planningConversation || [
                '1) Break the goal into files and tests.',
                '2) Implement incrementally with small commits.',
                '3) Run project checks / tests before handoff.'
            ].join('\n'),
            suggestedCommands: suggestedCommands.length > 0 ? suggestedCommands : []
        };
    } catch (error) {
        return {
            plannerMode: 'ai',
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: '',
            reasoning: `AI planning request failed: ${String(error?.message || 'unknown error')}`,
            planningConversation: 'Check AI model connectivity or assign a Vibe Coding tool for Code Planner in Technical Center.',
            suggestedCommands: ['dsphere code-plan --help']
        };
    }
};

export const planDomCleanerMarkdownByType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planDomCleanerMarkdownByType');
    const modeRaw = String(payload?.mode || 'convert').trim().toLowerCase();
    const mode = modeRaw === 'regenerate' ? 'regenerate' : 'convert';
    const goal = String(payload?.goal || '').trim();
    const rawHtml = String(payload?.rawHtml || '').trim();
    const previousMarkdown = String(payload?.previousMarkdown || '').trim();
    const previousStructuredText = String(payload?.previousStructuredText || '').trim();
    const feedback = String(payload?.feedback || '').trim();
    const intakeHints = payload?.intakeHints && typeof payload.intakeHints === 'object'
        ? payload.intakeHints
        : null;
    if (!rawHtml) {
        throw new Error('rawHtml is required');
    }
    let selectedModel = null;
    try {
        selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_dom_clean', tid);
    } catch (err) {
        if (isNoActiveCliPlannerModelError(err)) {
            return {
                aiWorker: null,
                markdown: '',
                structuredText: '',
                reason: 'No active AI model is configured.'
            };
        }
        throw err;
    }

    const rawClip = truncateUtf8StringToMaxBytes(rawHtml, 90_000);
    const prevClip = truncateUtf8StringToMaxBytes(previousMarkdown, 40_000);
    const prevStructClip = truncateUtf8StringToMaxBytes(previousStructuredText, 40_000);
    const fbClip = truncateUtf8StringToMaxBytes(feedback, 8_000);
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere DOM Cleaner.',
                'Convert raw HTML into concise LLM-ready markdown and structured text for data extraction planning.',
                'Return strict JSON only: {"markdown": string, "structuredText": string, "notes": string}.',
                'Rules:',
                '- Never return markdown fences.',
                '- Preserve key data-bearing links, table rows, labels, names, emails, phones, URLs, and image URLs.',
                '- Remove nav/chrome noise and duplicate boilerplate.',
                '- Keep outputs deterministic and compact.',
                '- intakeHints (field names + example values) are matching hints only; use them to identify extraction patterns in rawHtml.',
                '- Do not output an intake template or example list verbatim unless those values naturally exist in rawHtml content.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                mode,
                goal: goal || undefined,
                rawHtml: rawClip.text,
                rawHtmlTruncated: rawClip.truncated,
                previousMarkdown: prevClip.text || undefined,
                previousMarkdownTruncated: prevClip.truncated || undefined,
                previousStructuredText: prevStructClip.text || undefined,
                previousStructuredTextTruncated: prevStructClip.truncated || undefined,
                intakeHints: intakeHints || undefined,
                feedback: fbClip.text || undefined
            })
        }
    ];
    try {
        const aiResponse = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 2600,
            _meta: { operation: 'plan_dom_cleaner_markdown' }
        });
        const parsed = parseJsonObjectFromText(aiResponse) || {};
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            markdown: String(parsed?.markdown || '').trim(),
            structuredText: String(parsed?.structuredText || parsed?.structured || '').trim(),
            reason: String(parsed?.notes || parsed?.reason || '').trim()
        };
    } catch (error) {
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            markdown: '',
            structuredText: '',
            reason: `DOM cleaner model call failed: ${String(error?.message || 'unknown error')}`
        };
    }
};

export const planTerminalCliCommandByType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planTerminalCliCommandByType');
    const commandText = String(payload?.commandText || '').trim();
    if (!commandText) {
        throw new Error('commandText is required');
    }
    let selectedModel = null;
    try {
        selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_terminal_plan', tid);
    } catch (err) {
        if (isNoActiveCliPlannerModelError(err)) {
            return {
                aiWorker: null,
                answer: '',
                reasoning: 'No active AI model is configured.',
                planningConversation: 'Activate at least one AI model, then retry terminal planning.',
                suggestedCommands: []
            };
        }
        throw err;
    }
    const goal = String(payload?.goal || '').trim();
    const coverageRemaining = Array.isArray(payload?.coverageRemaining) ? payload.coverageRemaining : [];
    const history = Array.isArray(payload?.history) ? payload.history.slice(-8) : [];
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere Terminal Planner.',
                'Return strict JSON only with one object schema:',
                '{"done":boolean,"reason":string,"command":string,"args":string[],"cwd":string,"timeoutMs":number,"expectedResult":string,"needsFurtherAnalysis":boolean}',
                'Rules:',
                '- Never return markdown.',
                '- Plan exactly one terminal command per step.',
                '- If command is needed, fill command/args and done=false.',
                '- If task is complete, set done=true and command empty.',
                '- Use history and coverageRemaining to avoid repeated commands.',
                '- For terminal tasks, return direct shell commands (never dsphere wrapper commands).',
                '- If uncertain, set needsFurtherAnalysis=true.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                goal,
                commandText,
                coverageRemaining,
                history
            })
        }
    ];
    try {
        const aiResponse = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 1200,
            _meta: { operation: 'plan_terminal_cli_command' }
        });
        const parsed = parseJsonObjectFromText(aiResponse) || {};
        const normalized = {
            done: Boolean(parsed?.done),
            needsFurtherAnalysis: Boolean(parsed?.needsFurtherAnalysis),
            reason: String(parsed?.reason || '').trim(),
            command: String(parsed?.command || '').trim(),
            args: Array.isArray(parsed?.args) ? parsed.args.map((item) => String(item || '').trim()).filter(Boolean) : [],
            cwd: String(parsed?.cwd || '').trim(),
            timeoutMs: Number(parsed?.timeoutMs || 90_000),
            expectedResult: String(parsed?.expectedResult || '').trim()
        };
        const suggestedCommands = [];
        const commandLine = [normalized.command, ...normalized.args].filter(Boolean).join(' ').trim();
        if (commandLine) suggestedCommands.push(commandLine);
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: JSON.stringify(normalized),
            reasoning: normalized.reason || 'terminal planning response',
            planningConversation: '',
            suggestedCommands
        };
    } catch (error) {
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: '',
            reasoning: `Terminal planning request failed: ${String(error?.message || 'unknown error')}`,
            planningConversation: 'Retry terminal planning with a smaller history context or deterministic fallback.',
            suggestedCommands: []
        };
    }
};

export const planFilesystemCliCommandByType = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planFilesystemCliCommandByType');
    const commandText = String(payload?.commandText || '').trim();
    if (!commandText) {
        throw new Error('commandText is required');
    }
    let selectedModel = null;
    try {
        selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_filesystem_plan', tid);
    } catch (err) {
        if (isNoActiveCliPlannerModelError(err)) {
            return {
                aiWorker: null,
                answer: '',
                reasoning: 'No active AI model is configured.',
                planningConversation: 'Activate at least one AI model, then retry filesystem planning.',
                suggestedCommands: []
            };
        }
        throw err;
    }
    const goal = String(payload?.goal || '').trim();
    const history = Array.isArray(payload?.history) ? payload.history.slice(-8) : [];
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere Filesystem Planner.',
                'Return strict JSON only with one object schema:',
                '{"done":boolean,"reason":string,"tool":"read_file|write_file|append_file|list_directory|search_files|create_directory|delete_file|delete_files_by_extension","path":string,"content":string,"query":string,"extension":string,"recursive":boolean,"maxResults":number,"dryRun":boolean,"maxDeleteCount":number,"expectedResult":string,"needsFurtherAnalysis":boolean}',
                'Rules:',
                '- Never return markdown.',
                '- Plan exactly one filesystem tool step per response.',
                '- Keep file paths within workspace.',
                '- If task is complete, set done=true and leave tool empty.',
                '- For write_file and append_file, include content.',
                '- For search_files, include query.',
                '- For delete_files_by_extension include extension in .ext format.',
                '- Prefer deterministic, bounded delete scopes over open-ended deletes.',
                '- Use history to avoid repeating the same failed action.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                goal,
                commandText,
                history
            })
        }
    ];
    try {
        const aiResponse = await callAiModel(selectedModel, messages, {
            temperature: 0.1,
            max_tokens: 1400,
            _meta: { operation: 'plan_filesystem_cli_command' }
        });
        const parsed = parseJsonObjectFromText(aiResponse) || {};
        const normalized = {
            done: Boolean(parsed?.done),
            needsFurtherAnalysis: Boolean(parsed?.needsFurtherAnalysis),
            reason: String(parsed?.reason || '').trim(),
            tool: String(parsed?.tool || '').trim(),
            path: String(parsed?.path || '').trim(),
            content: typeof parsed?.content === 'string' ? parsed.content : '',
            query: String(parsed?.query || '').trim(),
            recursive: Boolean(parsed?.recursive),
            maxResults: Number(parsed?.maxResults || 40),
            extension: String(parsed?.extension || '').trim(),
            dryRun: Boolean(parsed?.dryRun),
            maxDeleteCount: Number(parsed?.maxDeleteCount || 200),
            expectedResult: String(parsed?.expectedResult || '').trim()
        };
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: JSON.stringify(normalized),
            reasoning: normalized.reason || 'filesystem planning response',
            planningConversation: '',
            suggestedCommands: []
        };
    } catch (error) {
        return {
            aiWorker: {
                provider: String(selectedModel?.provider || '').trim() || null,
                modelName: String(selectedModel?.modelName || '').trim() || null
            },
            answer: '',
            reasoning: `Filesystem planning request failed: ${String(error?.message || 'unknown error')}`,
            planningConversation: 'Retry filesystem planning with smaller history context.',
            suggestedCommands: []
        };
    }
};
