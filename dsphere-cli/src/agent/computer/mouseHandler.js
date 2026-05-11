import { spawn } from 'child_process';
import { getVenvPythonPath } from './venvPython.js';

export const createMouseActionHandler = ({
    sanitize,
    parseJsonFromText,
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

    const executeMouseAction = async ({ action, appContext = null }) => {
        const safeType = sanitize(action?.type).toLowerCase();
        if (safeType !== 'mouse_move' && safeType !== 'mouse_click' && safeType !== 'mouse_scroll') return { ok: false, error: `unsupported mouse action: ${safeType}` };
        const skipFocusCheck = Boolean(action?.skipFocusCheck);
        const expectedApp = sanitize(action?.expectedForegroundApp || action?.targetAppName || appContext?.appName || '');
        if (!skipFocusCheck && expectedApp) {
            const focused = await focusApplicationWindow({ expectedAppName: expectedApp });
            const verified = await verifyForegroundWindow({ expectedAppName: expectedApp });
            if (!focused.ok && !verified.ok) {
                return { ok: false, error: `focus_before_mouse_failed: ${sanitize(verified.error || focused.error)}` };
            }
        }
        const hasCoordinates = Number.isFinite(Number(action?.x)) && Number.isFinite(Number(action?.y));
        const button = sanitize(action?.button || 'left').toLowerCase();
        const direction = sanitize(action?.direction || 'down').toLowerCase();
        const normalizedButton = button === 'double' ? 'double' : (button === 'right' ? 'right' : 'left');
        const normalizedDirection = direction === 'up' ? 'up' : 'down';
        const pyScript = `
import json
import os
def _to_int(value):
    try:
        return int(round(float(value)))
    except Exception:
        return None
action_type = (os.environ.get("DSPHERE_MOUSE_ACTION") or "").strip().lower()
raw_x = (os.environ.get("DSPHERE_MOUSE_X") or "").strip()
raw_y = (os.environ.get("DSPHERE_MOUSE_Y") or "").strip()
button = (os.environ.get("DSPHERE_MOUSE_BUTTON") or "left").strip().lower()
direction = (os.environ.get("DSPHERE_MOUSE_SCROLL_DIRECTION") or "down").strip().lower()
target_x = _to_int(raw_x) if raw_x else None
target_y = _to_int(raw_y) if raw_y else None
coordinate_mode = "cursor_current"
try:
    import pyautogui
except Exception:
    print(json.dumps({"ok": False, "reason": "missing_python_input_deps"})); raise SystemExit(0)
try:
    if target_x is not None and target_y is not None:
        coordinate_mode = "absolute"
        try:
            import pygetwindow as gw
            active = gw.getActiveWindow()
            if active is not None:
                left = int(getattr(active, "left", 0))
                top = int(getattr(active, "top", 0))
                width = max(1, int(getattr(active, "width", 0)))
                height = max(1, int(getattr(active, "height", 0)))
                if 0 <= target_x <= width and 0 <= target_y <= height:
                    target_x = left + target_x
                    target_y = top + target_y
                    coordinate_mode = "window_relative"
        except Exception:
            pass
        pyautogui.moveTo(target_x, target_y)
    if action_type == "mouse_click":
        if button == "double":
            pyautogui.doubleClick()
        elif button == "right":
            pyautogui.click(button="right")
        else:
            pyautogui.click(button="left")
    elif action_type == "mouse_scroll":
        pyautogui.scroll(500 if direction == "up" else -500)
    print(json.dumps({
        "ok": True,
        "button": ("double" if button == "double" else ("right" if button == "right" else "left")),
        "targetX": target_x,
        "targetY": target_y,
        "coordinateMode": coordinate_mode,
        "direction": ("up" if direction == "up" else "down")
    }))
except Exception as exc:
    print(json.dumps({"ok": False, "reason": f"python_mouse_action_failed: {str(exc)}"}))
`;
        const executed = await runPythonWithFallback({
            script: pyScript,
            env: {
                DSPHERE_MOUSE_ACTION: safeType,
                DSPHERE_MOUSE_X: hasCoordinates ? String(action?.x) : '',
                DSPHERE_MOUSE_Y: hasCoordinates ? String(action?.y) : '',
                DSPHERE_MOUSE_BUTTON: normalizedButton,
                DSPHERE_MOUSE_SCROLL_DIRECTION: normalizedDirection
            },
            timeoutMs: 10_000
        });
        if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || `${safeType}_failed`) };
        const parsed = parseJsonFromText(executed.stdout);
        if (!parsed?.ok) return { ok: false, error: sanitize(parsed?.reason || `${safeType}_failed`) };
        const targetX = Number.isFinite(Number(parsed.targetX)) ? Number(parsed.targetX) : null;
        const targetY = Number.isFinite(Number(parsed.targetY)) ? Number(parsed.targetY) : null;
        const coordinateMode = sanitize(parsed.coordinateMode || (hasCoordinates ? 'absolute' : 'cursor_current'));
        const outcomeDirection = sanitize(parsed.direction || normalizedDirection);
        return {
            ok: true,
            outcome: safeType === 'mouse_scroll'
                ? `${safeType} direction=${outcomeDirection}`
                : `${safeType} x=${Number.isFinite(targetX) ? String(targetX) : 'current'} y=${Number.isFinite(targetY) ? String(targetY) : 'current'} mode=${coordinateMode} button=${sanitize(parsed?.button || normalizedButton)}`
        };
    };

    return { executeMouseAction };
};
