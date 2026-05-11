import { config } from '../../../config.js';
import {
    readSession,
    writeSession,
    clearSession,
    promptInput,
    promptSelect,
    resolveSessionPath,
    getSessionUserId
} from '../../../sessionStore.js';
import { WsClient } from '../../../wsClient.js';
import crypto from 'crypto';
import http from 'http';
import { spawn } from 'child_process';
import {
    withLoading,
    printJson,
    printError,
    printWarn,
    printSuccess,
    printHint,
    printKv,
    c,
    S,
    WHITE,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BR_MAGENTA,
    promptLabel,
    tone,
    printInteractionCue
} from '../../commandHandlers.js';

const BOLD = '\x1b[1m';

const toTitleCase = (value) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

const wsAuthClient = new WsClient();
const OAUTH_CALLBACK_PATH = '/oauth/callback';
const OAUTH_TIMEOUT_MS = 3 * 60 * 1000;
const exitAuthCommand = () => {
    process.exit(0);
};

const serverFetch = async (action, payload) => {
    try {
        const data = await wsAuthClient.request(action, payload || {});
        return { ok: true, status: 200, data };
    } catch (error) {
        const code = String(error?.code || '').toLowerCase();
        const status = code === 'not_found' ? 404 : code === 'bad_request' ? 400 : 500;
        return { ok: false, status, data: { error: error?.message || 'Request failed' } };
    }
};

const toBase64Url = (buffer) => Buffer.from(buffer)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const createPkcePair = () => {
    const codeVerifier = toBase64Url(crypto.randomBytes(32));
    const codeChallenge = toBase64Url(
        crypto.createHash('sha256').update(codeVerifier).digest()
    );
    return { codeVerifier, codeChallenge };
};

const openSystemBrowser = (url) => new Promise((resolve, reject) => {
    const target = String(url || '').trim();
    if (!target) {
        reject(new Error('URL is required'));
        return;
    }
    let command = null;
    let args = [];
    if (process.platform === 'win32') {
        command = 'cmd';
        args = ['/c', 'start', '', target];
    } else if (process.platform === 'darwin') {
        command = 'open';
        args = [target];
    } else {
        command = 'xdg-open';
        args = [target];
    }
    try {
        const child = spawn(command, args, { stdio: 'ignore', detached: true });
        child.on('error', reject);
        child.unref();
        resolve();
    } catch (error) {
        reject(error);
    }
});

const parsePort = (value) => {
    if (value == null || value === '') return 0;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 65535) return 0;
    return Math.floor(parsed);
};

const createOauthCallbackServer = ({ state, preferredPort }) => {
    let settled = false;
    let timeout = null;
    let resolver = null;
    let rejecter = null;

    const callbackPromise = new Promise((resolve, reject) => {
        resolver = resolve;
        rejecter = reject;
    });

    const server = http.createServer((req, res) => {
        const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (requestUrl.pathname !== OAUTH_CALLBACK_PATH) {
            res.statusCode = 404;
            res.end('Not Found');
            return;
        }
        const callbackState = String(requestUrl.searchParams.get('state') || '').trim();
        const callbackCode = String(requestUrl.searchParams.get('code') || '').trim();
        const callbackError = String(requestUrl.searchParams.get('error') || '').trim();
        if (callbackError) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end('<h3>DSphere CLI sign-in failed</h3><p>You can close this window and retry in CLI.</p>');
            if (!settled) {
                settled = true;
                rejecter(new Error(callbackError));
            }
            return;
        }
        if (!callbackCode || !callbackState) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end('<h3>DSphere CLI sign-in failed</h3><p>Missing callback parameters.</p>');
            if (!settled) {
                settled = true;
                rejecter(new Error('Missing OAuth callback parameters'));
            }
            return;
        }
        if (callbackState !== state) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end('<h3>DSphere CLI sign-in failed</h3><p>State mismatch.</p>');
            if (!settled) {
                settled = true;
                rejecter(new Error('OAuth callback state mismatch'));
            }
            return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end('<h3>DSphere CLI sign-in complete</h3><p>You can close this browser window and return to the terminal.</p>');
        if (!settled) {
            settled = true;
            resolver({ code: callbackCode, state: callbackState });
        }
    });

    const close = () => {
        if (timeout) clearTimeout(timeout);
        try {
            server.close();
        } catch {
            // ignore close errors
        }
    };

    const ready = new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(preferredPort, '127.0.0.1', () => {
            const address = server.address();
            const port = address && typeof address === 'object' ? address.port : preferredPort;
            const redirectUri = `http://127.0.0.1:${port}${OAUTH_CALLBACK_PATH}`;
            timeout = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    rejecter(new Error('OAuth browser sign-in timed out'));
                }
            }, OAUTH_TIMEOUT_MS);
            resolve({ redirectUri, close, callbackPromise });
        });
    });

    callbackPromise.finally(close);
    return ready;
};

const completeSignin = (data, email, flags) => {
    const userId = String(data?.id || '').trim();
    if (!userId) {
        printError('Server returned no user ID.');
        process.exit(1);
    }
    const tenantId = String(data?.tenantId || '').trim();
    const tenantSlug = String(data?.tenantSlug || '').trim();
    const session = writeSession({
        userId,
        email: data.email || email,
        name: data.name || '',
        role: data.role || null,
        roles: data.roles || [],
        serverUrl: config.serverUrl,
        ...(tenantId ? { tenantId } : {}),
        ...(tenantSlug ? { tenantSlug } : {})
    });
    if (flags.json) {
        printJson(session);
        return;
    }
    console.log('');
    printSuccess(`Signed in as ${c(WHITE + BOLD, session.name || session.email)}`);
    console.log('');
    printKv('Name', c(WHITE, session.name));
    printKv('Email', c(BR_CYAN, session.email));
    printKv('Role', session.role ? c(BR_MAGENTA, session.role) : c(GRAY, '(none)'));
    printKv('Server', c(GRAY, session.serverUrl));
    if (session.tenantId) printKv('Tenant Id', c(GRAY, session.tenantId));
    if (session.tenantSlug) printKv('Tenant Slug', c(GRAY, session.tenantSlug));
    printKv('Session', c(GRAY, resolveSessionPath()));
    console.log('');
    printHint(`Session saved ${c(GRAY, S.bullet)} auto-used for future commands.`);
    console.log();
};

const chooseTenantInteractive = async (tenants, flags) => {
    const options = Array.isArray(tenants) ? tenants : [];
    if (options.length === 0) {
        printError('No tenant options were returned by server.');
        process.exit(1);
    }
    if (flags.json) {
        printError('Tenant selection is required; rerun without --json to select tenant interactively.');
        process.exit(1);
    }
    const menuOptions = options.map((tenant, idx) => {
        const index = idx + 1;
        const name = String(tenant?.name || tenant?.slug || tenant?.id || `Tenant ${index}`);
        const id = String(tenant?.id || '').trim();
        return {
            value: id || String(index),
            label: `${name}${id ? ` (${id})` : ''}`
        };
    });
    if (process.stdin.isTTY && process.stdout.isTTY) {
        printInteractionCue({
            stage: 'TENANT',
            title: 'Multiple tenant memberships detected',
            hint: 'Choose the tenant for this CLI session.',
            step: 2,
            total: 3
        });
        const selected = await promptSelect(
            tone('text', 'Select tenant'),
            menuOptions,
            { defaultIndex: 0, hint: tone('muted', 'Use Up/Down, type to filter, Enter to confirm.') }
        );
        const selectedTenantId = String(selected?.value || '').trim();
        if (selectedTenantId) return selectedTenantId;
    }
    console.log('');
    printWarn('Multiple tenant memberships detected. Choose tenant for this CLI session:');
    menuOptions.forEach((tenant, idx) => {
        console.log(`  ${c(BR_CYAN, `${idx + 1})`)} ${c(WHITE, tenant.label)}`);
    });
    while (true) {
        const raw = await promptInput(`\n  ${promptLabel(`Select tenant [1-${options.length}]`) } `);
        const parsed = Number(String(raw || '').trim());
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= options.length) {
            const selected = menuOptions[parsed - 1];
            const selectedTenantId = String(selected?.value || '').trim();
            if (selectedTenantId) return selectedTenantId;
        }
        printWarn('Invalid selection. Enter a valid number from the list.');
    }
};

const getTenantFlag = (flags = {}) => String(
    flags.tenant
    || flags['tenant-id']
    || flags.tenantId
    || ''
).trim();

const promptSigninMethodMenu = async () => {
    const options = [
        {
            value: '1',
            label: 'Email verification code',
            description: 'Best for terminal-first flow; code is sent to your email.'
        },
        {
            value: '2',
            label: 'Browser (OAuth)',
            description: 'Recommended. Open browser to sign in, then return to CLI.'
        }
    ];
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        const method = await promptInput(`${promptLabel('Sign in method [2]')} `);
        return method.trim() || '2';
    }
    printInteractionCue({
        stage: 'SIGN IN',
        title: 'Choose authentication method',
        hint: 'Email code or browser OAuth.',
        step: 1,
        total: 3
    });
    const selected = await promptSelect(
        tone('text', 'Sign in method'),
        options,
        { defaultIndex: 1, hint: tone('muted', 'Use Up/Down, Enter to confirm.') }
    );
    return String(selected?.value || '2').trim() || '2';
};

const signinWithCode = async (email, flags) => {
    let code = String(flags.code || '').trim();
    if (!code) {
        const sendResult = await withLoading(`Sending Verification Code To ${email}`, () => serverFetch('auth.sendCode', { email }), { enabled: !flags.json });
        if (!sendResult.ok) {
            printError(sendResult.data?.error || `Failed to send code (HTTP ${sendResult.status})`);
            process.exit(1);
        }
        printSuccess('Verification code sent. Check your email.');
        if (!flags.json) {
            printInteractionCue({
                stage: 'VERIFY',
                title: 'Enter verification code',
                hint: 'Paste the code from your email.',
                step: 3,
                total: 3
            });
        }
        code = await promptInput(`${promptLabel('Code')} `);
    }
    if (!code) {
        printError('Verification code is required.');
        process.exit(1);
    }
    const result = await withLoading(`Verifying Code On ${config.serverUrl}`, () => serverFetch('auth.verifyCode', { email, code }), { enabled: !flags.json });
    if (!result.ok) {
        printError(result.data?.error || `Verification failed (HTTP ${result.status})`);
        process.exit(1);
    }
    completeSignin(result.data, email, flags);
};

const signinWithOauth = async (flags) => {
    const state = crypto.randomUUID();
    const { codeVerifier, codeChallenge } = createPkcePair();
    const preferredPort = parsePort(flags['oauth-callback-port'] ?? flags.oauthCallbackPort);
    const preferredTenantId = getTenantFlag(flags);
    const callbackServer = await createOauthCallbackServer({ state, preferredPort });

    try {
        const startResult = await withLoading(
            `Preparing Browser Sign-In On ${config.serverUrl}`,
            () => serverFetch('auth.oauth.start', {
                state,
                redirectUri: callbackServer.redirectUri,
                codeChallenge,
                codeChallengeMethod: 'S256',
                serverBaseUrl: config.serverUrl
            }),
            { enabled: !flags.json }
        );
        if (!startResult.ok) {
            printError(startResult.data?.error || `Failed to start browser sign-in (HTTP ${startResult.status})`);
            process.exit(1);
        }

        const authorizeUrl = String(startResult.data?.authorizeUrl || '').trim();
        if (!authorizeUrl) {
            printError('Server did not return authorize URL.');
            process.exit(1);
        }

        let browserOpened = true;
        try {
            await openSystemBrowser(authorizeUrl);
        } catch {
            browserOpened = false;
        }

        console.log('');
        printHint('Complete sign-in in your browser, then return here.');
        printKv('Authorize URL', c(GRAY, authorizeUrl));
        if (!browserOpened) {
            printWarn('Could not open browser automatically; open the URL manually.');
        }

        const callback = await callbackServer.callbackPromise;
        let exchangeResult = await withLoading(
            `Finalizing Browser Sign-In On ${config.serverUrl}`,
            () => serverFetch('auth.oauth.exchange', {
                state: callback.state,
                code: callback.code,
                codeVerifier,
                ...(preferredTenantId ? { tenantId: preferredTenantId } : {})
            }),
            { enabled: !flags.json }
        );
        if (!exchangeResult.ok) {
            printError(exchangeResult.data?.error || `OAuth exchange failed (HTTP ${exchangeResult.status})`);
            process.exit(1);
        }
        if (exchangeResult.data?.requiresTenantSelection === true) {
            const selectedTenantId = await chooseTenantInteractive(exchangeResult.data?.tenants || [], flags);
            exchangeResult = await withLoading(
                `Finalizing Browser Sign-In On ${config.serverUrl}`,
                () => serverFetch('auth.oauth.exchange', {
                    state: callback.state,
                    code: callback.code,
                    codeVerifier,
                    tenantId: selectedTenantId
                }),
                { enabled: !flags.json }
            );
            if (!exchangeResult.ok) {
                printError(exchangeResult.data?.error || `OAuth exchange failed (HTTP ${exchangeResult.status})`);
                process.exit(1);
            }
        }
        completeSignin(exchangeResult.data, exchangeResult.data?.email || '', flags);
    } finally {
        callbackServer.close();
    }
};

const requireSigninEmail = async (flags) => {
    let email = String(flags.email || '').trim();
    if (!email) {
        if (!flags.json) {
            printInteractionCue({
                stage: 'SIGN IN',
                title: 'Enter your email address',
                hint: 'We will send verification code if needed.',
                step: 2,
                total: 3
            });
        }
        email = await promptInput(`${promptLabel('Email')} `);
    }
    if (!email) {
        printError('Email is required.');
        process.exit(1);
    }
    return email;
};

export const cmdSignin = async ({ flags }) => {
    const existing = readSession();
    if (existing && existing.serverUrl === config.serverUrl) {
        printWarn(`Already signed in as ${c(WHITE + BOLD, existing.name || existing.email)} ${c(GRAY, `(${existing.serverUrl})`)}`);
        const overwrite = await promptInput(`${promptLabel('Sign in again? [y/N]')} `);
        if (overwrite.toLowerCase() !== 'y') {
            exitAuthCommand();
            return;
        }
    }

    const hasCodeFlag = Boolean(flags.code);
    const hasOauthFlag = Boolean(flags.oauth || flags['oauth-browser'] || flags.browser);
    const hasTenantFlag = Boolean(getTenantFlag(flags));

    if (hasTenantFlag && !hasOauthFlag && !hasCodeFlag) {
        // Tenant-scoped non-interactive signin for automation defaults to OAuth.
        await signinWithOauth({ ...flags, oauth: true });
        exitAuthCommand();
        return;
    }

    if (hasOauthFlag) {
        await signinWithOauth(flags);
        exitAuthCommand();
        return;
    }
    if (hasCodeFlag) {
        const email = await requireSigninEmail(flags);
        await signinWithCode(email, flags);
        exitAuthCommand();
        return;
    }

    const method = await promptSigninMethodMenu();
    const choice = method.trim() || '2';

    if (choice === '1' || choice.toLowerCase() === 'code') {
        const email = await requireSigninEmail(flags);
        await signinWithCode(email, flags);
    } else if (choice === '2' || choice.toLowerCase() === 'oauth' || choice.toLowerCase() === 'browser') {
        await signinWithOauth(flags);
    } else {
        printError('Unsupported sign-in method. Choose 1 (code) or 2 (OAuth).');
        process.exit(1);
    }
    exitAuthCommand();
};

export const cmdSignout = ({ flags }) => {
    const session = readSession();
    if (!session) {
        printWarn('No active session found.');
        exitAuthCommand();
        return;
    }
    clearSession();
    if (flags.json) {
        printJson({ signedOut: true, userId: session.userId, email: session.email });
        exitAuthCommand();
        return;
    }
    printSuccess(`Signed out ${c(WHITE, session.name || session.email)} ${c(GRAY, `(${session.email})`)}`);
    exitAuthCommand();
};

export const cmdWhoami = ({ flags }) => {
    const session = readSession();
    if (!session) {
        printWarn(`Not signed in. Run ${c(BR_CYAN, 'dsphere signin')} to authenticate.`);
        return;
    }
    if (flags.json) {
        printJson({
            session: session || null,
            effectiveUserId: getSessionUserId() || null
        });
        return;
    }
    console.log('');
    console.log(`  ${c(BR_GREEN, S.dot)}  ${c(WHITE + BOLD, session.name)} ${c(GRAY, session.email)}`);
    console.log(`     ${c(GRAY, S.bar)}  ${session.role ? c(BR_MAGENTA, toTitleCase(session.role)) : c(GRAY, 'No Role')}`);
    console.log(`     ${c(GRAY, S.bar)}  ${c(GRAY, session.serverUrl)} ${c(GRAY, S.bullet)} ${c(GRAY, `since ${session.signedInAt}`)}`);
    console.log('');
};
