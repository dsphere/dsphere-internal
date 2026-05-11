import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const STAGE_CHECKLIST_GATE = new Set([
  'Sending_Quotes',
  'Finalization_Order',
  'Signing_Contract',
  'Closed'
]);

const CHECKLIST_MISSING_LABELS = {
  requirements: 'requirementsDescription',
  productLines: 'productLineIds',
  productFeatures: 'productFeatureIds',
  expectedDeliveryDate: 'expectedDeliveryDate'
};

const normalizeJsonArray = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const evaluateChecklistCompletion = (checklist) => {
  if (!checklist) return { score: 0, missing: ['requirements', 'productLines', 'productFeatures', 'expectedDeliveryDate'] };
  const missing = [];
  if (!(checklist.requirements_description || '').trim()) missing.push('requirements');
  if (normalizeJsonArray(checklist.product_line_ids).length === 0) missing.push('productLines');
  if (normalizeJsonArray(checklist.product_feature_ids).length === 0) missing.push('productFeatures');
  if (!checklist.expected_delivery_date) missing.push('expectedDeliveryDate');
  const score = Math.max(0, 100 - missing.length * 25);
  return { score, missing };
};

const normalizeStage = (stage) => {
  if (!stage) return '';
  if (stage === 'Sending Quotes') return 'Sending_Quotes';
  if (stage === 'Finalization Order') return 'Finalization_Order';
  if (stage === 'Signing Contract') return 'Signing_Contract';
  return stage;
};

const normalizeStageGateMode = (rawMode) => {
  const mode = (rawMode || 'warning').toString().toLowerCase().trim();
  if (mode === 'off' || mode === 'disabled' || mode === 'none') return 'off';
  if (mode === 'hard_stop' || mode === 'hard-stop' || mode === 'hardstop' || mode === 'block') return 'hard_stop';
  return 'warning';
};

const getMinScore = () => {
  const parsed = Number.parseInt(process.env.PROJECT_STAGE_GATE_MIN_SCORE || '', 10);
  if (Number.isNaN(parsed)) return 60;
  return Math.max(0, Math.min(100, parsed));
};

export const validateStageGate = async (projectId, stage, tenantId) => {
  const safeTenantId = requireTenantId(tenantId, 'validateStageGate');
  const normalizedStage = normalizeStage(stage);
  if (!STAGE_CHECKLIST_GATE.has(normalizedStage)) {
    return {
      valid: true,
      mode: 'off',
      threshold: 0,
      score: 100,
      missing: [],
      missingFields: []
    };
  }

  const checklist = await prisma.project_checklists.findUnique({
    where: { project_id: parseInt(projectId, 10), tenant_id: safeTenantId },
    select: {
      requirements_description: true,
      product_line_ids: true,
      product_feature_ids: true,
      expected_delivery_date: true
    }
  });
  const { score, missing } = evaluateChecklistCompletion(checklist);
  const mode = normalizeStageGateMode(process.env.PROJECT_STAGE_GATE_MODE);
  const threshold = getMinScore();
  const valid = mode !== 'hard_stop' || score >= threshold;
  const missingFields = missing.map((key) => CHECKLIST_MISSING_LABELS[key] || key);
  const hasWarning = mode !== 'off' && score < threshold;
  return {
    valid,
    mode,
    threshold,
    score,
    missing,
    missingFields,
    warning: hasWarning ? 'stage_checklist_incomplete' : null
  };
};
