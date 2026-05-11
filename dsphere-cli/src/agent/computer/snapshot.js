import path from 'path';
import { spawn } from 'child_process';
import { getVenvPythonPath } from './venvPython.js';

export const createSnapshotTools = ({
    sanitize,
    parseJsonFromText,
    runPowerShell,
    psLiteral,
    runAppleScript,
    runCommand,
    ensureDir,
    focusApplicationWindow,
    waitForWindow,
    loadInstalledApplicationsCatalog,
    resolveApplicationTarget,
    launchResolvedApplication,
    config,
    timestampToken
}) => {
    const shortFocusWaitMs = Math.max(800, Math.min(8000, Number(process.env.DSPHERE_COMPUTER_SNAPSHOT_FOCUS_WAIT_MS || 2200) || 2200));
    const launchFocusWaitMs = Math.max(shortFocusWaitMs, Math.min(12000, Number(process.env.DSPHERE_COMPUTER_SNAPSHOT_LAUNCH_WAIT_MS || 4200) || 4200));
    const settleSleepMs = Math.max(80, Math.min(1200, Number(process.env.DSPHERE_COMPUTER_SNAPSHOT_SETTLE_MS || 150) || 150));
    const runNativeCommand = async ({ command, args = [], timeoutMs = 20_000 }) => {
        if (typeof runCommand === 'function') {
            return runCommand({ command, args, timeoutMs });
        }
        return new Promise((resolve) => {
            const child = spawn(command, args, {
                stdio: ['ignore', 'pipe', 'pipe']
            });
            let stdout = '';
            let stderr = '';
            const timer = setTimeout(() => {
                try { child.kill('SIGKILL'); } catch { /* ignore */ }
            }, Math.max(1000, Number(timeoutMs) || 20_000));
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
    };

    const captureActiveWindowScreenshot = async ({ screenshotPath }) => {
        if (process.platform === 'darwin') {
            const executed = await runNativeCommand({
                command: 'screencapture',
                args: ['-x', '-D', '1', screenshotPath],
                timeoutMs: 15_000
            });
            if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'capture_failed') };
            return { ok: true, path: sanitize(screenshotPath), width: 0, height: 0 };
        }
        if (process.platform !== 'win32') {
            return { ok: false, error: 'computer command active-window screenshots currently support Windows/macOS only' };
        }
        const script = `
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win32Native {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, int nFlags);
}
"@
$targetPath = '${psLiteral(screenshotPath)}'
$hWnd = [Win32Native]::GetForegroundWindow()
if ($hWnd -eq [IntPtr]::Zero) { throw 'No active foreground window found.' }
$rect = New-Object Win32Native+RECT
$okRect = [Win32Native]::GetWindowRect($hWnd, [ref]$rect)
if (-not $okRect) { throw 'Failed to read foreground window bounds.' }
$width = [Math]::Max(1, $rect.Right - $rect.Left)
$height = [Math]::Max(1, $rect.Bottom - $rect.Top)
$bmp = New-Object System.Drawing.Bitmap($width, $height)
$gfx = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $gfx.GetHdc()
$printed = $false
try { $printed = [Win32Native]::PrintWindow($hWnd, $hdc, 0) } finally { $gfx.ReleaseHdc($hdc) }
$looksBlack = $false
if ($printed) {
  $sampleStepX = [Math]::Max(1, [int]($width / 8))
  $sampleStepY = [Math]::Max(1, [int]($height / 8))
  $brightSamples = 0
  for ($sx = 0; $sx -lt $width; $sx += $sampleStepX) {
    for ($sy = 0; $sy -lt $height; $sy += $sampleStepY) {
      $px = $bmp.GetPixel($sx, $sy)
      if (($px.R + $px.G + $px.B) -gt 20) { $brightSamples++ }
    }
  }
  if ($brightSamples -eq 0) { $looksBlack = $true }
}
if ((-not $printed) -or $looksBlack) {
  $gfx.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size($width, $height)))
}
$bmp.Save($targetPath, [System.Drawing.Imaging.ImageFormat]::Png)
$gfx.Dispose()
$bmp.Dispose()
[pscustomobject]@{ ok = $true; path = $targetPath; width = $width; height = $height } | ConvertTo-Json -Compress
`;
        const executed = await runPowerShell({ script, timeoutMs: 18_000 });
        if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'capture_failed') };
        const parsed = parseJsonFromText(executed.stdout);
        if (!parsed?.ok) return { ok: false, error: 'invalid_capture_output' };
        return { ok: true, path: sanitize(parsed.path || screenshotPath), width: Number(parsed.width || 0), height: Number(parsed.height || 0) };
    };

    const captureNamedWindowScreenshot = async ({ appName, screenshotPath }) => {
        if (process.platform === 'darwin') {
            const expected = sanitize(appName);
            if (expected) {
                await focusApplicationWindow({ expectedAppName: expected });
                await waitForWindow({ expectedAppName: expected, timeoutMs: shortFocusWaitMs });
            }
            const captured = await captureActiveWindowScreenshot({ screenshotPath });
            if (!captured.ok) return captured;
            const focusInfo = await (typeof runAppleScript === 'function'
                ? runAppleScript({
                    script: `
tell application "System Events"
  set appName to name of first process whose frontmost is true
  set pidValue to unix id of first process whose frontmost is true
  return "{\\"ok\\":true,\\"processName\\":\\"" & appName & "\\",\\"windowTitle\\":\\"\\",\\"pid\\":" & pidValue & "}"
end tell
`,
                    timeoutMs: 6000
                })
                : Promise.resolve({ ok: false, stdout: '' }));
            const focusedParsed = parseJsonFromText(focusInfo?.stdout || '');
            return {
                ok: true,
                path: sanitize(captured.path || screenshotPath),
                width: Number(captured.width || 0),
                height: Number(captured.height || 0),
                processName: sanitize(focusedParsed?.processName || expected),
                windowTitle: sanitize(focusedParsed?.windowTitle || ''),
                pid: Number(focusedParsed?.pid || 0)
            };
        }
        if (process.platform !== 'win32') return { ok: false, error: 'computer command named-window screenshots currently support Windows/macOS only' };
        const expected = sanitize(appName);
        if (!expected) return { ok: false, error: 'missing_expected_app_name' };
        const pyScript = `
import json
import os
import time
app = (os.environ.get("DSPHERE_SNAPSHOT_APP") or "").strip().lower()
shot_path = (os.environ.get("DSPHERE_SNAPSHOT_PATH") or "").strip()
if not app:
    print(json.dumps({"ok": False, "reason": "missing_expected_app_name"})); raise SystemExit(0)
if not shot_path:
    print(json.dumps({"ok": False, "reason": "missing_screenshot_path"})); raise SystemExit(0)
try:
    import pygetwindow as gw
    import pyautogui
except Exception:
    print(json.dumps({"ok": False, "reason": "missing_python_window_capture_deps"})); raise SystemExit(0)
try:
    windows = []
    for w in gw.getAllWindows():
        title = (getattr(w, "title", "") or "").strip()
        if title and app in title.lower():
            windows.append(w)
    target = windows[0] if windows else None
    if target is None:
        target = gw.getActiveWindow()
    if target is None:
        print(json.dumps({"ok": False, "reason": "window_process_not_found"})); raise SystemExit(0)
    try:
        if getattr(target, "isMinimized", False): target.restore()
    except Exception:
        pass
    try: target.activate()
    except Exception: pass
    time.sleep(0.2)
    left = int(getattr(target, "left", 0)); top = int(getattr(target, "top", 0))
    width = max(1, int(getattr(target, "width", 0))); height = max(1, int(getattr(target, "height", 0)))
    img = pyautogui.screenshot(region=(left, top, width, height)); img.save(shot_path)
    print(json.dumps({"ok": True, "path": shot_path, "width": width, "height": height, "pid": 0, "processName": "", "windowTitle": (getattr(target, "title", "") or "").strip()}))
except Exception as exc:
    print(json.dumps({"ok": False, "reason": f"python_capture_failed: {str(exc)}"}))
`;
        const runPython = (command, args) => new Promise((resolve) => {
            const child = spawn(command, args, {
                windowsHide: true,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: { ...process.env, DSPHERE_SNAPSHOT_APP: expected, DSPHERE_SNAPSHOT_PATH: screenshotPath }
            });
            let stdout = '';
            let stderr = '';
            const timer = setTimeout(() => {
                try { child.kill('SIGKILL'); } catch { /* ignore */ }
            }, 25_000);
            child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
            child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
            child.once('exit', (code, signal) => {
                clearTimeout(timer);
                resolve({ ok: Number(code) === 0, code: Number.isFinite(Number(code)) ? Number(code) : 1, signal: signal || null, stdout: stdout.trim(), stderr: stderr.trim() });
            });
            child.once('error', (error) => {
                clearTimeout(timer);
                resolve({ ok: false, code: 1, signal: null, stdout: stdout.trim(), stderr: sanitize(error?.message || error) });
            });
        });
        const venvPy = getVenvPythonPath();
        const pyCandidates = venvPy
            ? [[venvPy, ['-c', pyScript]], ['python', ['-c', pyScript]], ['py', ['-3', '-c', pyScript]]]
            : [['python', ['-c', pyScript]], ['py', ['-3', '-c', pyScript]]];
        let executed = { ok: false };
        for (const [cmd, args] of pyCandidates) {
            executed = await runPython(cmd, args);
            if (executed.ok) break;
            if (!/enoent|not recognized|spawn/i.test(sanitize(executed.stderr))) break;
        }
        if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'python_capture_named_failed') };
        const parsed = parseJsonFromText(executed.stdout);
        if (!parsed?.ok) return { ok: false, error: sanitize(parsed?.reason || 'capture_named_failed') };
        return {
            ok: true,
            path: sanitize(parsed.path || screenshotPath),
            width: Number(parsed.width || 0),
            height: Number(parsed.height || 0),
            processName: sanitize(parsed.processName),
            windowTitle: sanitize(parsed.windowTitle),
            pid: Number(parsed.pid || 0)
        };
    };

    const captureComputerSnapshot = async ({
        appName = '',
        outputPath = '',
        allowLaunchOnFocusMiss = true,
        catalogApps = null,
        focusHintTokens = []
    } = {}) => {
        if (process.platform !== 'win32' && process.platform !== 'darwin') {
            return { ok: false, error: 'computer snapshot currently supports Windows/macOS only' };
        }
        const expectedAppName = sanitize(appName);
        let focusInfo = null;
        let captureTargetName = expectedAppName;
        if (expectedAppName) {
            if (process.platform === 'darwin') {
                let focused = await waitForWindow({ expectedAppName: expectedAppName, timeoutMs: shortFocusWaitMs });
                if (!focused.ok) {
                    await focusApplicationWindow({ expectedAppName: expectedAppName });
                    focused = await waitForWindow({ expectedAppName: expectedAppName, timeoutMs: launchFocusWaitMs });
                }
                if (!focused.ok && Boolean(allowLaunchOnFocusMiss)) {
                    await runNativeCommand({ command: 'open', args: ['-a', expectedAppName], timeoutMs: 10_000 });
                    await new Promise((resolve) => setTimeout(resolve, settleSleepMs));
                    focused = await waitForWindow({ expectedAppName: expectedAppName, timeoutMs: launchFocusWaitMs });
                }
                if (focused.ok) {
                    captureTargetName = expectedAppName;
                    focusInfo = focused;
                }
            } else {
                const catalog = Array.isArray(catalogApps)
                    ? { apps: catalogApps }
                    : await loadInstalledApplicationsCatalog({ onProgress: undefined });
                const resolved = await resolveApplicationTarget({
                    appName: expectedAppName,
                    possiblePaths: [],
                    keywords: [expectedAppName],
                    catalog: Array.isArray(catalog?.apps) ? catalog.apps : []
                });
                const launchCommand = sanitize(resolved?.launchCommand || '');
                const launchBase = sanitize(path.basename(launchCommand)).replace(/\.exe$/i, '');
                const appIdCore = launchCommand.includes('!') ? launchCommand.split('!')[0] : launchCommand;
                const appIdToken = sanitize(appIdCore.split('.').pop() || '').replace(/_.*$/, '');
                const disallowedTokens = new Set(['app', 'application', 'exe', 'shell', 'appsfolder', 'windows']);
                const tokenCandidates = [expectedAppName, sanitize(resolved?.resolvedName || ''), launchBase, appIdToken, ...(Array.isArray(focusHintTokens) ? focusHintTokens : [])]
                    .map((item) => sanitize(item))
                    .filter((item) => item && item.length >= 4 && !disallowedTokens.has(item.toLowerCase()));
                const tryFocusAndWait = async () => {
                    for (const token of tokenCandidates) {
                        await focusApplicationWindow({ expectedAppName: token });
                        const verified = await waitForWindow({ expectedAppName: token, timeoutMs: shortFocusWaitMs });
                        if (verified.ok) return { ok: true, token, info: verified };
                    }
                    return { ok: false, error: 'focus_token_miss' };
                };
                let focusedResult = await tryFocusAndWait();
                if (!focusedResult.ok && resolved.ok && Boolean(allowLaunchOnFocusMiss)) {
                    await launchResolvedApplication(resolved);
                    await new Promise((resolve) => setTimeout(resolve, settleSleepMs));
                    focusedResult = await tryFocusAndWait();
                }
                if (!focusedResult.ok) {
                    captureTargetName = expectedAppName;
                    focusInfo = null;
                } else {
                    captureTargetName = sanitize(focusedResult.token || expectedAppName);
                    focusInfo = focusedResult.info || null;
                }
            }
        }
        const targetPath = sanitize(outputPath)
            ? path.resolve(process.cwd(), sanitize(outputPath))
            : path.join(config.workspaceDir, 'automation', timestampToken(), 'computer-snapshots', 'snapshot.png');
        await ensureDir(path.dirname(targetPath));
        const captured = expectedAppName
            ? await captureNamedWindowScreenshot({ appName: captureTargetName || expectedAppName, screenshotPath: targetPath })
            : await captureActiveWindowScreenshot({ screenshotPath: targetPath });
        if (!captured.ok) return { ok: false, error: sanitize(captured.error || 'snapshot_capture_failed') };
        return {
            ok: true,
            path: sanitize(captured.path || targetPath),
            width: Number(captured.width || 0),
            height: Number(captured.height || 0),
            appName: expectedAppName,
            focusedProcessName: sanitize(captured.processName || focusInfo?.processName || ''),
            focusedWindowTitle: sanitize(captured.windowTitle || focusInfo?.windowTitle || ''),
            focusedPid: Number(captured.pid || focusInfo?.pid || 0)
        };
    };

    return {
        captureActiveWindowScreenshot,
        captureComputerSnapshot
    };
};
