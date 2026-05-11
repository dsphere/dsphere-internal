import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import { getBillingFormulaConfig } from '../platform_admin/billingFormulaConfig.service.js';

const TOKENS_PER_MILLION = 1_000_000;
const DEFAULT_FORMULA_CONFIG = {
  markup_multiplier: 1,
  minimum_charge_credits: 0,
  rounding_strategy: 'ceil',
};

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeTokenCount(value) {
  const num = Math.max(0, Math.floor(toFiniteNumber(value, 0)));
  return Number.isFinite(num) ? num : 0;
}

export function buildPlatformAiPricingSnapshot(aiModel = {}) {
  return {
    model_source: String(aiModel?._source || '').trim().toLowerCase() === 'platform' ? 'platform' : 'custom',
    platform_model_config_id:
      Number.isFinite(Number(aiModel?.platformModelConfigId)) && Number(aiModel.platformModelConfigId) > 0
        ? Number(aiModel.platformModelConfigId)
        : null,
    input_credits_per_1m_tokens: toFiniteNumber(aiModel?.billingInputCreditsPer1mTokens, 0),
    output_credits_per_1m_tokens: toFiniteNumber(aiModel?.billingOutputCreditsPer1mTokens, 0),
  };
}

export function calculatePlatformAiUsageCharge({
  promptTokens = 0,
  completionTokens = 0,
  pricingSnapshot = {},
  formulaConfig = DEFAULT_FORMULA_CONFIG,
} = {}) {
  const normalizedPromptTokens = normalizeTokenCount(promptTokens);
  const normalizedCompletionTokens = normalizeTokenCount(completionTokens);
  const totalTokens = normalizedPromptTokens + normalizedCompletionTokens;
  const inputRate = toFiniteNumber(pricingSnapshot?.input_credits_per_1m_tokens, 0);
  const outputRate = toFiniteNumber(pricingSnapshot?.output_credits_per_1m_tokens, 0);
  const baseRawCredits =
    ((normalizedPromptTokens * inputRate) + (normalizedCompletionTokens * outputRate)) / TOKENS_PER_MILLION;
  const markupMultiplier = toFiniteNumber(formulaConfig?.markup_multiplier, DEFAULT_FORMULA_CONFIG.markup_multiplier);
  const minimumChargeCredits = normalizeTokenCount(
    formulaConfig?.minimum_charge_credits ?? DEFAULT_FORMULA_CONFIG.minimum_charge_credits
  );
  const roundingStrategy = ['ceil', 'round', 'floor'].includes(String(formulaConfig?.rounding_strategy || ''))
    ? String(formulaConfig.rounding_strategy)
    : DEFAULT_FORMULA_CONFIG.rounding_strategy;
  const rawCredits = baseRawCredits * (markupMultiplier > 0 ? markupMultiplier : DEFAULT_FORMULA_CONFIG.markup_multiplier);
  const roundingFn =
    roundingStrategy === 'floor'
      ? Math.floor
      : roundingStrategy === 'round'
        ? Math.round
        : Math.ceil;
  const roundedCredits = rawCredits > 0 ? roundingFn(rawCredits) : 0;
  const chargedCredits = rawCredits > 0 ? Math.max(roundedCredits, minimumChargeCredits) : 0;

  return {
    promptTokens: normalizedPromptTokens,
    completionTokens: normalizedCompletionTokens,
    totalTokens,
    baseRawCredits,
    rawCredits,
    chargedCredits,
    pricingSnapshot: {
      ...pricingSnapshot,
      input_credits_per_1m_tokens: inputRate,
      output_credits_per_1m_tokens: outputRate,
    },
    formulaConfig: {
      markup_multiplier: markupMultiplier,
      minimum_charge_credits: minimumChargeCredits,
      rounding_strategy: roundingStrategy,
    },
  };
}

export async function recordPlatformAiUsageCharge({
  tenantId,
  requestId,
  userId = null,
  operation = 'ai_usage',
  aiModel = {},
  usage = {},
} = {}) {
  const tid = requireTenantId(tenantId, 'recordPlatformAiUsageCharge');
  const pricingSnapshot = buildPlatformAiPricingSnapshot(aiModel);
  const normalizedRequestId = String(requestId || '').trim() || randomUUID();
  const formulaConfig = await getBillingFormulaConfig();
  const billing = calculatePlatformAiUsageCharge({
    promptTokens: usage?.prompt_tokens,
    completionTokens: usage?.completion_tokens,
    pricingSnapshot,
    formulaConfig,
  });

  const usageId = randomUUID();
  const actorUserId = Number.isFinite(Number(userId)) ? Number(userId) : null;
  const hasBillablePlatformRate =
    pricingSnapshot.model_source === 'platform' &&
    pricingSnapshot.platform_model_config_id &&
    (pricingSnapshot.input_credits_per_1m_tokens > 0 || pricingSnapshot.output_credits_per_1m_tokens > 0);
  const usageStatus = hasBillablePlatformRate ? 'charged' : 'skipped';
  const normalizedOperation = String(operation || 'ai_usage').trim() || 'ai_usage';
  const normalizedProvider = String(aiModel?.provider || '').trim().toLowerCase();
  const normalizedModelName = String(aiModel?.modelName || '').trim();

  return prisma.$transaction(async (tx) => {
    await tx.wallet_accounts.upsert({
      where: { tenant_id: tid },
      create: { tenant_id: tid, currency: 'CREDIT', balance_credits: 0, status: 'active' },
      update: {},
    });

    // Pessimistic lock for balance consistency — no native Prisma equivalent
    const lockedRows = await tx.$queryRaw`
      SELECT id, balance_credits
        FROM wallet_accounts
       WHERE tenant_id = ${tid}
       LIMIT 1
       FOR UPDATE`;
    const lockedAccount = lockedRows[0];
    if (!lockedAccount) {
      throw new Error('Wallet account not found after initialization');
    }

    const walletAccountId = Number(lockedAccount.id);
    const currentBalance = toFiniteNumber(lockedAccount.balance_credits, 0);
    const nextBalance = hasBillablePlatformRate
      ? currentBalance - billing.chargedCredits
      : currentBalance;

    await tx.wallet_ai_usage.create({
      data: {
        id: usageId,
        tenant_id: tid,
        wallet_account_id: walletAccountId,
        request_id: normalizedRequestId,
        operation: normalizedOperation,
        provider: normalizedProvider,
        model_name: normalizedModelName,
        model_source: pricingSnapshot.model_source,
        platform_model_config_id: pricingSnapshot.platform_model_config_id,
        prompt_tokens: billing.promptTokens,
        completion_tokens: billing.completionTokens,
        total_tokens: billing.totalTokens,
        pricing_snapshot_json: {
          ...billing.pricingSnapshot,
          formula_config: billing.formulaConfig,
          base_raw_credits: Number(billing.baseRawCredits.toFixed(6)),
          raw_credits: Number(billing.rawCredits.toFixed(6)),
          request_id: normalizedRequestId,
        },
        charged_credits: hasBillablePlatformRate ? billing.chargedCredits : 0,
        status: usageStatus,
        user_id: actorUserId,
      },
    });

    if (hasBillablePlatformRate && billing.chargedCredits > 0) {
      await tx.wallet_transactions.create({
        data: {
          id: randomUUID(),
          tenant_id: tid,
          wallet_account_id: walletAccountId,
          ai_usage_id: usageId,
          type: 'debit',
          direction: 'debit',
          amount_credits: billing.chargedCredits,
          balance_after_credits: nextBalance,
          reference_type: 'ai_request',
          reference_id: normalizedRequestId,
          description: `AI usage charge: ${normalizedOperation}`,
          metadata_json: {
            prompt_tokens: billing.promptTokens,
            completion_tokens: billing.completionTokens,
            total_tokens: billing.totalTokens,
            formula_config: billing.formulaConfig,
            base_raw_credits: Number(billing.baseRawCredits.toFixed(6)),
            raw_credits: Number(billing.rawCredits.toFixed(6)),
            provider: normalizedProvider,
            model_name: normalizedModelName,
          },
          created_by: actorUserId,
        },
      });

      await tx.wallet_accounts.update({
        where: { id: walletAccountId },
        data: { balance_credits: nextBalance },
      });
    }

    return {
      usageId,
      requestId: normalizedRequestId,
      status: usageStatus,
      chargedCredits: hasBillablePlatformRate ? billing.chargedCredits : 0,
      balanceBeforeCredits: currentBalance,
      balanceAfterCredits: nextBalance,
      promptTokens: billing.promptTokens,
      completionTokens: billing.completionTokens,
      totalTokens: billing.totalTokens,
      pricingSnapshot: billing.pricingSnapshot,
      formulaConfig: billing.formulaConfig,
    };
  });
}

export async function settlePlatformAiUsageIfNeeded({
  tenantId,
  requestId,
  userId = null,
  operation = 'ai_usage',
  aiModel = {},
  aiResult = {},
} = {}) {
  const modelSource = String(aiResult?.modelSource || aiModel?._source || '').trim().toLowerCase();
  if (modelSource !== 'platform') {
    return null;
  }
  const usage = aiResult?.usage || {};
  const totalTokens = Number(usage?.total_tokens || 0);
  if (!Number.isFinite(totalTokens) || totalTokens <= 0) {
    return null;
  }
  return recordPlatformAiUsageCharge({
    tenantId,
    requestId,
    userId,
    operation,
    aiModel: {
      provider: aiResult?.provider || aiModel?.provider,
      modelName: aiResult?.modelName || aiModel?.modelName,
      _source: aiResult?.modelSource || aiModel?._source,
      platformModelConfigId: aiResult?.platformModelConfigId || aiModel?.platformModelConfigId,
      billingInputCreditsPer1mTokens:
        aiResult?.billingInputCreditsPer1mTokens ?? aiModel?.billingInputCreditsPer1mTokens,
      billingOutputCreditsPer1mTokens:
        aiResult?.billingOutputCreditsPer1mTokens ?? aiModel?.billingOutputCreditsPer1mTokens,
    },
    usage,
  });
}
