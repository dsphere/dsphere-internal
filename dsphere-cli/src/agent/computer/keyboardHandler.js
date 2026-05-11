import { spawn } from 'child_process';
import { getVenvPythonPath } from './venvPython.js';

export const createKeyboardActionHandler = ({
    sanitize,
    focusApplicationWindow,
    verifyForegroundWindow
}) => {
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
            resolve({
                ok: Number(code) === 0,
                code: Number.isFinite(Number(code)) ? Number(code) : 1,
                signal: signal || null,
                stdout: stdout.trim(),
                stderr: stderr.trim()
            });
        });
        child.once('error', (error) => {
            clearTimeout(timer);
            resolve({
                ok: false,
                code: 1,
                signal: null,
                stdout: stdout.trim(),
                stderr: sanitize(error?.message || error)
            });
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
        return await runPython('python', ['-c', script], childEnv, timeoutMs);
    };

    const executeKeyboardAction = async ({ action, appContext = null }) => {
        const safeType = sanitize(action?.type).toLowerCase();
        if (safeType !== 'keyboard_text' && safeType !== 'key_press') {
            return { ok: false, error: `unsupported keyboard action: ${safeType}` };
        }
        const skipFocusCheck = Boolean(action?.skipFocusCheck);
        const expectedApp = sanitize(action?.expectedForegroundApp || action?.targetAppName || appContext?.appName || '');
        if (!skipFocusCheck && expectedApp) {
            const focused = await focusApplicationWindow({ expectedAppName: expectedApp });
            const verified = await verifyForegroundWindow({ expectedAppName: expectedApp });
            if (!focused.ok && !verified.ok) {
                return { ok: false, error: `focus_before_input_failed: ${sanitize(verified.error || focused.error)}` };
            }
        }
        const rawValue = safeType === 'keyboard_text' ? String(action?.text || '') : String(action?.key || '');
        if (!rawValue.trim()) return { ok: false, error: `${safeType} requires text/key` };
        const pyScript = `
import json
import os
import re
action_type = (os.environ.get("DSPHERE_INPUT_ACTION") or "").strip().lower()
raw_value = os.environ.get("DSPHERE_INPUT_VALUE") or ""
try:
    import pyautogui
except Exception:
    print(json.dumps({"ok": False, "reason": "missing_python_input_deps"})); raise SystemExit(0)
try:
    if action_type == "keyboard_text":
        if not raw_value.strip():
            print(json.dumps({"ok": False, "reason": "keyboard_text_requires_text"})); raise SystemExit(0)
        pyautogui.write(raw_value, interval=0)
        print(json.dumps({"ok": True, "outcome": "keyboard_text"}))
        raise SystemExit(0)
    if action_type == "key_press":
        key = raw_value.strip()
        if not key:
            print(json.dumps({"ok": False, "reason": "key_press_requires_key"})); raise SystemExit(0)
        parts = [p.strip().lower() for p in re.split(r"\\s*\\+\\s*", key) if p.strip()]
        if not parts:
            print(json.dumps({"ok": False, "reason": "key_press_requires_key"})); raise SystemExit(0)
        if len(parts) > 1:
            pyautogui.hotkey(*parts)
        else:
            pyautogui.press(parts[0])
        print(json.dumps({"ok": True, "outcome": "key_press", "pressed": "+".join(parts)}))
        raise SystemExit(0)
    print(json.dumps({"ok": False, "reason": f"unsupported_keyboard_action:{action_type}"}))
except Exception as exc:
    print(json.dumps({"ok": False, "reason": f"python_keyboard_action_failed: {str(exc)}"}))
`;
        const executed = await runPythonWithFallback({
            script: pyScript,
            env: {
                DSPHERE_INPUT_ACTION: safeType,
                DSPHERE_INPUT_VALUE: rawValue
            },
            timeoutMs: 10_000
        });
        if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || `${safeType}_failed`) };
        let parsed = null;
        try {
            parsed = JSON.parse(sanitize(executed.stdout) || '{}');
        } catch {
            parsed = null;
        }
        if (!parsed?.ok) return { ok: false, error: sanitize(parsed?.reason || `${safeType}_failed`) };
        return { ok: true, outcome: sanitize(parsed.outcome || safeType) };
    };

    return { executeKeyboardAction };
};
