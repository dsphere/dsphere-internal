import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { send } from '../../core/bridge.js';
import { esc } from '../../core/helpers.js';
import { closeAllInlinePanels, restoreDefaultView } from '../../core/navigation.js';

const MODULE_DISPLAY = {
    web_ai_chat:                    { name: 'Web AI Chat',              group: 'Application' },
    feishu_ai:                      { name: 'Feishu AI',                group: 'Application' },
    rd_task_optimize:               { name: 'RD Task Optimize',         group: 'Application' },
    qa_automation:                  { name: 'QA Automation',            group: 'Application' },
    hr_certificate_parse:           { name: 'HR Certificate Parse',     group: 'Application', multimodal: true },
    invoice_text_parse:             { name: 'Invoice Text Parse',       group: 'Application' },
    invoice_image_parse:            { name: 'Invoice Image Parse',      group: 'Application', multimodal: true },
    recruitment_resume:             { name: 'Recruitment Resume',       group: 'Application' },
    recruitment_evaluate:           { name: 'Recruitment Evaluate',     group: 'Application' },
    report_summary:                 { name: 'Report Summary',           group: 'Application' },
    product_requirement_doc:        { name: 'Product Requirement Doc',  group: 'Application' },
    rd_task_translate:              { name: 'RD Task Translate',        group: 'Application' },
    prd_risk_evaluate:              { name: 'PRD Risk Evaluate',        group: 'Application' },
    dsphere_cli_default:            { name: 'CLI Default',              group: 'DSphere CLI' },
    dsphere_cli_skill_match:        { name: 'CLI Skill Match',          group: 'DSphere CLI' },
    dsphere_cli_unknown_command_plan: { name: 'CLI Unknown Command',    group: 'DSphere CLI' },
    dsphere_cli_code_plan:          { name: 'CLI Code Plan',            group: 'DSphere CLI' },
    dsphere_cli_browser_plan:       { name: 'CLI Browser Plan',         group: 'DSphere CLI' },
    dsphere_cli_terminal_plan:      { name: 'CLI Terminal Plan',        group: 'DSphere CLI' },
    dsphere_cli_filesystem_plan:    { name: 'CLI Filesystem Plan',      group: 'DSphere CLI' },
    dsphere_cli_extension_plan_step:{ name: 'CLI Extension Plan',       group: 'DSphere CLI' },
    dsphere_cli_dom_clean:          { name: 'CLI DOM Clean',            group: 'DSphere CLI' },
    dsphere_cli_computer_task_plan: { name: 'CLI Computer Task Plan',   group: 'DSphere CLI' },
};

const CATEGORY_OPTIONS = ['Coding', 'Design', 'Chat', 'Plan', 'Image', 'Video', 'Automation'];

const toTitleCase = (s) => String(s || '').replace(/\b\w/g, (c) => c.toUpperCase());

let aiConfigModelsCache = null;
let aiConfigAssignmentsCache = null;
let aiConfigResolutionCache = null;
let formVisible = false;
let editingModel = null;

/* ── helpers ── */
const normalizeModel = (m) => ({
    provider: String(m.provider || '').trim(),
    providerDisplay: toTitleCase(m.provider || ''),
    modelName: m.model_name || m.modelName || '',
    isActive: m.is_active === true || m.is_active === 1 || m.isActive === true,
    hasKey: m.has_key === true || m.has_key === 1 || m.hasKey === true,
    categories: Array.isArray(m.categories) ? m.categories : [],
    baseUrl: m.base_url || m.baseUrl || '',
});

const formatError = (e) => {
    const msg = e?.message || String(e || 'Unknown error');
    if (/403|forbidden|permission/i.test(msg)) return 'You need SETTINGS permission to manage AI models. Contact your admin.';
    if (/409|duplicate|ER_DUP_ENTRY/i.test(msg)) return 'A model with this provider and name already exists.';
    return msg;
};

/* ── Model list rendering ── */
const renderModelsTab = (models) => {
    let html = '<button class="ai-model-add-btn" data-action="add-model" type="button">+ Add Model</button>';
    if (!models || models.length === 0) {
        html += '<div class="ai-config-empty">No AI models configured yet.</div>';
        ui.aiModelsList.innerHTML = html;
        return;
    }
    html += models.map((raw) => {
        const m = normalizeModel(raw);
        const statusCls = m.isActive ? 'active' : 'inactive';
        const statusDot = m.isActive ? '●' : '○';
        const statusLabel = m.isActive ? 'Active' : 'Inactive';

        let metaParts = '';
        if (m.baseUrl) metaParts += `<span><span class="ai-model-meta-label">URL</span>${esc(m.baseUrl.length > 40 ? m.baseUrl.slice(0, 37) + '...' : m.baseUrl)}</span>`;
        metaParts += `<span><span class="ai-model-meta-label">API Key</span>${m.hasKey ? 'Configured' : 'Missing'}</span>`;

        const catBadges = m.categories.map((c) => `<span class="ai-model-cat-badge">${esc(c)}</span>`).join('');
        const toggleLabel = m.isActive ? 'Deactivate' : 'Activate';
        const toggleCls = m.isActive ? 'ai-act-deactivate' : 'ai-act-activate';

        return `<div class="ai-model-card" data-provider="${esc(m.provider)}" data-model="${esc(m.modelName)}">
            <div class="ai-model-card-header">
                <div><span class="ai-model-provider">${esc(m.providerDisplay)}</span><span class="ai-model-name">${esc(m.modelName)}</span></div>
                <span class="ai-model-status ${statusCls}">${statusDot} ${statusLabel}</span>
            </div>
            <div class="ai-model-meta">${metaParts}</div>
            ${catBadges ? `<div class="ai-model-categories">${catBadges}</div>` : ''}
            <div class="ai-model-card-actions">
                <button class="ai-card-action-btn" data-action="edit-model" type="button" title="Edit">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                    Edit
                </button>
                <button class="ai-card-action-btn ${toggleCls}" data-action="toggle-active" type="button">${toggleLabel}</button>
                <button class="ai-card-action-btn ai-act-delete" data-action="delete-model" type="button" title="Delete">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    Delete
                </button>
            </div>
        </div>`;
    }).join('');
    ui.aiModelsList.innerHTML = html;
};

/* ── Model form rendering ── */
const renderModelForm = (model) => {
    const isEdit = Boolean(model);
    const m = model ? normalizeModel(model) : { provider: '', modelName: '', baseUrl: '', categories: [], hasKey: false };
    const title = isEdit ? 'Edit Model' : 'Add Model';
    const selectedCats = new Set(m.categories.map(c => c.trim()));

    const catsHtml = CATEGORY_OPTIONS.map((cat) => {
        const sel = selectedCats.has(cat) ? ' selected' : '';
        return `<button class="ai-cat-chip${sel}" data-cat="${esc(cat)}" type="button">${esc(cat)}</button>`;
    }).join('');

    const keyHint = isEdit ? ' (leave empty to keep existing)' : '';

    ui.aiModelsList.innerHTML = `
        <div class="ai-model-form">
            <div class="ai-model-form-title">${title}</div>
            <label class="ai-form-label">Provider <span class="ai-form-req">*</span></label>
            <input class="ai-form-input" id="aim-provider" type="text" value="${esc(m.provider)}" placeholder="e.g. deepseek, openai, tongyi" autocomplete="off" />
            <label class="ai-form-label">Model Name <span class="ai-form-req">*</span></label>
            <input class="ai-form-input" id="aim-model-name" type="text" value="${esc(m.modelName)}" placeholder="e.g. deepseek-chat, gpt-4o" autocomplete="off" />
            <label class="ai-form-label">API Key${keyHint}</label>
            <div class="ai-form-key-row">
                <input class="ai-form-input ai-form-key-input" id="aim-api-key" type="password" placeholder="${isEdit && m.hasKey ? '••••••••' : 'sk-...'}" autocomplete="off" />
                <button class="ai-form-key-toggle" id="aim-key-toggle" type="button" title="Show/hide key">👁</button>
            </div>
            <label class="ai-form-label">Base URL</label>
            <input class="ai-form-input" id="aim-base-url" type="text" value="${esc(m.baseUrl)}" placeholder="https://api.openai.com/v1" autocomplete="off" />
            <label class="ai-form-label">Categories</label>
            <div class="ai-cat-chips" id="aim-categories">${catsHtml}</div>
            <div class="ai-form-status" id="aim-status"></div>
            <div class="ai-model-form-actions">
                <button class="ai-form-btn ai-form-btn-secondary" data-action="form-cancel" type="button">Cancel</button>
                <button class="ai-form-btn ai-form-btn-outline" data-action="form-test" type="button">Test</button>
                <button class="ai-form-btn ai-form-btn-primary" data-action="form-save" type="button">Save</button>
            </div>
        </div>`;
    formVisible = true;
    editingModel = model || null;
};

const getFormData = () => {
    const provider = (document.getElementById('aim-provider')?.value || '').trim();
    const modelName = (document.getElementById('aim-model-name')?.value || '').trim();
    const apiKey = (document.getElementById('aim-api-key')?.value || '');
    const baseUrl = (document.getElementById('aim-base-url')?.value || '').trim();
    const chips = document.querySelectorAll('#aim-categories .ai-cat-chip.selected');
    const categories = Array.from(chips).map(c => c.dataset.cat);
    return { provider, modelName, apiKey, baseUrl, categories };
};

const setFormStatus = (msg, type = 'info') => {
    const el = document.getElementById('aim-status');
    if (!el) return;
    el.textContent = msg;
    el.className = `ai-form-status ${type}`;
};

const closeForm = () => {
    formVisible = false;
    editingModel = null;
    renderModelsTab(aiConfigModelsCache);
};

/* ── Form actions ── */
const handleFormSave = async () => {
    const fd = getFormData();
    if (!fd.provider) { setFormStatus('Provider is required.', 'error'); return; }
    if (!fd.modelName) { setFormStatus('Model name is required.', 'error'); return; }
    if (!editingModel && !fd.apiKey) { setFormStatus('API key is required for new models.', 'error'); return; }

    const payload = {
        provider: fd.provider,
        modelName: fd.modelName,
        baseUrl: fd.baseUrl,
        categories: fd.categories,
        isActive: editingModel ? undefined : false,
    };
    if (fd.apiKey) payload.apiKey = fd.apiKey;
    if (editingModel) {
        payload.originalProvider = normalizeModel(editingModel).provider;
        payload.originalModelName = normalizeModel(editingModel).modelName;
    }

    setFormStatus('Saving...', 'info');
    try {
        await send('aiConfig.save', payload);
        setFormStatus('Saved successfully!', 'success');
        await loadAiConfigData();
        setTimeout(closeForm, 600);
    } catch (e) {
        setFormStatus(formatError(e), 'error');
    }
};

const handleFormTest = async () => {
    const fd = getFormData();
    if (!fd.provider) { setFormStatus('Provider is required for test.', 'error'); return; }
    if (!fd.modelName) { setFormStatus('Model name is required for test.', 'error'); return; }
    if (!fd.baseUrl) { setFormStatus('Base URL is required for connectivity test.', 'error'); return; }

    const payload = { provider: fd.provider, modelName: fd.modelName, baseUrl: fd.baseUrl };
    if (fd.apiKey) payload.apiKey = fd.apiKey;

    setFormStatus('Testing connectivity...', 'info');
    try {
        const result = await send('aiConfig.testConnectivity', payload);
        const ok = result?.success || result?.ok;
        if (ok) setFormStatus('Connectivity test passed!', 'success');
        else setFormStatus(result?.message || 'Connectivity test failed.', 'error');
    } catch (e) {
        setFormStatus(formatError(e), 'error');
    }
};

const handleToggleActive = async (provider, modelName, currentlyActive) => {
    try {
        await send('aiConfig.toggleActive', { provider, modelName, isActive: !currentlyActive });
        await loadAiConfigData();
    } catch (e) {
        alert(formatError(e));
    }
};

const handleDeleteModel = async (provider, modelName) => {
    if (!confirm(`Delete model "${provider} / ${modelName}"? This cannot be undone.`)) return;
    try {
        await send('aiConfig.delete', { provider, modelName });
        await loadAiConfigData();
    } catch (e) {
        alert(formatError(e));
    }
};

/* ── Assignments rendering (editable) ── */
const renderAssignmentsTab = (assignments, resolution, models) => {
    if (!assignments || Object.keys(assignments).length === 0) {
        ui.aiAssignmentsList.innerHTML = '<div class="ai-config-empty">No module assignments found.</div>';
        return;
    }

    const activeModels = (models || []).map(normalizeModel).filter(m => m.isActive && m.hasKey);

    const buildOptions = (currentValue) => {
        let opts = `<option value="">Use Default</option>`;
        for (const m of activeModels) {
            const val = `${m.provider.toLowerCase()}::${m.modelName}`;
            const sel = val === currentValue ? ' selected' : '';
            opts += `<option value="${esc(val)}"${sel}>${esc(m.providerDisplay)} / ${esc(m.modelName)}</option>`;
        }
        if (currentValue && !opts.includes(`value="${esc(currentValue)}" selected`)) {
            opts += `<option value="${esc(currentValue)}" selected>${esc(currentValue)} (current)</option>`;
        }
        return opts;
    };

    const groups = {};
    const groupOrder = ['Application', 'DSphere CLI', 'Other'];

    for (const [key, value] of Object.entries(assignments)) {
        const meta = MODULE_DISPLAY[key] || { name: key, group: 'Other' };
        const group = meta.group || 'Other';
        if (!groups[group]) groups[group] = [];
        groups[group].push({ key, name: meta.name, multimodal: meta.multimodal, value: value || '' });
    }

    const sortedGroups = Object.keys(groups).sort((a, b) => {
        const ai = groupOrder.indexOf(a);
        const bi = groupOrder.indexOf(b);
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });

    let html = '';
    for (const groupName of sortedGroups) {
        const rows = groups[groupName];
        html += `<div class="ai-assign-group"><div class="ai-assign-group-title">${esc(groupName)}</div>`;
        for (const row of rows) {
            const opts = buildOptions(row.value);
            html += `<div class="ai-assign-row">
                <div class="ai-assign-module">
                    <div class="ai-assign-module-name">${esc(row.name)}${row.multimodal ? ' <span style="font-size:10px;color:#94a3b8">(multimodal)</span>' : ''}</div>
                </div>
                <select class="ai-assign-select" data-module="${esc(row.key)}">${opts}</select>
            </div>`;
        }
        html += '</div>';
    }
    html += `<div class="ai-assign-save-bar">
        <div class="ai-assign-save-status" id="assign-save-status"></div>
        <button class="ai-form-btn ai-form-btn-primary" data-action="save-assignments" type="button">Save Assignments</button>
    </div>`;
    ui.aiAssignmentsList.innerHTML = html;
};

const handleSaveAssignments = async () => {
    const statusEl = document.getElementById('assign-save-status');
    const selects = ui.aiAssignmentsList.querySelectorAll('.ai-assign-select');
    const body = {};
    selects.forEach(sel => { body[sel.dataset.module] = sel.value; });

    if (statusEl) { statusEl.textContent = 'Saving...'; statusEl.className = 'ai-assign-save-status info'; }
    try {
        await send('aiConfig.saveModuleAssignments', body);
        if (statusEl) { statusEl.textContent = 'Saved!'; statusEl.className = 'ai-assign-save-status success'; }
        await loadAiConfigData();
    } catch (e) {
        if (statusEl) { statusEl.textContent = formatError(e); statusEl.className = 'ai-assign-save-status error'; }
    }
};

/* ── Data loading ── */
const loadAiConfigData = async () => {
    if (!formVisible) ui.aiModelsList.innerHTML = '<div class="ai-config-loading">Loading models...</div>';
    ui.aiAssignmentsList.innerHTML = '<div class="ai-config-loading">Loading assignments...</div>';
    try {
        const [models, assignData] = await Promise.all([
            send('aiConfig.modelDirectory'),
            send('aiConfig.moduleAssignments').catch(() => null)
        ]);
        aiConfigModelsCache = Array.isArray(models) ? models : [];
        aiConfigAssignmentsCache = assignData?.assignments || {};
        aiConfigResolutionCache = assignData?.resolution || {};
        if (!formVisible) renderModelsTab(aiConfigModelsCache);
        renderAssignmentsTab(aiConfigAssignmentsCache, aiConfigResolutionCache, aiConfigModelsCache);
    } catch (e) {
        const errorHtml = `<div class="ai-config-error">
            Failed to load AI model data: ${esc(e?.message || 'Unknown error')}
            <br><button class="ai-config-error-retry" type="button">Retry</button>
        </div>`;
        if (!formVisible) ui.aiModelsList.innerHTML = errorHtml;
        ui.aiAssignmentsList.innerHTML = errorHtml;
    }
};

/* ── View management ── */
const openAiConfigView = () => {
    closeAllInlinePanels();
    ui.moreMenu.setAttribute('hidden', '');
    ui.signinView.setAttribute('hidden', '');
    ui.welcomeView.setAttribute('hidden', '');
    ui.agentWelcomeView.setAttribute('hidden', '');
    ui.chatMessages.setAttribute('hidden', '');
    ui.settingsView.setAttribute('hidden', '');
    ui.cliGuideView.setAttribute('hidden', '');
    state.settingsOpen = false;
    state.cliGuideOpen = false;
    ui.aiConfigView.removeAttribute('hidden');
    ui.inputBar.setAttribute('hidden', '');
    state.aiConfigOpen = true;
    formVisible = false;
    editingModel = null;
    loadAiConfigData();
};

const closeAiConfigView = () => {
    ui.aiConfigView.setAttribute('hidden', '');
    state.aiConfigOpen = false;
    formVisible = false;
    editingModel = null;
    restoreDefaultView();
};

/* ── Delegated click handler ── */
const findCardData = (el) => {
    const card = el.closest('.ai-model-card');
    if (!card) return null;
    const provider = card.dataset.provider;
    const modelName = card.dataset.model;
    const model = (aiConfigModelsCache || []).find(m => {
        const p = String(m.provider || '').trim();
        const n = (m.model_name || m.modelName || '');
        return p === provider && n === modelName;
    });
    return { provider, modelName, model };
};

const handleDelegatedClick = (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'add-model') {
        renderModelForm(null);
        return;
    }
    if (action === 'edit-model') {
        const data = findCardData(btn);
        if (data?.model) renderModelForm(data.model);
        return;
    }
    if (action === 'toggle-active') {
        const data = findCardData(btn);
        if (data) {
            const m = data.model ? normalizeModel(data.model) : null;
            handleToggleActive(data.provider, data.modelName, m?.isActive ?? false);
        }
        return;
    }
    if (action === 'delete-model') {
        const data = findCardData(btn);
        if (data) handleDeleteModel(data.provider, data.modelName);
        return;
    }
    if (action === 'form-cancel') {
        closeForm();
        return;
    }
    if (action === 'form-save') {
        handleFormSave();
        return;
    }
    if (action === 'form-test') {
        handleFormTest();
        return;
    }
    if (action === 'save-assignments') {
        handleSaveAssignments();
        return;
    }

    if (e.target.classList.contains('ai-cat-chip')) {
        e.target.classList.toggle('selected');
        return;
    }
    if (e.target.classList.contains('ai-config-error-retry')) {
        loadAiConfigData();
        return;
    }
};

export const initAiConfig = () => {
    ui.aiConfigBtn.addEventListener('click', () => {
        if (state.aiConfigOpen) closeAiConfigView();
        else openAiConfigView();
    });

    ui.aiConfigClose.addEventListener('click', closeAiConfigView);

    document.querySelectorAll('.ai-config-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
            const tabId = tab.dataset.aitab;
            document.querySelectorAll('.ai-config-tab').forEach((t) => t.classList.remove('active'));
            tab.classList.add('active');
            document.querySelectorAll('.ai-config-tab-content').forEach((el) => {
                if (el.dataset.aitab === tabId) el.removeAttribute('hidden');
                else el.setAttribute('hidden', '');
            });
        });
    });

    ui.aiConfigView.addEventListener('click', handleDelegatedClick);

    ui.aiConfigView.addEventListener('click', (e) => {
        if (e.target.id === 'aim-key-toggle') {
            const inp = document.getElementById('aim-api-key');
            if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
        }
    });
};
