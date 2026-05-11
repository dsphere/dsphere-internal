import fs from 'fs';
import os from 'os';
import path from 'path';
import readline from 'readline';

const SESSION_FILE_NAME = '.dsphere-session.json';
const GLOBAL_SESSION_PATH = path.join(os.homedir(), '.dsphere', SESSION_FILE_NAME);

const collectSessionPathCandidates = () => {
    const cwd = path.resolve(process.cwd());
    const seen = new Set();
    const candidates = [];
    const pushCandidate = (candidatePath) => {
        const normalized = path.resolve(candidatePath);
        if (seen.has(normalized)) return;
        seen.add(normalized);
        candidates.push(normalized);
    };
    // Stable cross-workspace location (preferred default for new sessions).
    pushCandidate(GLOBAL_SESSION_PATH);
    let current = cwd;
    for (let i = 0; i < 5; i += 1) {
        pushCandidate(path.join(current, SESSION_FILE_NAME));
        pushCandidate(path.join(current, 'dsphere-cli', SESSION_FILE_NAME));
        pushCandidate(path.join(current, 'desktop-runner', SESSION_FILE_NAME));
        const parent = path.dirname(current);
        if (!parent || parent === current) break;
        current = parent;
    }
    return candidates;
};

export const resolveSessionPath = () => {
    const fromEnv = String(process.env.DSPHERE_SESSION_FILE || '').trim();
    if (fromEnv) {
        return path.resolve(fromEnv);
    }
    const candidates = collectSessionPathCandidates();
    const existing = candidates.find((candidatePath) => fs.existsSync(candidatePath));
    return existing || GLOBAL_SESSION_PATH;
};

export const readSession = () => {
    const sessionPath = resolveSessionPath();
    try {
        if (!fs.existsSync(sessionPath)) return null;
        const raw = fs.readFileSync(sessionPath, 'utf8');
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return null;
        const rawUserId = data.userId ?? data.id;
        const userId = rawUserId != null && String(rawUserId).trim() !== '' ? String(rawUserId).trim() : '';
        if (!userId) return null;
        return { ...data, userId };
    } catch {
        return null;
    }
};

/** Signed-in user id from `.dsphere-session.json` only (no `config.js`). */
export const getSessionUserId = () => {
    const s = readSession();
    if (!s) return '';
    return String(s.userId || '').trim();
};

/** Tenant id from the session file only. */
export const getSessionTenantId = () => {
    const s = readSession();
    if (!s) return '';
    return String(s.tenantId || '').trim();
};

/** Tenant slug from the session file only. */
export const getSessionTenantSlug = () => {
    const s = readSession();
    if (!s) return '';
    return String(s.tenantSlug || '').trim();
};

export const writeSession = (session) => {
    const sessionPath = resolveSessionPath();
    fs.mkdirSync(path.dirname(sessionPath), { recursive: true });
    const payload = {
        userId: String(session.userId || ''),
        email: String(session.email || ''),
        name: String(session.name || ''),
        role: session.role || null,
        roles: Array.isArray(session.roles) ? session.roles : [],
        serverUrl: String(session.serverUrl || ''),
        signedInAt: new Date().toISOString()
    };
    const tenantId = session.tenantId != null ? String(session.tenantId).trim() : '';
    if (tenantId) payload.tenantId = tenantId;
    const tenantSlug = session.tenantSlug != null ? String(session.tenantSlug).trim() : '';
    if (tenantSlug) payload.tenantSlug = tenantSlug;
    fs.writeFileSync(sessionPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    return payload;
};

export const clearSession = () => {
    const sessionPath = resolveSessionPath();
    try {
        if (fs.existsSync(sessionPath)) {
            fs.unlinkSync(sessionPath);
        }
        return true;
    } catch {
        return false;
    }
};

export const promptInput = (question, { mask = false } = {}) => new Promise((resolve) => {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });
    if (!mask) {
        rl.question(question, (answer) => {
            rl.close();
            resolve(answer.trim());
        });
        return;
    }
    process.stdout.write(question);
    const chars = [];
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    const setRawModeSafe = (value) => {
        if (!stdin.isTTY) return false;
        try {
            stdin.setRawMode(value);
            return true;
        } catch {
            return false;
        }
    };
    const rawEnabled = setRawModeSafe(true);
    const onData = (chunk) => {
        const char = chunk.toString('utf8');
        for (const ch of char) {
            const code = ch.charCodeAt(0);
            if (code === 13 || code === 10) {
                stdin.removeListener('data', onData);
                if (rawEnabled) setRawModeSafe(wasRaw);
                process.stdout.write('\n');
                rl.close();
                resolve(chars.join(''));
                return;
            }
            if (code === 3) {
                stdin.removeListener('data', onData);
                if (rawEnabled) setRawModeSafe(wasRaw);
                rl.close();
                process.exit(0);
                return;
            }
            if (code === 127 || code === 8) {
                if (chars.length > 0) {
                    chars.pop();
                    process.stdout.write('\b \b');
                }
                continue;
            }
            chars.push(ch);
            process.stdout.write('*');
        }
    };
    stdin.on('data', onData);
});

export const promptSelect = (title, options, {
    defaultIndex = 0,
    hint = 'Use ↑/↓ (or j/k), type to filter, Enter confirm, Esc cancel.'
} = {}) => new Promise((resolve) => {
    const list = Array.isArray(options) ? options : [];
    if (list.length <= 0) {
        resolve(null);
        return;
    }
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        resolve(list[Math.max(0, Math.min(defaultIndex, list.length - 1))] || null);
        return;
    }
    const stdin = process.stdin;
    const stdout = process.stdout;
    const wasRaw = Boolean(stdin.isRaw);
    let selectedIdx = Math.max(0, Math.min(defaultIndex, list.length - 1));
    let lineCount = 0;
    let resolved = false;
    let query = '';
    let searchMode = false;
    let searchModeFreshInput = false;
    const inverseOn = '\x1b[7m';
    const reset = '\x1b[0m';
    const dim = '\x1b[2m';
    const brightCyan = '\x1b[96m';
    const brightGreen = '\x1b[92m';
    const muted = '\x1b[90m';
    const menuWidth = Math.max(44, Math.min(86, Number(stdout.columns || 72) - 4));
    const frameLine = '─'.repeat(Math.max(20, menuWidth));
    const buildSearchText = (opt) => `${String(opt?.label || '').toLowerCase()} ${String(opt?.value || '').toLowerCase()} ${String(opt?.description || '').toLowerCase()}`;
    const getVisibleIndexes = (needle) => {
        const token = String(needle || '').trim().toLowerCase();
        if (!token) return list.map((_, idx) => idx);
        return list
            .map((opt, idx) => ({ idx, text: buildSearchText(opt) }))
            .filter((item) => item.text.includes(token))
            .map((item) => item.idx);
    };
    const stripAnsi = (text) => String(text || '').replace(/\x1b\[[0-9;]*m/g, '');
    const escapeRegExp = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const highlightMatch = (value, needle) => {
        const raw = String(value || '');
        const token = String(needle || '').trim();
        if (!token) return raw;
        const pattern = new RegExp(`(${escapeRegExp(token)})`, 'ig');
        return raw.replace(pattern, `${brightGreen}$1${reset}`);
    };
    const padOrTrim = (text, width) => {
        const raw = String(text || '');
        const visible = stripAnsi(raw).length;
        if (visible === width) return raw;
        if (visible < width) return `${raw}${' '.repeat(width - visible)}`;
        return `${stripAnsi(raw).slice(0, Math.max(1, width - 1))}…`;
    };

    const setRawModeSafe = (value) => {
        try {
            stdin.setRawMode(value);
            return true;
        } catch {
            return false;
        }
    };

    const render = () => {
        const visibleIndexes = getVisibleIndexes(query);
        if (visibleIndexes.length > 0 && !visibleIndexes.includes(selectedIdx)) {
            selectedIdx = visibleIndexes[0];
        }
        const visibleItems = visibleIndexes.map((idx) => ({ originalIdx: idx, option: list[idx] }));
        const selected = list[selectedIdx];
        const selectedLabel = String(selected?.label || selected?.value || '').trim();
        const selectedDescription = String(selected?.description || '').trim();
        const countText = `${visibleItems.length}/${list.length}`;
        const filterLine = searchMode
            ? `${muted}Search:${reset} ${query}${brightGreen}▌${reset}  ${muted}results:${reset} ${countText}`
            : `${muted}Filter:${reset} ${query || '(none)'}  ${muted}results:${reset} ${countText}`;
        const lines = [
            `${brightCyan}╭${frameLine}╮${reset}`,
            `${brightCyan}│${reset} ${padOrTrim(String(title || '').trim(), menuWidth - 2)} ${brightCyan}│${reset}`,
            `${brightCyan}│${reset} ${padOrTrim(`${dim}${String(hint || '').trim()}${reset}`, menuWidth - 2)} ${brightCyan}│${reset}`,
            `${brightCyan}├${frameLine}┤${reset}`,
            ...(visibleItems.length <= 0
                ? [`${brightCyan}│${reset}${padOrTrim(`${muted}No matches for "${query}". Press Backspace to adjust.${reset}`, menuWidth)}${brightCyan}│${reset}`]
                : visibleItems.flatMap(({ option: opt, originalIdx }, visibleIdx) => {
                const label = String(opt?.label || opt?.value || '');
                const desc = String(opt?.description || '').trim();
                const number = `${visibleIdx + 1}.`;
                const prefix = originalIdx === selectedIdx ? `${brightCyan}❯${reset}` : ' ';
                const highlightedLabel = highlightMatch(label, query);
                const highlightedDesc = highlightMatch(desc, query);
                const mainRaw = `${prefix} ${number.padEnd(3)} ${highlightedLabel}`;
                const main = originalIdx === selectedIdx
                    ? `${inverseOn}${padOrTrim(mainRaw, menuWidth)}${reset}`
                    : padOrTrim(mainRaw, menuWidth);
                if (!desc) return [`${brightCyan}│${reset}${main}${brightCyan}│${reset}`];
                const descLine = padOrTrim(`${muted}     ${highlightedDesc}${reset}`, menuWidth);
                return [
                    `${brightCyan}│${reset}${main}${brightCyan}│${reset}`,
                    `${brightCyan}│${reset}${descLine}${brightCyan}│${reset}`
                ];
            })),
            `${brightCyan}├${frameLine}┤${reset}`,
            `${brightCyan}│${reset} ${padOrTrim(`${dim}Enter confirm  / search mode  Esc cancel  Tab next  Ctrl+U clear${reset}`, menuWidth - 2)} ${brightCyan}│${reset}`,
            selectedDescription
                ? `${brightCyan}│${reset} ${padOrTrim(`${brightGreen}Selected:${reset} ${selectedLabel} ${muted}— ${selectedDescription}${reset}`, menuWidth - 2)} ${brightCyan}│${reset}`
                : `${brightCyan}│${reset} ${padOrTrim(`${brightGreen}Selected:${reset} ${selectedLabel}`, menuWidth - 2)} ${brightCyan}│${reset}`,
            `${brightCyan}│${reset} ${padOrTrim(filterLine, menuWidth - 2)} ${brightCyan}│${reset}`,
            `${brightCyan}╰${frameLine}╯${reset}`
        ];
        if (lineCount > 0) {
            readline.moveCursor(stdout, 0, -(lineCount - 1));
            readline.cursorTo(stdout, 0);
        }
        lines.forEach((line, idx) => {
            readline.clearLine(stdout, 0);
            stdout.write(line);
            if (idx < lines.length - 1) stdout.write('\n');
        });
        lineCount = lines.length;
    };

    const cleanup = () => {
        stdin.removeListener('keypress', onKeypress);
        setRawModeSafe(wasRaw);
        if (lineCount > 0) {
            readline.moveCursor(stdout, 0, -(lineCount - 1));
            readline.cursorTo(stdout, 0);
            for (let i = 0; i < lineCount; i += 1) {
                readline.clearLine(stdout, 0);
                if (i < lineCount - 1) stdout.write('\n');
            }
            readline.moveCursor(stdout, 0, -(lineCount - 1));
            readline.cursorTo(stdout, 0);
        }
        stdout.write('\n');
    };

    const finalize = (selected, { cancelled = false } = {}) => {
        if (resolved) return;
        resolved = true;
        cleanup();
        if (cancelled) {
            stdout.write(`${muted}Selection cancelled.${reset}\n`);
            resolve(null);
            return;
        }
        const label = String(selected?.label || selected?.value || '').trim();
        stdout.write(`${brightGreen}✓${reset} ${label}\n`);
        resolve(selected || null);
    };

    const moveSelection = (delta) => {
        const visibleIndexes = getVisibleIndexes(query);
        if (visibleIndexes.length <= 0) return;
        const currentPos = Math.max(0, visibleIndexes.indexOf(selectedIdx));
        const nextPos = (currentPos + delta + visibleIndexes.length) % visibleIndexes.length;
        selectedIdx = visibleIndexes[nextPos];
    };

    const onKeypress = (str, key) => {
        if (key?.ctrl && key?.name === 'c') {
            cleanup();
            process.exit(0);
            return;
        }
        if (str === '/') {
            searchMode = true;
            searchModeFreshInput = query.length > 0;
            render();
            return;
        }
        if (key?.name === 'escape') {
            if (searchMode) {
                searchMode = false;
                searchModeFreshInput = false;
                render();
                return;
            }
            finalize(null, { cancelled: true });
            return;
        }
        if (key?.name === 'return' || key?.name === 'enter') {
            const visibleIndexes = getVisibleIndexes(query);
            if (visibleIndexes.length <= 0) {
                render();
                return;
            }
            finalize(list[selectedIdx]);
            return;
        }
        if (key?.name === 'up' || (key?.ctrl && key?.name === 'p') || String(str || '').toLowerCase() === 'k') {
            moveSelection(-1);
            render();
            return;
        }
        if (key?.name === 'down' || (key?.ctrl && key?.name === 'n') || String(str || '').toLowerCase() === 'j') {
            moveSelection(1);
            render();
            return;
        }
        if (key?.name === 'tab') {
            moveSelection(key?.shift ? -1 : 1);
            render();
            return;
        }
        if (key?.ctrl && key?.name === 'u') {
            query = '';
            searchModeFreshInput = false;
            render();
            return;
        }
        if (key?.name === 'backspace') {
            if (searchModeFreshInput) {
                query = '';
                searchModeFreshInput = false;
                render();
                return;
            }
            query = query.slice(0, -1);
            render();
            return;
        }
        const parsed = Number(str);
        const visibleIndexes = getVisibleIndexes(query);
        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= visibleIndexes.length) {
            selectedIdx = visibleIndexes[parsed - 1];
            render();
            return;
        }
        const token = String(str || '').toLowerCase();
        if (token && /^[a-z0-9_\- .]$/.test(token)) {
            if (!searchMode) searchMode = true;
            if (searchModeFreshInput) {
                query = '';
                searchModeFreshInput = false;
            }
            query += token;
            render();
        }
    };

    readline.emitKeypressEvents(stdin);
    setRawModeSafe(true);
    stdin.resume();
    render();
    stdin.on('keypress', onKeypress);
});
