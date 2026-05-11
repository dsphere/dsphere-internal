import prisma from '../../utils/prisma.js';

const SINGLETON_ID = 1;
const DEFAULT_CONFIG = {
  markup_multiplier: 1,
  minimum_charge_credits: 0,
  rounding_strategy: 'ceil',
};

function mapConfigRow(row) {
  return {
    markup_multiplier: Number(row?.markup_multiplier ?? DEFAULT_CONFIG.markup_multiplier),
    minimum_charge_credits: Number(row?.minimum_charge_credits ?? DEFAULT_CONFIG.minimum_charge_credits),
    rounding_strategy: String(row?.rounding_strategy || DEFAULT_CONFIG.rounding_strategy),
  };
}

function parseMarkupMultiplier(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('markup_multiplier must be a positive number');
  }
  return Number(value.toFixed(4));
}

function parseMinimumChargeCredits(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error('minimum_charge_credits must be a non-negative number');
  }
  return Math.trunc(value);
}

function parseRoundingStrategy(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (!['ceil', 'round', 'floor'].includes(value)) {
    throw new Error('rounding_strategy must be one of: ceil, round, floor');
  }
  return value;
}

export async function getBillingFormulaConfig() {
  const row = await prisma.platform_billing_formula_config.findFirst({
    orderBy: { id: 'asc' },
  });
  return mapConfigRow(row);
}

export async function updateBillingFormulaConfig(payload = {}) {
  const nextConfig = {
    markup_multiplier: parseMarkupMultiplier(
      payload.markup_multiplier ?? payload.markupMultiplier ?? DEFAULT_CONFIG.markup_multiplier
    ),
    minimum_charge_credits: parseMinimumChargeCredits(
      payload.minimum_charge_credits ?? payload.minimumChargeCredits ?? DEFAULT_CONFIG.minimum_charge_credits
    ),
    rounding_strategy: parseRoundingStrategy(
      payload.rounding_strategy ?? payload.roundingStrategy ?? DEFAULT_CONFIG.rounding_strategy
    ),
  };

  const row = await prisma.platform_billing_formula_config.upsert({
    where: { id: SINGLETON_ID },
    create: {
      id: SINGLETON_ID,
      ...nextConfig,
    },
    update: nextConfig,
  });

  return mapConfigRow(row);
}

