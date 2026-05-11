import { spawn } from 'child_process';

export const createComputerPlatform = ({
    sanitize,
    parseJsonFromText,
    normalizeAppToken
}) => {
    const waitPollMs = Math.max(
        80,
        Math.min(1000, Number(process.env.DSPHERE_COMPUTER_WINDOW_WAIT_POLL_MS || 180) || 180)
    );
    const defaultWaitTimeoutMs = Math.max(
        1200,
        Math.min(30000, Number(process.env.DSPHERE_COMPUTER_WINDOW_WAIT_TIMEOUT_MS || 6500) || 6500)
    );

    const psLiteral = (value) => String(value || '').replace(/'/g, "''");

    const runPowerShell = async ({ script, timeoutMs = 20_000 }) => new Promise((resolve) => {
        const child = spawn('powershell', [
            '-NoProfile',
            '-NonInteractive',
            '-ExecutionPolicy',
            'Bypass',
            '-Command',
            script
        ], {
            windowsHide: true,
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

    const runAppleScript = async ({ script, timeoutMs = 10_000 }) => new Promise((resolve) => {
        const child = spawn('osascript', ['-e', script], {
            stdio: ['ignore', 'pipe', 'pipe']
        });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
            try { child.kill('SIGKILL'); } catch { /* ignore */ }
        }, Math.max(1000, Number(timeoutMs) || 10_000));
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

    const runCommand = async ({ command, args = [], timeoutMs = 12_000 }) => new Promise((resolve) => {
        const child = spawn(command, args, {
            stdio: ['ignore', 'pipe', 'pipe']
        });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
            try { child.kill('SIGKILL'); } catch { /* ignore */ }
        }, Math.max(1000, Number(timeoutMs) || 12_000));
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

    const getForegroundMacAppInfo = async () => {
        const script = `
tell application "System Events"
  set appName to name of first process whose frontmost is true
  set pidValue to unix id of first process whose frontmost is true
  return "{\\"ok\\":true,\\"processName\\":\\"" & appName & "\\",\\"windowTitle\\":\\"\\",\\"pid\\":" & pidValue & "}"
end tell
`;
        const executed = await runAppleScript({ script, timeoutMs: 8_000 });
        if (!executed.ok) {
            return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'foreground_lookup_failed') };
        }
        const parsed = parseJsonFromText(executed.stdout);
        if (!parsed?.ok) {
            return { ok: false, error: 'foreground_lookup_parse_failed' };
        }
        return {
            ok: true,
            processName: sanitize(parsed.processName),
            windowTitle: sanitize(parsed.windowTitle),
            pid: Number(parsed.pid || 0)
        };
    };

    const verifyForegroundWindow = async ({ expectedAppName }) => {
        if (process.platform === 'darwin') {
            const expected = normalizeAppToken(expectedAppName);
            if (!expected) return { ok: false, error: 'missing_expected_app_name' };
            const focused = await getForegroundMacAppInfo();
            if (!focused.ok) return focused;
            const appToken = normalizeAppToken(focused.processName);
            const titleToken = normalizeAppToken(focused.windowTitle);
            const matched = appToken.includes(expected) || expected.includes(appToken) || titleToken.includes(expected);
            return {
                ok: matched,
                processName: sanitize(focused.processName),
                windowTitle: sanitize(focused.windowTitle),
                pid: Number(focused.pid || 0),
                error: matched ? '' : 'foreground_mismatch'
            };
        }
        if (process.platform !== 'win32') return { ok: false, error: 'window_verify_unsupported_platform' };
        const expected = normalizeAppToken(expectedAppName);
        if (!expected) return { ok: false, error: 'missing_expected_app_name' };
        const script = `
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class ForegroundWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
$expected='${psLiteral(expected)}'
$h = [ForegroundWin32]::GetForegroundWindow()
if ($h -eq [IntPtr]::Zero) {
  [pscustomobject]@{ ok = $false; reason = 'no_foreground_window' } | ConvertTo-Json -Compress
  exit 0
}
$pid = 0
[ForegroundWin32]::GetWindowThreadProcessId($h, [ref]$pid) | Out-Null
$proc = Get-Process -Id $pid -ErrorAction SilentlyContinue
$sb = New-Object System.Text.StringBuilder 512
[ForegroundWin32]::GetWindowText($h, $sb, $sb.Capacity) | Out-Null
$titleText = ($sb.ToString() | Out-String).Trim()
$name = ''
if ($proc) { $name = ($proc.ProcessName | Out-String).Trim() }
$matched = ($name -like "*$expected*") -or ($titleText -like "*$expected*")
[pscustomobject]@{
  ok = $matched
  processName = $name
  windowTitle = $titleText
  pid = $pid
  reason = $(if($matched){''}else{'foreground_mismatch'})
} | ConvertTo-Json -Compress
`;
        const executed = await runPowerShell({ script, timeoutMs: 8_000 });
        if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'verify_failed') };
        const parsed = parseJsonFromText(executed.stdout);
        if (!parsed) return { ok: false, error: 'verify_parse_failed' };
        return {
            ok: Boolean(parsed.ok),
            processName: sanitize(parsed.processName),
            windowTitle: sanitize(parsed.windowTitle),
            pid: Number(parsed.pid || 0),
            error: sanitize(parsed.reason)
        };
    };

    const waitForWindow = async ({ expectedAppName, timeoutMs = defaultWaitTimeoutMs }) => {
        if (process.platform !== 'win32' && process.platform !== 'darwin') {
            return { ok: false, error: 'window_wait_unsupported_platform' };
        }
        const deadline = Date.now() + Math.max(1200, Number(timeoutMs) || defaultWaitTimeoutMs);
        while (Date.now() < deadline) {
            const focused = await verifyForegroundWindow({ expectedAppName });
            if (focused.ok) return focused;
            await new Promise((resolve) => setTimeout(resolve, waitPollMs));
        }
        return { ok: false, error: `window_not_found_or_not_focused: ${sanitize(expectedAppName)}` };
    };

    const focusApplicationWindow = async ({ expectedAppName }) => {
        const fastPathEnabled = String(process.env.DSPHERE_COMPUTER_ENABLE_FAST_WINDOW_FOCUS || 'true').trim().toLowerCase() !== 'false';
        if (fastPathEnabled) {
            const alreadyFocused = await verifyForegroundWindow({ expectedAppName });
            if (alreadyFocused.ok) return alreadyFocused;
        }
        if (process.platform === 'darwin') {
            const expected = sanitize(expectedAppName);
            if (!expected) return { ok: false, error: 'missing_expected_app_name' };
            const executed = await runAppleScript({
                script: `tell application "${expected}" to activate`,
                timeoutMs: 8_000
            });
            if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'focus_failed') };
            const verified = await verifyForegroundWindow({ expectedAppName: expected });
            return verified.ok
                ? verified
                : { ok: true, processName: sanitize(expected), windowTitle: '', pid: 0 };
        }
        if (process.platform !== 'win32') return { ok: false, error: 'window_focus_unsupported_platform' };
        const expected = sanitize(expectedAppName);
        if (!expected) return { ok: false, error: 'missing_expected_app_name' };
        const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class User32Focus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$expected='${psLiteral(expected)}'
$p = Get-Process | Where-Object {
  ($_.MainWindowHandle -ne 0) -and (
    $_.ProcessName -like "*$expected*" -or
    $_.MainWindowTitle -like "*$expected*"
  )
} | Select-Object -First 1
if (-not $p) {
  [pscustomobject]@{ ok = $false; reason = 'window_process_not_found' } | ConvertTo-Json -Compress
  exit 0
}
[User32Focus]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
[pscustomobject]@{
  ok = $true
  processName = $p.ProcessName
  windowTitle = $p.MainWindowTitle
  pid = $p.Id
} | ConvertTo-Json -Compress
`;
        const executed = await runPowerShell({ script, timeoutMs: 8_000 });
        if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'focus_failed') };
        const parsed = parseJsonFromText(executed.stdout);
        if (!parsed?.ok) return { ok: false, error: sanitize(parsed?.reason || 'focus_failed') };
        return {
            ok: true,
            processName: sanitize(parsed.processName),
            windowTitle: sanitize(parsed.windowTitle),
            pid: Number(parsed.pid || 0)
        };
    };

    const launchApplicationByName = async ({ appName }) => {
        const target = sanitize(appName);
        if (!target) return { ok: false, error: 'missing_app_name' };
        if (process.platform === 'darwin') {
            const launched = await runCommand({ command: 'open', args: ['-a', target], timeoutMs: 12_000 });
            if (!launched.ok) return { ok: false, error: sanitize(launched.stderr || launched.stdout || 'open_app_failed') };
            return { ok: true, outcome: `open -a ${target}` };
        }
        if (process.platform === 'win32') {
            const script = `Start-Process -FilePath "${psLiteral(target)}"`;
            const launched = await runPowerShell({ script, timeoutMs: 10_000 });
            if (!launched.ok) return { ok: false, error: sanitize(launched.stderr || launched.stdout || 'open_app_failed') };
            return { ok: true, outcome: `Start-Process ${target}` };
        }
        return { ok: false, error: 'open_app_unsupported_platform' };
    };

    return {
        psLiteral,
        runPowerShell,
        runAppleScript,
        runCommand,
        waitForWindow,
        focusApplicationWindow,
        verifyForegroundWindow,
        launchApplicationByName
    };
};

export const createWindowsComputerPlatform = createComputerPlatform;
