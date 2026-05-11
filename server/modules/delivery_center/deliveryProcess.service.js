/**
 * Delivery Process service: stage management, outputs, checklists, and transitions.
 * Works with project_delivery_phase, project_delivery_phase_outputs,
 * project_delivery_phase_checklist, and project_delivery_phase_transitions tables.
 */

import prisma from '../../utils/prisma.js';

const PROJECT_DELIVERY_STAGES = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'];

const STAGE_INDEX = {
  pre_poc: 0,
  poc: 1,
  pre_prod: 2,
  prod: 3,
  maintenance: 4
};

const VALID_STAGES = ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'];
const STAGE_ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'md'];

function validateStage(stage) {
  if (!VALID_STAGES.includes(stage)) {
    throw new Error('INVALID_STAGE');
  }
}

async function validateStageRequirements(projectId, tenantId, stage) {
  const { richText, documents } = await getTemplatesForStage(tenantId, stage);
  const requiredRich = richText.filter(t => t.is_required);
  const requiredDocs = documents.filter(t => t.is_required);

  // Check outputs for required rich text templates
  const outputs = await prisma.project_delivery_phase_outputs.findMany({
    where: { project_id: projectId, stage, is_from_template: true, template_id: { not: null } }
  });
  const outputTemplateIds = new Set(outputs.map(o => o.template_id));

  // Check attachments for required document templates
  const attachments = await prisma.project_delivery_phase_attachments.findMany({
    where: { project_id: projectId, stage, is_from_template: true, template_id: { not: null } }
  });
  const attachmentTemplateIds = new Set(attachments.map(a => a.template_id));

  const missing = [];
  for (const t of requiredRich) {
    if (!outputTemplateIds.has(t.id)) {
      missing.push({ type: 'rich_text', id: t.id, title: t.title });
    }
  }
  for (const t of requiredDocs) {
    if (!attachmentTemplateIds.has(t.id)) {
      missing.push({ type: 'document', id: t.id, title: t.title });
    }
  }

  return { blocked: missing.length > 0, missing };
}

/**
 * Get full delivery phase data for a project.
 * Fetches phase, outputs, checklists, and transitions.
 */
export async function getDeliveryPhaseFull(projectId, tenantId) {
  const pid = parseInt(projectId, 10);
  if (Number.isNaN(pid)) throw new Error('INVALID_PROJECT_ID');

  const phase = await prisma.project_delivery_phase.findUnique({
    where: { project_id: pid, tenant_id: tenantId }
  });

  if (!phase) return null;

  const [outputs, checklists, transitions, attachments] = await Promise.all([
    prisma.project_delivery_phase_outputs.findMany({
      where: { project_id: pid, tenant_id: tenantId }
    }),
    prisma.project_delivery_phase_checklist.findMany({
      where: { project_id: pid, tenant_id: tenantId },
      orderBy: { sort_order: 'asc' }
    }),
    prisma.project_delivery_phase_transitions.findMany({
      where: { project_id: pid, tenant_id: tenantId },
      orderBy: { created_at: 'desc' }
    }),
    prisma.project_delivery_phase_attachments.findMany({
      where: { project_id: pid, tenant_id: tenantId }
    })
  ]);

  // Group outputs by stage - flatten to key-value
  const outputsByStage = {};
  for (const stage of PROJECT_DELIVERY_STAGES) {
    outputsByStage[stage] = {};
  }
  for (const o of outputs) {
    if (o.output_key === 'markdown_doc') {
      outputsByStage[o.stage].markdown_doc = o.content_text || '';
    } else if (o.output_key?.startsWith('rich_text_')) {
      // Template-based rich text outputs: key = rich_text_${templateId}
      outputsByStage[o.stage][o.output_key] = o.content_text || '';
    } else if (o.output_key) {
      // Other output keys (e.g., 'free') are also included
      outputsByStage[o.stage][o.output_key] = o.content_text || '';
    }
  }

  // Group checklists by stage - flatten to array of { id, text, completed, isRequired }
  const checklistsByStage = {};
  for (const stage of PROJECT_DELIVERY_STAGES) {
    checklistsByStage[stage] = [];
  }
  for (const c of checklists) {
    checklistsByStage[c.stage].push({
      id: c.id,
      text: c.title,
      completed: !!c.is_completed,
      isRequired: !!c.is_required
    });
  }

  // Format transitions
  const formattedTransitions = transitions.map(t => ({
    id: t.id,
    fromStage: t.from_stage,
    toStage: t.to_stage,
    createdAt: t.created_at,
    createdBy: String(t.user_id || '')
  }));

  // Format attachments grouped by stage
  const attachmentsByStage = {};
  for (const stage of PROJECT_DELIVERY_STAGES) {
    attachmentsByStage[stage] = [];
  }
  for (const a of attachments) {
    const formatted = {
      id: a.id,
      name: a.name,
      filePath: a.file_path,
      fileType: a.file_type || undefined,
      fileSize: a.file_size ? Number(a.file_size) : undefined,
      note: a.note || undefined,
      createdAt: a.created_at ? a.created_at.toISOString() : '',
      template_id: a.template_id || null,
      is_from_template: a.is_from_template
    };
    if (attachmentsByStage[a.stage]) {
      attachmentsByStage[a.stage].push(formatted);
    }
  }

  // Build stages with enteredAt/completedAt
  const stages = {};
  for (const stage of PROJECT_DELIVERY_STAGES) {
    stages[stage] = {
      enteredAt: phase[`${stage}_entered_at`] || null,
      completedAt: null // completedAt logic depends on transition to next stage
    };
  }

  return {
    currentStage: phase.current_stage,
    stages,
    outputs: outputsByStage,
    checklists: checklistsByStage,
    transitions: formattedTransitions,
    attachments: attachmentsByStage
  };
}

/**
 * Update stage output (rich text content).
 * @param {number} projectId
 * @param {string} tenantId
 * @param {string} stage
 * @param {{ template_id?: number|null, content: string }} data
 */
export async function updateStageOutput(projectId, tenantId, stage, data) {
  const pid = parseInt(projectId, 10);
  if (Number.isNaN(pid)) throw new Error('INVALID_PROJECT_ID');
  validateStage(stage);

  const { template_id, content } = data;

  // Lock check: if template_id is provided and is_from_template=true on existing record,
  // check if this stage has already been advanced past
  if (template_id) {
    const phase = await prisma.project_delivery_phase.findUnique({
      where: { project_id: pid, tenant_id: tenantId }
    });
    if (!phase) throw new Error('DELIVERY_PHASE_NOT_FOUND');

    const currentIndex = STAGE_INDEX[phase.current_stage];
    const targetIndex = STAGE_INDEX[stage];
    // If viewing a previous stage (already advanced past), it's locked
    if (targetIndex < currentIndex) {
      throw new Error('ARTIFACT_LOCKED');
    }
    // Also check if this specific output exists and is already locked
    const existing = await prisma.project_delivery_phase_outputs.findFirst({
      where: { project_id: pid, stage, template_id, is_from_template: true }
    });
    if (existing) {
      throw new Error('ARTIFACT_LOCKED');
    }
  }

  const outputKey = `rich_text_${template_id || 'free'}`;
  // Upsert logic
  const existing = await prisma.project_delivery_phase_outputs.findFirst({
    where: { project_id: pid, stage, output_key: outputKey }
  });

  if (existing) {
    await prisma.project_delivery_phase_outputs.update({
      where: { id: existing.id },
      data: {
        content_text: content,
        template_id: template_id || null,
        is_from_template: Boolean(template_id),
        updated_at: new Date()
      }
    });
  } else {
    await prisma.project_delivery_phase_outputs.create({
      data: {
        tenant_id: tenantId,
        project_id: pid,
        stage,
        output_key: outputKey,
        content_text: content,
        template_id: template_id || null,
        is_from_template: Boolean(template_id),
        is_system: false
      }
    });
  }
  return { success: true };
}

/**
 * Update stage checklist items.
 * Updates existing items by id, creates new items for items without id.
 */
export async function updateStageChecklist(projectId, tenantId, stage, items) {
  if (!PROJECT_DELIVERY_STAGES.includes(stage)) {
    throw new Error('INVALID_STAGE');
  }

  const pid = parseInt(projectId, 10);
  if (Number.isNaN(pid)) throw new Error('INVALID_PROJECT_ID');

  const now = new Date();
  const results = [];

  for (const item of items || []) {
    const { id, text, completed, isRequired } = item;

    if (id != null && id > 0) {
      // Update existing item (only if id > 0, negative ids are frontend temp ids)
      const numericId = parseInt(id, 10);
      if (!Number.isNaN(numericId)) {
        await prisma.project_delivery_phase_checklist.updateMany({
          where: { id: numericId, project_id: pid, stage, tenant_id: tenantId },
          data: {
            title: text,
            is_completed: !!completed,
            is_required: isRequired !== undefined ? !!isRequired : true,
            completed_at: completed ? now : null,
            updated_at: now
          }
        });
        results.push({ id: numericId, action: 'updated' });
      }
    } else if (text) {
      // Create new item only if text is provided
      const created = await prisma.project_delivery_phase_checklist.create({
        data: {
          tenant_id: tenantId,
          project_id: pid,
          stage,
          sort_order: 0,
          title: text,
          is_required: isRequired !== undefined ? !!isRequired : true,
          is_completed: !!completed,
          completed_at: completed ? now : null,
          is_system: false
        }
      });
      results.push({ id: created.id, action: 'created' });
    }
  }

  // Return updated checklist for the stage in frontend format
  const updatedChecklist = await prisma.project_delivery_phase_checklist.findMany({
    where: { project_id: pid, stage, tenant_id: tenantId },
    orderBy: { sort_order: 'asc' }
  });

  return updatedChecklist.map(c => ({
    id: c.id,
    text: c.title,
    completed: !!c.is_completed,
    isRequired: !!c.is_required
  }));
}

/**
 * Delete a checklist item by id.
 */
export async function deleteChecklistItem(itemId, projectId, tenantId) {
  const numericId = parseInt(itemId, 10);
  if (Number.isNaN(numericId)) throw new Error('INVALID_ITEM_ID');

  const pid = parseInt(projectId, 10);
  if (Number.isNaN(pid)) throw new Error('INVALID_PROJECT_ID');

  const deleted = await prisma.project_delivery_phase_checklist.deleteMany({
    where: { id: numericId, project_id: pid, tenant_id: tenantId }
  });

  if (deleted.count === 0) {
    throw new Error('CHECKLIST_ITEM_NOT_FOUND');
  }

  return { deleted: true };
}

/**
 * Advance to a specific stage.
 * Validates stage is valid and direction is forward.
 */
export async function advanceStage(projectId, tenantId, userId, toStage) {
  if (!PROJECT_DELIVERY_STAGES.includes(toStage)) {
    throw new Error('INVALID_STAGE');
  }

  const pid = parseInt(projectId, 10);
  if (Number.isNaN(pid)) throw new Error('INVALID_PROJECT_ID');

  const phase = await prisma.project_delivery_phase.findUnique({
    where: { project_id: pid, tenant_id: tenantId }
  });

  if (!phase) throw new Error('DELIVERY_PHASE_NOT_FOUND');

  const _fromStage = phase.current_stage;

  // Gate: check required templates before advancing
  const requiredCheck = await validateStageRequirements(pid, tenantId, phase.current_stage);
  if (requiredCheck.blocked) {
    const err = new Error('MISSING_REQUIRED_ARTIFACTS');
    err.missing = requiredCheck.missing;
    throw err;
  }

  const currentIndex = STAGE_INDEX[phase.current_stage];
  const targetIndex = STAGE_INDEX[toStage];

  // Validate direction: can only advance forward
  if (targetIndex <= currentIndex) {
    throw new Error('INVALID_STAGE_DIRECTION');
  }

  const now = new Date();

  // Build update data with stage_entered_at timestamp
  const updateData = {
    current_stage: toStage,
    updated_at: now
  };

  // Set the entered_at timestamp for the target stage
  const enteredAtField = `${toStage}_entered_at`;
  updateData[enteredAtField] = now;

  // Create transition record and update phase in a transaction
  await prisma.$transaction([
    prisma.project_delivery_phase.update({
      where: { project_id: pid, tenant_id: tenantId },
      data: updateData
    }),
    prisma.project_delivery_phase_transitions.create({
      data: {
        tenant_id: tenantId,
        project_id: pid,
        from_stage: phase.current_stage,
        to_stage: toStage,
        user_id: userId != null ? parseInt(userId, 10) : null
      }
    })
  ]);

  return getDeliveryPhaseFull(projectId, tenantId);
}

/**
 * Mark the delivery phase as completed (sets phase_completed_at).
 */
export async function completePhase(projectId, tenantId) {
  const pid = parseInt(projectId, 10);
  if (Number.isNaN(pid)) throw new Error('INVALID_PROJECT_ID');

  const phase = await prisma.project_delivery_phase.findUnique({
    where: { project_id: pid, tenant_id: tenantId }
  });
  if (!phase) throw new Error('DELIVERY_PHASE_NOT_FOUND');

  await prisma.project_delivery_phase.update({
    where: { project_id: pid, tenant_id: tenantId },
    data: { phase_completed_at: new Date(), updated_at: new Date() }
  });

  return { success: true };
}

/**
 * Create a rich text template.
 */
export async function createRichTextTemplate(tenantId, { stage, title, sort_order, is_required, placeholder }) {
  validateStage(stage);
  if (!title?.trim()) throw new Error('TITLE_REQUIRED');

  try {
    return await prisma.project_delivery_phase_rich_text_templates.create({
      data: {
        tenant_id: tenantId,
        stage,
        title: title.trim(),
        sort_order: Number(sort_order) || 0,
        is_required: Boolean(is_required),
        placeholder: placeholder || null
      }
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY' || err.message?.includes('Unique constraint')) {
      throw new Error('DUPLICATE_SORT_ORDER');
    }
    throw err;
  }
}

export async function updateRichTextTemplate(tenantId, templateId, { title, sort_order, is_required, placeholder }) {
  const existing = await prisma.project_delivery_phase_rich_text_templates.findFirst({
    where: { id: templateId, tenant_id: tenantId }
  });
  if (!existing) throw new Error('TEMPLATE_NOT_FOUND');

  if (title !== undefined && !title?.trim()) throw new Error('TITLE_REQUIRED');

  try {
    return await prisma.project_delivery_phase_rich_text_templates.update({
      where: { id: templateId },
      data: {
        ...(title !== undefined && { title: title.trim() }),
        ...(sort_order !== undefined && { sort_order: Number(sort_order) }),
        ...(is_required !== undefined && { is_required: Boolean(is_required) }),
        ...(placeholder !== undefined && { placeholder: placeholder || null })
      }
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new Error('DUPLICATE_SORT_ORDER');
    throw err;
  }
}

export async function deleteRichTextTemplate(tenantId, templateId) {
  const template = await prisma.project_delivery_phase_rich_text_templates.findUnique({
    where: { id: templateId }
  });
  if (!template) throw new Error('TEMPLATE_NOT_FOUND');
  if (template.tenant_id !== tenantId) throw new Error('TEMPLATE_NOT_FOUND');

  const inUse = await prisma.project_delivery_phase_outputs.findFirst({
    where: { template_id: templateId, is_from_template: true }
  });
  if (inUse) throw new Error('TEMPLATE_IN_USE');

  await prisma.project_delivery_phase_rich_text_templates.delete({
    where: { id: templateId }
  });
  return { deleted: true };
}

export async function getRichTextTemplates(tenantId, filters = {}) {
  const where = { tenant_id: tenantId };
  if (filters.stage) {
    validateStage(filters.stage);
    where.stage = filters.stage;
  }
  return prisma.project_delivery_phase_rich_text_templates.findMany({
    where,
    orderBy: [{ stage: 'asc' }, { sort_order: 'asc' }]
  });
}

export async function createDocumentTemplate(tenantId, { stage, title, sort_order, is_required, allowed_extensions, max_file_count }) {
  validateStage(stage);
  if (!title?.trim()) throw new Error('TITLE_REQUIRED');

  const exts = (allowed_extensions || 'pdf,docx,xlsx,md').split(',').map(e => e.trim().toLowerCase());
  for (const ext of exts) {
    if (!STAGE_ALLOWED_EXTENSIONS.includes(ext)) {
      throw new Error(`INVALID_EXTENSION: ${ext}`);
    }
  }

  try {
    return await prisma.project_delivery_phase_document_templates.create({
      data: {
        tenant_id: tenantId,
        stage,
        title: title.trim(),
        sort_order: Number(sort_order) || 0,
        is_required: Boolean(is_required),
        allowed_extensions: exts.join(','),
        max_file_count: Number(max_file_count) || 10
      }
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new Error('DUPLICATE_SORT_ORDER');
    throw err;
  }
}

export async function updateDocumentTemplate(tenantId, templateId, { title, sort_order, is_required, allowed_extensions, max_file_count }) {
  const existing = await prisma.project_delivery_phase_document_templates.findFirst({
    where: { id: templateId, tenant_id: tenantId }
  });
  if (!existing) throw new Error('TEMPLATE_NOT_FOUND');

  if (title !== undefined && !title?.trim()) throw new Error('TITLE_REQUIRED');

  if (allowed_extensions !== undefined) {
    const exts = allowed_extensions.split(',').map(e => e.trim().toLowerCase());
    for (const ext of exts) {
      if (!STAGE_ALLOWED_EXTENSIONS.includes(ext)) {
        throw new Error(`INVALID_EXTENSION: ${ext}`);
      }
    }
  }

  try {
    return await prisma.project_delivery_phase_document_templates.update({
      where: { id: templateId },
      data: {
        ...(title !== undefined && { title: title.trim() }),
        ...(sort_order !== undefined && { sort_order: Number(sort_order) }),
        ...(is_required !== undefined && { is_required: Boolean(is_required) }),
        ...(allowed_extensions !== undefined && { allowed_extensions: allowed_extensions.split(',').map(e => e.trim().toLowerCase()).join(',') }),
        ...(max_file_count !== undefined && { max_file_count: Number(max_file_count) })
      }
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new Error('DUPLICATE_SORT_ORDER');
    throw err;
  }
}

export async function deleteDocumentTemplate(tenantId, templateId) {
  const template = await prisma.project_delivery_phase_document_templates.findUnique({
    where: { id: templateId }
  });
  if (!template) throw new Error('TEMPLATE_NOT_FOUND');
  if (template.tenant_id !== tenantId) throw new Error('TEMPLATE_NOT_FOUND');

  const inUse = await prisma.project_delivery_phase_attachments.findFirst({
    where: { template_id: templateId, is_from_template: true }
  });
  if (inUse) throw new Error('TEMPLATE_IN_USE');

  await prisma.project_delivery_phase_document_templates.delete({
    where: { id: templateId }
  });
  return { deleted: true };
}

export async function getDocumentTemplates(tenantId, filters = {}) {
  const where = { tenant_id: tenantId };
  if (filters.stage) {
    validateStage(filters.stage);
    where.stage = filters.stage;
  }
  return prisma.project_delivery_phase_document_templates.findMany({
    where,
    orderBy: [{ stage: 'asc' }, { sort_order: 'asc' }]
  });
}

export async function getTemplatesForStage(tenantId, stage) {
  validateStage(stage);
  const [richTemplates, docTemplates] = await Promise.all([
    prisma.project_delivery_phase_rich_text_templates.findMany({
      where: { tenant_id: tenantId, stage },
      orderBy: { sort_order: 'asc' }
    }),
    prisma.project_delivery_phase_document_templates.findMany({
      where: { tenant_id: tenantId, stage },
      orderBy: { sort_order: 'asc' }
    })
  ]);

  return {
    richText: richTemplates.map(t => ({ ...t, type: 'rich_text' })),
    documents: docTemplates.map(t => ({ ...t, type: 'document' }))
  };
}

export async function createStageAttachment(projectId, tenantId, stage, data) {
  const pid = parseInt(projectId, 10);
  if (Number.isNaN(pid)) throw new Error('INVALID_PROJECT_ID');
  validateStage(stage);

  const { template_id, name, file_path, file_type, file_size } = data;

  if (template_id) {
    const phase = await prisma.project_delivery_phase.findUnique({
      where: { project_id: pid, tenant_id: tenantId }
    });
    if (!phase) throw new Error('DELIVERY_PHASE_NOT_FOUND');
    const currentIndex = STAGE_INDEX[phase.current_stage];
    const targetIndex = STAGE_INDEX[stage];
    if (targetIndex < currentIndex) throw new Error('ARTIFACT_LOCKED');

    const docTemplate = await prisma.project_delivery_phase_document_templates.findUnique({
      where: { id: template_id, tenant_id: tenantId }
    });
    if (!docTemplate) throw new Error('TEMPLATE_NOT_FOUND');
    const allowed = docTemplate.allowed_extensions.split(',').map(e => e.trim().toLowerCase());
    const ext = (file_type || 'pdf').toLowerCase().replace('.', '');
    if (!allowed.includes(ext)) {
      throw new Error(`INVALID_FILE_TYPE: allowed: ${allowed.join(',')}`);
    }

    const currentCount = await prisma.project_delivery_phase_attachments.count({
      where: { project_id: pid, stage, template_id }
    });
    if (currentCount >= docTemplate.max_file_count) {
      throw new Error('MAX_FILE_COUNT_EXCEEDED');
    }
  }

  return prisma.project_delivery_phase_attachments.create({
    data: {
      tenant_id: tenantId,
      project_id: pid,
      stage,
      template_id: template_id || null,
      is_from_template: Boolean(template_id),
      name,
      file_path,
      file_type,
      file_size: file_size ? BigInt(file_size) : null
    }
  });
}

export async function deleteStageAttachment(projectId, tenantId, attachmentId) {
  const attachment = await prisma.project_delivery_phase_attachments.findUnique({
    where: { id: attachmentId }
  });
  if (!attachment) throw new Error('ATTACHMENT_NOT_FOUND');
  if (attachment.project_id !== parseInt(projectId, 10)) throw new Error('FORBIDDEN');
  if (attachment.is_from_template) {
    const phase = await prisma.project_delivery_phase.findUnique({
      where: { project_id: attachment.project_id, tenant_id: tenantId }
    });
    const currentIndex = STAGE_INDEX[phase.current_stage];
    const targetIndex = STAGE_INDEX[attachment.stage];
    if (targetIndex < currentIndex) throw new Error('ARTIFACT_LOCKED');
  }

  await prisma.project_delivery_phase_attachments.delete({ where: { id: attachmentId } });
  return { deleted: true };
}

const STAGE_LABELS = {
  pre_poc: 'Pre-POC',
  poc: 'POC',
  pre_prod: 'Pre-Production',
  prod: 'Production',
  maintenance: 'Maintenance'
};

/**
 * Generate markdown export of delivery phase data.
 * @param {object} data - Full delivery phase data from getDeliveryPhaseFull
 * @param {string|null} stage - Optional stage filter, null for all stages
 * @returns {string} Markdown formatted text
 */
export function generateMarkdown(data, stage = null) {
  const { currentStage, stages, outputs, checklists, transitions, attachments } = data;
  const lines = [];

  lines.push('# Delivery Phase Export\n');

  // Stage summary
  lines.push('## Stage Summary\n');
  const stageList = stage ? [stage] : PROJECT_DELIVERY_STAGES;
  for (const s of stageList) {
    const stageInfo = stages[s];
    const label = STAGE_LABELS[s] || s;
    const enteredAt = stageInfo?.enteredAt ? new Date(stageInfo.enteredAt).toLocaleString() : 'Not entered';
    const completedAt = stageInfo?.completedAt ? new Date(stageInfo.completedAt).toLocaleString() : '-';
    const isCurrent = s === currentStage;
    lines.push(`### ${label} ${isCurrent ? '(Current)' : ''}`);
    lines.push(`- Entered: ${enteredAt}`);
    lines.push(`- Completed: ${completedAt}`);
    lines.push('');
  }

  // Transitions history
  if (transitions && transitions.length > 0) {
    lines.push('## Stage Transitions\n');
    lines.push('| From | To | Date | User |');
    lines.push('|------|----|------|------|');
    for (const t of transitions) {
      const date = t.createdAt ? new Date(t.createdAt).toLocaleString() : '-';
      const from = STAGE_LABELS[t.fromStage] || t.fromStage;
      const to = STAGE_LABELS[t.toStage] || t.toStage;
      lines.push(`| ${from} | ${to} | ${date} | ${t.createdBy || '-'} |`);
    }
    lines.push('');
  }

  // Stage details (outputs, checklists, attachments)
  for (const s of stageList) {
    const stageOutputs = outputs[s] || {};
    const stageChecklists = checklists[s] || [];
    const stageAttachments = (attachments && attachments[s]) ? attachments[s] : [];

    const hasContent = Object.keys(stageOutputs).length > 0 ||
                      stageChecklists.length > 0 ||
                      stageAttachments.length > 0;

    if (!hasContent) continue;

    const label = STAGE_LABELS[s] || s;
    lines.push(`## ${label}\n`);

    // Rich text outputs (non-markdown_doc)
    const richTextOutputs = Object.entries(stageOutputs).filter(([key]) => key.startsWith('rich_text_'));
    if (richTextOutputs.length > 0) {
      lines.push('### Rich Text Outputs\n');
      for (const [key, content] of richTextOutputs) {
        const templateId = key.replace('rich_text_', '');
        lines.push(`#### Template ${templateId}`);
        lines.push(content || '*No content*');
        lines.push('');
      }
    }

    // Markdown doc (free-form output)
    if (stageOutputs.markdown_doc) {
      lines.push('### Markdown Document\n');
      lines.push(stageOutputs.markdown_doc);
      lines.push('');
    }

    // Checklists
    if (stageChecklists.length > 0) {
      lines.push('### Checklist\n');
      for (const item of stageChecklists) {
        const checkbox = item.completed ? '[x]' : '[ ]';
        const required = item.isRequired ? ' *(required)*' : '';
        lines.push(`- ${checkbox} ${item.text}${required}`);
      }
      lines.push('');
    }

    // Attachments
    if (stageAttachments.length > 0) {
      lines.push('### Attachments\n');
      for (const att of stageAttachments) {
        lines.push(`- [${att.name}](${att.filePath})`);
        if (att.note) lines.push(`  - Note: ${att.note}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}
