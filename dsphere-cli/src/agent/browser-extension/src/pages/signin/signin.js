import { state } from '../../core/state.js';
import { ui } from '../../core/dom.js';
import { send } from '../../core/bridge.js';
import { closeMenu } from '../../core/navigation.js';
import { esc } from '../../core/helpers.js';
import { t } from '../../core/i18n.js';

const setSigninStatus = (msg, type = 'info') => {
    ui.signinStatus.textContent = msg;
    ui.signinStatus.className = `signin-status ${type}`;
};

const clearSigninStatus = () => {
    ui.signinStatus.textContent = '';
    ui.signinStatus.className = 'signin-status';
};

const getCodeDigits = () => ui.codeBoxes.querySelectorAll('.signin-code-digit');

const getCodeValue = () =>
    Array.from(getCodeDigits()).map(d => d.value).join('');

const clearCodeDigits = () =>
    getCodeDigits().forEach(d => { d.value = ''; });

const maskEmail = (email) => {
    const [local, domain] = email.split('@');
    if (!domain) return email;
    const maskedLocal = local[0] + '*'.repeat(Math.max(local.length - 1, 1));
    const parts = domain.split('.');
    const maskedDomain = parts[0][0] + '*'.repeat(Math.max(parts[0].length - 1, 1));
    return `${maskedLocal}@${maskedDomain}.${parts.slice(1).join('.')}`;
};

const showEmailStep = () => {
    ui.signinStepEmail.removeAttribute('hidden');
    ui.signinStepCode.setAttribute('hidden', '');
};

const showCodeStep = () => {
    ui.signinStepEmail.setAttribute('hidden', '');
    ui.signinStepCode.removeAttribute('hidden');
    clearCodeDigits();
    const first = getCodeDigits()[0];
    if (first) first.focus();
};

const clearTenantSelectionPanel = () => {
    ui.tenantOptions && (ui.tenantOptions.innerHTML = '');
    ui.tenantContinueBtn && (ui.tenantContinueBtn.disabled = true);
    ui.tenantSelectPanel?.setAttribute('hidden', '');
};

const resetSigninForms = () => {
    clearSigninStatus();
    ui.emailCodeEmail.value = '';
    clearCodeDigits();
    clearTenantSelectionPanel();
    showEmailStep();
    ui.sendCodeBtn.disabled = false;
    ui.verifyCodeBtn.disabled = false;
    ui.signinMainBtn.disabled = false;
};

const showSigninView = () => {
    resetSigninForms();
    ui.signinView.removeAttribute('hidden');
};

export const initSignin = (refreshSession, toggleSettingsPanel) => {
    let selectedTenantId = '';

    const setSelectedTenant = (tenantId) => {
        selectedTenantId = String(tenantId || '').trim();
        const options = ui.tenantOptions?.querySelectorAll('.signin-tenant-option') || [];
        options.forEach((opt) => {
            const isActive = String(opt.getAttribute('data-tenant-id') || '').trim() === selectedTenantId;
            opt.classList.toggle('active', isActive);
        });
        if (ui.tenantContinueBtn) ui.tenantContinueBtn.disabled = !selectedTenantId;
    };

    const showTenantSelectionPanel = (tenants) => {
        selectedTenantId = '';
        if (!ui.tenantOptions || !ui.tenantSelectPanel) return;
        ui.tenantOptions.innerHTML = '';
        const list = Array.isArray(tenants) ? tenants : [];
        list.forEach((tenant, idx) => {
            const tenantId = String(tenant?.id || '').trim();
            if (!tenantId) return;
            const tenantName = String(tenant?.name || tenant?.slug || tenantId || `Tenant ${idx + 1}`);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'signin-tenant-option';
            button.setAttribute('data-tenant-id', tenantId);
            button.innerHTML = `<span class="signin-tenant-name">${esc(tenantName)}</span><span class="signin-tenant-meta">${esc(tenantId)}</span>`;
            button.addEventListener('click', () => setSelectedTenant(tenantId));
            ui.tenantOptions.appendChild(button);
        });
        ui.tenantContinueBtn && (ui.tenantContinueBtn.disabled = true);
        ui.tenantSelectPanel.removeAttribute('hidden');
    };

    /* ── Code digit box behaviour ── */
    const digits = getCodeDigits();
    digits.forEach((input, idx) => {
        input.addEventListener('input', () => {
            const val = input.value.replace(/\D/g, '');
            input.value = val.slice(0, 1);
            if (val && idx < digits.length - 1) digits[idx + 1].focus();
            if (getCodeValue().length === digits.length) ui.verifyCodeBtn.click();
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !input.value && idx > 0) {
                digits[idx - 1].focus();
            }
        });
        input.addEventListener('paste', (e) => {
            e.preventDefault();
            const paste = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, digits.length);
            paste.split('').forEach((ch, i) => {
                if (digits[i]) digits[i].value = ch;
            });
            const next = Math.min(paste.length, digits.length - 1);
            digits[next].focus();
            if (paste.length === digits.length) ui.verifyCodeBtn.click();
        });
    });

    /* ── Open sign-in view from menu ── */
    ui.signinBtn.addEventListener('click', () => {
        closeMenu();
        resetSigninForms();
        ui.settingsView.setAttribute('hidden', '');
        ui.cliGuideView.setAttribute('hidden', '');
        ui.aiConfigView.setAttribute('hidden', '');
        ui.welcomeView.setAttribute('hidden', '');
        ui.chatMessages.setAttribute('hidden', '');
        state.settingsOpen = false;
        state.cliGuideOpen = false;
        state.aiConfigOpen = false;
        showSigninView();
    });

    /* ── Sign out ── */
    ui.signoutBtn.addEventListener('click', async () => {
        closeMenu();
        try {
            await send('auth.signout');
            await refreshSession();
        } catch (e) {
            console.warn('[sidepanel] sign-out error:', e);
        }
    });

    /* ── OAuth ── */
    ui.signinMainBtn.addEventListener('click', async () => {
        ui.signinMainBtn.disabled = true;
        clearSigninStatus();
        try {
            clearTenantSelectionPanel();
            await send('auth.signin');
            await refreshSession();
        } catch (e) {
            if (e?.code === 'TENANT_SELECTION_REQUIRED' && Array.isArray(e?.details?.tenants)) {
                showTenantSelectionPanel(e.details.tenants);
                setSigninStatus(t('signin.tenantSelect.required'), 'info');
            } else {
                setSigninStatus(e?.message || t('signin.oauthFail'), 'error');
            }
        } finally {
            ui.signinMainBtn.disabled = false;
        }
    });

    ui.tenantContinueBtn?.addEventListener('click', async () => {
        if (!selectedTenantId) {
            setSigninStatus(t('signin.tenantSelect.required'), 'error');
            return;
        }
        ui.tenantContinueBtn.disabled = true;
        clearSigninStatus();
        try {
            await send('auth.signin', { tenantId: selectedTenantId });
            await refreshSession();
        } catch (e) {
            setSigninStatus(e?.message || t('signin.oauthFail'), 'error');
            ui.tenantContinueBtn.disabled = false;
        }
    });

    ui.tenantCancelBtn?.addEventListener('click', () => {
        selectedTenantId = '';
        clearTenantSelectionPanel();
        clearSigninStatus();
    });

    /* ── Send code (Continue button) ── */
    ui.sendCodeBtn.addEventListener('click', async () => {
        const email = ui.emailCodeEmail.value.trim();
        if (!email) { setSigninStatus(t('signin.enterEmail'), 'error'); return; }
        ui.sendCodeBtn.disabled = true;
        clearSigninStatus();
        setSigninStatus(t('signin.sendingCode'), 'info');
        try {
            await send('auth.sendCode', { email });
            const masked = maskEmail(email);
            ui.codeHint.innerHTML =
                `${esc(t('signin.codeSent'))}<br/>${esc(t('signin.checkInbox'))} <strong>${esc(masked)}</strong>`;
            showCodeStep();
            setSigninStatus(t('signin.codeSentOk'), 'success');
        } catch (e) {
            setSigninStatus(e?.message || t('signin.sendCodeFail'), 'error');
        } finally {
            ui.sendCodeBtn.disabled = false;
        }
    });

    /* ── Verify code ── */
    ui.verifyCodeBtn.addEventListener('click', async () => {
        const email = ui.emailCodeEmail.value.trim();
        const code = getCodeValue();
        if (code.length < digits.length) { setSigninStatus(t('signin.enterCode'), 'error'); return; }
        ui.verifyCodeBtn.disabled = true;
        clearSigninStatus();
        setSigninStatus(t('signin.verifying'), 'info');
        try {
            await send('auth.verifyCode', { email, code });
            await refreshSession();
        } catch (e) {
            setSigninStatus(e?.message || t('signin.invalidCode'), 'error');
        } finally {
            ui.verifyCodeBtn.disabled = false;
        }
    });

    /* ── Back to email step ── */
    ui.codeBackBtn.addEventListener('click', () => {
        showEmailStep();
        ui.emailCodeEmail.focus();
        clearSigninStatus();
    });

    /* ── Enter key on email input ── */
    ui.emailCodeEmail.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); ui.sendCodeBtn.click(); }
    });

    /* ── Settings link ── */
    ui.signinSettingsLink.addEventListener('click', () => {
        toggleSettingsPanel();
    });
};
