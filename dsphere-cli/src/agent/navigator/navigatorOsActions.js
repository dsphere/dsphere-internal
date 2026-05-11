/**
 * OS-level actions for the browser navigator / adaptive browser loop.
 *
 * These actions bridge the gap between in-page browser automation (extension bridge)
 * and native OS interactions (file dialogs, auth prompts, permission popups).
 *
 * - `executeUploadFileAction`: deterministic file upload via pyautogui (no AI loop)
 * - `executeComputerAction`: generic OS-level goal via the computer decision engine
 */

import { spawn } from 'child_process';
import { getVenvPythonPath } from '../computer/venvPython.js';

const UPLOAD_DIALOG_APPEAR_MS = 2000;
const UPLOAD_DIALOG_CLOSE_MS = 1500;
const COMPUTER_ACTION_MAX_STEPS = 8;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
const sanitize = (value) => String(value || '').trim();

// ── Python runner (shared with mouseHandler / keyboardHandler) ─────────

const runPython = (command, args, env, timeoutMs) => new Promise((resolve) => {
    const child = spawn(command, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
    }, Math.max(1000, Number(timeoutMs) || 15_000));
    child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
    child.once('exit', (code, signal) => {
        clearTimeout(timer);
        resolve({ ok: Number(code) === 0, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    child.once('error', (error) => {
        clearTimeout(timer);
        resolve({ ok: false, stdout: stdout.trim(), stderr: sanitize(error?.message || error) });
    });
});

const runPythonWithFallback = async ({ script, env = {}, timeoutMs = 15_000 }) => {
    const childEnv = { ...process.env, ...env };
    const venvPy = getVenvPythonPath();
    const candidates = venvPy
        ? [[venvPy, ['-c', script]], ['python', ['-c', script]], ['python3', ['-c', script]], ['py', ['-3', '-c', script]]]
        : [['python', ['-c', script]], ['python3', ['-c', script]], ['py', ['-3', '-c', script]]];
    for (const [cmd, args] of candidates) {
        const executed = await runPython(cmd, args, childEnv, timeoutMs);
        if (executed.ok) return executed;
        const missingPython = /enoent|not recognized|spawn|command not found/i.test(sanitize(executed.stderr || executed.stdout));
        if (!missingPython) return executed;
    }
    return runPython('python', ['-c', script], childEnv, timeoutMs);
};

// ── Upload file action ────────────────────────────────────────────────
//
// 1. Click the file input via the extension bridge (opens native dialog)
// 2. Copy the file path to OS clipboard, then paste into the dialog
// 3. Press Enter to confirm
//
// Uses clipboard (Ctrl+V / Cmd+V) instead of pyautogui.write() because
// write() only supports ASCII and silently drops Unicode characters
// (e.g. Chinese path segments like 桌面).
//
// Platform-specific:
//   Windows — filename field is focused by default; paste path + Enter
//   macOS   — Cmd+Shift+G opens "Go to Folder"; paste path + Enter twice

const buildUploadScript = (filePath) => {
    if (process.platform === 'darwin') {
        return `
import json, time, subprocess
try:
    import pyautogui
except Exception:
    print(json.dumps({"ok": False, "reason": "pyautogui not installed. Run: pip install pyautogui"}))
    raise SystemExit(1)
try:
    file_path = ${JSON.stringify(filePath)}
    subprocess.run(['pbcopy'], input=file_path.encode('utf-8'), check=True)
    time.sleep(0.3)
    pyautogui.hotkey('command', 'shift', 'g')
    time.sleep(0.8)
    pyautogui.hotkey('command', 'v')
    time.sleep(0.3)
    pyautogui.press('enter')
    time.sleep(0.5)
    pyautogui.press('enter')
    print(json.dumps({"ok": True, "platform": "darwin", "filePath": file_path}))
except Exception as exc:
    print(json.dumps({"ok": False, "reason": f"upload_dialog_failed: {str(exc)}"}))
`;
    }
    // Windows (and fallback for other platforms):
    // Use PowerShell Set-Clipboard for full Unicode support, then Ctrl+V.
    return `
import json, time, subprocess, sys
try:
    import pyautogui
except Exception:
    print(json.dumps({"ok": False, "reason": "pyautogui not installed. Run: pip install pyautogui"}))
    raise SystemExit(1)
try:
    file_path = ${JSON.stringify(filePath)}
    subprocess.run(
        ['powershell', '-NoProfile', '-Command', f'Set-Clipboard -Value "{file_path}"'],
        check=True, creationflags=0x08000000 if sys.platform == 'win32' else 0
    )
    time.sleep(0.3)
    pyautogui.hotkey('ctrl', 'v')
    time.sleep(0.3)
    pyautogui.press('enter')
    print(json.dumps({"ok": True, "platform": "win32", "filePath": file_path}))
except Exception as exc:
    print(json.dumps({"ok": False, "reason": f"upload_dialog_failed: {str(exc)}"}))
`;
};

/**
 * Execute a file upload by clicking the file input via the extension bridge,
 * then using pyautogui to interact with the native file dialog.
 *
 * @param {{ selector: string, filePath: string, bridgeClient: object, onLog?: (line: string) => void }} opts
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export const executeUploadFileAction = async ({ selector, filePath, bridgeClient, onLog = () => {} }) => {
    const safeSelector = sanitize(selector);
    const safeFilePath = sanitize(filePath);
    if (!safeSelector) return { ok: false, error: 'upload_file requires a CSS selector for the file input' };
    if (!safeFilePath) return { ok: false, error: 'upload_file requires a filePath' };

    // Step 1: Click the file input to open the native dialog
    onLog(`upload_file: clicking "${safeSelector}" to open file dialog`);
    try {
        await bridgeClient.executeAction(
            { type: 'click', selector: safeSelector },
            { tabUrl: null, timeoutMs: 30_000 }
        );
    } catch (err) {
        return { ok: false, error: `upload_file: failed to click file input: ${err.message}` };
    }

    // Step 2: Wait for the native dialog to appear
    await sleep(UPLOAD_DIALOG_APPEAR_MS);

    // Step 3: Paste the file path via clipboard and confirm
    onLog(`upload_file: pasting file path into dialog: ${safeFilePath}`);
    const script = buildUploadScript(safeFilePath);
    const result = await runPythonWithFallback({ script, timeoutMs: 15_000 });

    if (!result.ok) {
        const stderr = sanitize(result.stderr || result.stdout);
        return { ok: false, error: `upload_file: pyautogui failed: ${stderr}` };
    }

    let parsed;
    try { parsed = JSON.parse(sanitize(result.stdout) || '{}'); } catch { parsed = null; }
    if (!parsed?.ok) {
        return { ok: false, error: `upload_file: ${sanitize(parsed?.reason || 'dialog interaction failed')}` };
    }

    // Step 4: Wait for dialog to close
    await sleep(UPLOAD_DIALOG_CLOSE_MS);
    onLog('upload_file: dialog closed, file attached');
    return { ok: true };
};

// ── Generic computer action ───────────────────────────────────────────
//
// Delegates to runComputerAutomationGoal from the computer runtime for
// arbitrary OS-level interactions (auth popups, save dialogs, etc.).

/**
 * Execute a generic OS-level action by delegating to the computer automation engine.
 *
 * @param {{ goal: string, onLog?: (line: string) => void }} opts
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export const executeComputerAction = async ({ goal, onLog = () => {} }) => {
    const safeGoal = sanitize(goal);
    if (!safeGoal) return { ok: false, error: 'computer_action requires a goal description' };

    onLog(`computer_action: delegating to computer automation — "${safeGoal}"`);

    let runComputerAutomationGoal;
    let buildAutomationProfile;
    try {
        const runtime = await import('../computer/computerRuntime.js');
        runComputerAutomationGoal = runtime.runComputerAutomationGoal;
        const classifier = await import('../../automation/taskClassifier.js');
        buildAutomationProfile = classifier.buildAutomationProfile;
    } catch (err) {
        return { ok: false, error: `computer_action: failed to load computer runtime: ${err.message}` };
    }

    try {
        const automationProfile = buildAutomationProfile({ goal: safeGoal, commandName: 'computer' });
        const result = await runComputerAutomationGoal({
            goal: safeGoal,
            automationProfile,
            computerMaxSteps: COMPUTER_ACTION_MAX_STEPS,
            onProgress: (evt) => {
                const msg = sanitize(evt?.message || evt?.type || '');
                if (msg) onLog(`computer_action: ${msg}`);
            }
        });
        if (!result?.ok) {
            const finalError = sanitize(result?.result?.finalError || 'computer automation did not complete');
            onLog(`computer_action: failed — ${finalError}`);
            return { ok: false, error: `computer_action: ${finalError}` };
        }
        onLog('computer_action: completed successfully');
        return { ok: true };
    } catch (err) {
        return { ok: false, error: `computer_action: ${err.message}` };
    }
};
