import { spawn } from 'child_process';

const sanitize = (value) => String(value || '').trim();

const resolveDefaultShell = () => {
    if (process.platform === 'win32') return 'powershell';
    return 'bash';
};

const toShellInvocation = ({ command = '', args = [], script = '', shell = '' }) => {
    const chosenShell = sanitize(shell || resolveDefaultShell());
    const commandLine = script
        ? script
        : [sanitize(command), ...(Array.isArray(args) ? args.map((item) => sanitize(item)).filter(Boolean) : [])].join(' ');
    if (process.platform === 'win32' && chosenShell.toLowerCase().includes('powershell')) {
        return {
            command: chosenShell,
            args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', commandLine]
        };
    }
    return {
        command: chosenShell,
        args: ['-lc', commandLine]
    };
};

export const executeTerminalPlanStep = async (step) => {
    const invocation = toShellInvocation(step || {});
    const timeoutMs = Math.max(500, Number(step?.timeoutMs || 90_000) || 90_000);
    return new Promise((resolve) => {
        const child = spawn(invocation.command, invocation.args, {
            cwd: sanitize(step?.cwd) || process.cwd(),
            env: process.env,
            windowsHide: true
        });
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            try { child.kill('SIGKILL'); } catch { /* ignore */ }
        }, timeoutMs);
        child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
        child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
        child.once('exit', (code, signal) => {
            clearTimeout(timer);
            resolve({
                ok: Number(code) === 0 && !timedOut,
                exitCode: Number.isFinite(Number(code)) ? Number(code) : 1,
                signal: signal || null,
                timedOut,
                stdout: stdout.trim(),
                stderr: stderr.trim()
            });
        });
        child.once('error', (error) => {
            clearTimeout(timer);
            resolve({
                ok: false,
                exitCode: 1,
                signal: null,
                timedOut: false,
                stdout: stdout.trim(),
                stderr: sanitize(error?.message || error)
            });
        });
    });
};
