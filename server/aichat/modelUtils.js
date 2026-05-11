/**
 * AI Model utilities - helper functions for model handling.
 */

import { createAiLogger } from './logger.js';

const logger = createAiLogger('model-utils');

export const normalizeModelNameForProvider = (provider, modelName) => {
  const p = String(provider || '').trim().toLowerCase();
  const m = String(modelName || '').trim();
  if (!m) return '';
  if (p === 'deepseek') return m.toLowerCase();
  return m;
};

export const normalizeAiSource = (raw) => 
  (String(raw || '').trim().toLowerCase() === 'platform' ? 'platform' : 'custom');

export const mapBillingFieldsFromRow = (row) => ({
  _source: normalizeAiSource(row?.source),
  platformModelConfigId: Number(row?.platform_model_config_id) > 0 ? Number(row.platform_model_config_id) : null,
  billingInputCreditsPer1mTokens: Number(row?.billing_input_credits_per_1m || 0),
  billingOutputCreditsPer1mTokens: Number(row?.billing_output_credits_per_1m || 0),
});

export const isPlatformRefRow = (row) =>
  normalizeAiSource(row?.source) === 'platform' && Number(row?.platform_model_config_id) > 0;

export function formatAiProviderConnectionError(err) {
  if (!err) return null;
  const msg = err?.message || String(err);
  const isConnection =
    /ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|ENETUNREACH|socket hang up|network error/i.test(msg);
  if (!isConnection) return null;
  return `无法连接到 AI 提供商服务器，请检查 base_url 配置与网络连接。\n原始错误: ${msg}`;
}

export const AGENT_DIALECT = {
  openai: 'openai',
  deepseek: 'openai',
  doubao: 'openai',
  anthropic: 'anthropic',
  azure: 'openai',
  minimax: 'openai',
  tongyi: 'openai',
  glm: 'openai',
  groq: 'openai',
  siliconflow: 'openai',
  google: 'openai',
  volcengine: 'openai',
  grok: 'openai',
};

export function pickEndpoint(row, dialect) {
  if (!row || typeof row !== 'object') return null;
  const d = String(dialect || '').trim().toLowerCase();
  let endpoints = row.endpoints;
  if (typeof endpoints === 'string') {
    try {
      endpoints = JSON.parse(endpoints);
    } catch {
      endpoints = null;
    }
  }
  if (Array.isArray(endpoints) && endpoints.length > 0) {
    const match = endpoints.find((e) => e && String(e.dialect || '').toLowerCase() === d);
    return match && typeof match.base_url === 'string' ? match.base_url : null;
  }
  const legacy = typeof row.base_url === 'string' ? row.base_url : '';
  if (legacy) {
    logger.warn(
      `[ai-model] row has no endpoints; falling back to legacy base_url (id=${row.id ?? '?'})`
    );
    return legacy;
  }
  return null;
}

export function rethrowWithConnectionHint(error) {
  const hint = formatAiProviderConnectionError(error);
  if (hint) {
    const wrapped = new Error(hint);
    wrapped.cause = error;
    return wrapped;
  }
  return error;
}

export function sanitizeModelOptionsForProvider(modelName, provider, options) {
  const opts = { ...options };
  const p = String(provider || '').toLowerCase();
  const isGlm = p === 'glm' || p === 'zhipu' || /^glm/i.test(String(modelName || ''));
  if (isGlm) {
    delete opts.top_p;
    delete opts.frequency_penalty;
    delete opts.presence_penalty;
    delete opts.logit_bias;
  }
  const isSiliconflow = p === 'siliconflow';
  if (isSiliconflow) {
    delete opts.frequency_penalty;
    delete opts.presence_penalty;
    delete opts.logit_bias;
    delete opts.logprobs;
    delete opts.top_logprobs;
    delete opts.n;
    delete opts.parallel_tool_calls;
    delete opts.user;
  }
  return opts;
}

export function normalizeCompletionUsage(rawUsage) {
  if (!rawUsage) return {};
  const usage = {};
  if (rawUsage.prompt_tokens != null) usage.prompt_tokens = rawUsage.prompt_tokens;
  if (rawUsage.completion_tokens != null) usage.completion_tokens = rawUsage.completion_tokens;
  if (rawUsage.total_tokens != null) usage.total_tokens = rawUsage.total_tokens;
  if (rawUsage.prompt_cache_hit_tokens != null) usage.prompt_cache_hit_tokens = rawUsage.prompt_cache_hit_tokens;
  if (rawUsage.prompt_cache_miss_tokens != null) usage.prompt_cache_miss_tokens = rawUsage.prompt_cache_miss_tokens;
  return usage;
}

export function resolveUsageTotalTokens(usage) {
  if (!usage) return 0;
  if (typeof usage.total_tokens === 'number') return usage.total_tokens;
  const prompt = Number(usage.prompt_tokens || 0);
  const completion = Number(usage.completion_tokens || 0);
  return prompt + completion;
}
