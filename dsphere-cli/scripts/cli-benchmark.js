#!/usr/bin/env node
/**
 * CLI performance benchmark — measures startup and command latency for common
 * dsphere commands under healthy and degraded (server-unavailable) conditions.
 *
 * Usage:
 *   node scripts/cli-benchmark.js
 *   node scripts/cli-benchmark.js --runs 10
 *   node scripts/cli-benchmark.js --out ./my-baseline.json
 */
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_PATH = path.resolve(__dirname, '..', 'src', 'cli.js');

const parseArgs = (argv = []) => {
    const args = { runs: 5, out: '' };
    for (let i = 0; i < argv.length; i += 1) {
        const token = String(argv[i] || '').trim();
        const next = String(argv[i + 1] || '').trim();
        if ((token === '--runs' || token === '-n') && next) {
            args.runs = Math.max(1, Math.min(50, Number(next) || 5));
            i += 1;
        }
        if ((token === '--out' || token === '-o') && next) {
            args.out = next;
            i += 1;
        }
    }
    return args;
};

const spawnCommand = (args, env = {}) => new Promise((resolve) => {
    const start = performance.now();
    const merged = { ...process.env, ...env };
    const child = execFile(process.execPath, [CLI_PATH, ...args], {
        cwd: path.resolve(__dirname, '..'),
        env: merged,
        timeout: 30_000,
        maxBuffer: 4 * 1024 * 1024
    }, (error, stdout, stderr) => {
        const elapsed = performance.now() - start;
        resolve({
            elapsedMs: Math.round(elapsed * 100) / 100,
            exitCode: error?.code ?? child.exitCode ?? 0,
            stdout: String(stdout || ''),
            stderr: String(stderr || ''),
            error: error ? String(error.message || error) : null
        });
    });
});

const percentile = (values, p) => {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
};

const aggregate = (runs) => {
    const durations = runs.map((r) => r.elapsedMs);
    const successes = runs.filter((r) => r.exitCode === 0 || r.exitCode === null).length;
    return {
        count: runs.length,
        successCount: successes,
        p50Ms: percentile(durations, 50),
        p95Ms: percentile(durations, 95),
        minMs: Math.min(...durations),
        maxMs: Math.max(...durations),
        meanMs: Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 100) / 100
    };
};

const DEAD_SERVER = 'http://127.0.0.1:19999';

const BENCHMARKS = [
    { label: 'help', args: ['help'], envOverrides: {} },
    { label: 'help --json', args: ['help', '--json'], envOverrides: {} },
    { label: 'pid --json', args: ['pid', '--json'], envOverrides: {} },
    { label: 'status --json', args: ['status', '--json'], envOverrides: {} },
    { label: 'config --json', args: ['config', '--json'], envOverrides: {} },
    { label: 'pid --json (offline)', args: ['pid', '--json'], envOverrides: { RUNNER_SERVER_URL: DEAD_SERVER } },
    { label: 'status --json (offline)', args: ['status', '--json'], envOverrides: { RUNNER_SERVER_URL: DEAD_SERVER } },
    { label: 'config --json (offline)', args: ['config', '--json'], envOverrides: { RUNNER_SERVER_URL: DEAD_SERVER } },
];

const main = async () => {
    const args = parseArgs(process.argv.slice(2));
    const results = {};
    const totalCommands = BENCHMARKS.length * args.runs;
    let completed = 0;

    console.log(`\nDSphere CLI Benchmark — ${args.runs} run(s) per command\n`);

    for (const bench of BENCHMARKS) {
        const runs = [];
        for (let i = 0; i < args.runs; i += 1) {
            const result = await spawnCommand(bench.args, bench.envOverrides);
            runs.push(result);
            completed += 1;
            const pct = Math.round((completed / totalCommands) * 100);
            process.stdout.write(`\r  [${pct}%] ${bench.label} run ${i + 1}/${args.runs} — ${result.elapsedMs}ms`);
        }
        process.stdout.write('\n');

        const summary = aggregate(runs);
        results[bench.label] = {
            args: bench.args,
            envOverrides: Object.keys(bench.envOverrides),
            summary,
            runs: runs.map(({ elapsedMs, exitCode, error }) => ({ elapsedMs, exitCode, error }))
        };

        console.log(`    p50=${summary.p50Ms}ms  p95=${summary.p95Ms}ms  min=${summary.minMs}ms  max=${summary.maxMs}ms  success=${summary.successCount}/${summary.count}`);
    }

    const report = {
        generatedAt: new Date().toISOString(),
        nodeVersion: process.version,
        platform: process.platform,
        runsPerCommand: args.runs,
        benchmarks: results
    };

    const benchDir = path.resolve(__dirname, '..', 'benchmarks');
    fs.mkdirSync(benchDir, { recursive: true });
    const outPath = args.out || path.join(benchDir, `cli-baseline-${Date.now()}.json`);
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');

    console.log(`\nReport saved: ${outPath}\n`);

    console.log('Summary:');
    for (const [label, data] of Object.entries(results)) {
        const s = data.summary;
        console.log(`  ${label.padEnd(30)} p50=${String(s.p50Ms).padStart(8)}ms  p95=${String(s.p95Ms).padStart(8)}ms`);
    }
    console.log('');
};

main().catch((error) => {
    console.error('CLI benchmark failed:', error?.message || error);
    process.exitCode = 1;
});
