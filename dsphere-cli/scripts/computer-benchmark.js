#!/usr/bin/env node
import fsPromises from 'fs/promises';
import path from 'path';
import { runComputerAutomationGoal } from '../src/agent/computer/computerRuntime.js';
import { config } from '../src/config.js';

const parseArgs = (argv = []) => {
    const args = { runs: 5, maxSteps: 12, goals: [] };
    for (let i = 0; i < argv.length; i += 1) {
        const token = String(argv[i] || '').trim();
        const next = String(argv[i + 1] || '').trim();
        if ((token === '--runs' || token === '-n') && next) {
            args.runs = Math.max(1, Math.min(20, Number(next) || 5));
            i += 1;
            continue;
        }
        if ((token === '--max-steps' || token === '--computer-max-steps') && next) {
            args.maxSteps = Math.max(1, Math.min(30, Number(next) || 12));
            i += 1;
            continue;
        }
        if (token === '--goal' && next) {
            args.goals.push(next);
            i += 1;
        }
    }
    if (!args.goals.length) {
        args.goals = [
            'open calculator and calculate 1 + 1',
            'open notepad and type hello world',
            'open calculator'
        ];
    }
    return args;
};

const percentile = (values = [], p = 50) => {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
};

const withEnv = async (overrides, fn) => {
    const original = {};
    for (const [key, value] of Object.entries(overrides || {})) {
        original[key] = process.env[key];
        process.env[key] = String(value);
    }
    try {
        return await fn();
    } finally {
        for (const key of Object.keys(overrides || {})) {
            if (original[key] == null) delete process.env[key];
            else process.env[key] = original[key];
        }
    }
};

const aggregatePhase = (runs = []) => {
    const durations = runs.map((item) => Number(item.elapsedMs || 0));
    const successCount = runs.filter((item) => item.ok).length;
    const aiPlannerCalls = runs.reduce((sum, item) => sum + Number(item.metrics?.aiPlannerCalls || 0), 0);
    const aiGoalChecks = runs.reduce((sum, item) => sum + Number(item.metrics?.aiGoalCheckCalls || 0), 0);
    return {
        totalRuns: runs.length,
        successRate: runs.length ? Number((successCount / runs.length).toFixed(4)) : 0,
        p50Ms: percentile(durations, 50),
        p95Ms: percentile(durations, 95),
        meanAiPlannerCalls: runs.length ? Number((aiPlannerCalls / runs.length).toFixed(2)) : 0,
        meanAiGoalChecks: runs.length ? Number((aiGoalChecks / runs.length).toFixed(2)) : 0
    };
};

const runPhase = async ({ phaseName, goals, runsPerGoal, maxSteps, env }) => {
    const records = [];
    console.log(`\n[${phaseName}] Running ${goals.length} goal(s) x ${runsPerGoal} ...`);
    for (const goal of goals) {
        for (let i = 1; i <= runsPerGoal; i += 1) {
            const run = await withEnv(env, async () => runComputerAutomationGoal({
                goal,
                computerMaxSteps: maxSteps,
                onProgress: undefined
            }));
            const metrics = run?.result?.perfMetrics || {};
            records.push({
                phase: phaseName,
                goal,
                index: i,
                ok: Boolean(run?.ok),
                elapsedMs: Number(run?.exit?.elapsedMs || metrics?.elapsedMs || 0),
                metrics: {
                    aiPlannerCalls: Number(metrics?.aiPlannerCalls || 0),
                    aiGoalCheckCalls: Number(metrics?.aiGoalCheckCalls || 0),
                    memoryReplayHits: Number(metrics?.memoryReplayHits || 0),
                    deterministicHits: Number(metrics?.deterministicHits || 0)
                },
                finalError: String(run?.result?.finalError || '')
            });
            console.log(`  - ${phaseName} | ${goal} | run ${i}/${runsPerGoal} | ok=${String(Boolean(run?.ok))} | elapsed=${Number(run?.exit?.elapsedMs || 0)}ms`);
        }
    }
    return {
        phaseName,
        env,
        summary: aggregatePhase(records),
        runs: records
    };
};

const main = async () => {
    const args = parseArgs(process.argv.slice(2));
    const baselineEnv = {
        DSPHERE_COMPUTER_ENABLE_PROFILE_TAIL_CONTINUATION: 'false',
        DSPHERE_COMPUTER_ENABLE_HARD_FALLBACK: 'false',
        DSPHERE_COMPUTER_ENABLE_FAST_WINDOW_FOCUS: 'false',
        DSPHERE_COMPUTER_WINDOW_WAIT_POLL_MS: '300',
        DSPHERE_COMPUTER_WINDOW_WAIT_TIMEOUT_MS: '12000',
        DSPHERE_COMPUTER_SNAPSHOT_FOCUS_WAIT_MS: '4500',
        DSPHERE_COMPUTER_SNAPSHOT_LAUNCH_WAIT_MS: '5500',
        DSPHERE_COMPUTER_SNAPSHOT_SETTLE_MS: '400'
    };
    const optimizedEnv = {
        DSPHERE_COMPUTER_ENABLE_PROFILE_TAIL_CONTINUATION: 'true',
        DSPHERE_COMPUTER_ENABLE_HARD_FALLBACK: 'true',
        DSPHERE_COMPUTER_ENABLE_FAST_WINDOW_FOCUS: 'true',
        DSPHERE_COMPUTER_WINDOW_WAIT_POLL_MS: process.env.DSPHERE_COMPUTER_WINDOW_WAIT_POLL_MS || '180',
        DSPHERE_COMPUTER_WINDOW_WAIT_TIMEOUT_MS: process.env.DSPHERE_COMPUTER_WINDOW_WAIT_TIMEOUT_MS || '6500',
        DSPHERE_COMPUTER_SNAPSHOT_FOCUS_WAIT_MS: process.env.DSPHERE_COMPUTER_SNAPSHOT_FOCUS_WAIT_MS || '2200',
        DSPHERE_COMPUTER_SNAPSHOT_LAUNCH_WAIT_MS: process.env.DSPHERE_COMPUTER_SNAPSHOT_LAUNCH_WAIT_MS || '4200',
        DSPHERE_COMPUTER_SNAPSHOT_SETTLE_MS: process.env.DSPHERE_COMPUTER_SNAPSHOT_SETTLE_MS || '150'
    };

    const baseline = await runPhase({
        phaseName: 'baseline',
        goals: args.goals,
        runsPerGoal: args.runs,
        maxSteps: args.maxSteps,
        env: baselineEnv
    });
    const optimized = await runPhase({
        phaseName: 'optimized',
        goals: args.goals,
        runsPerGoal: args.runs,
        maxSteps: args.maxSteps,
        env: optimizedEnv
    });

    const report = {
        generatedAt: new Date().toISOString(),
        runsPerGoal: args.runs,
        maxSteps: args.maxSteps,
        goals: args.goals,
        baseline,
        optimized,
        rolloutRecommendation: optimized.summary.successRate >= baseline.summary.successRate
            && optimized.summary.p50Ms <= baseline.summary.p50Ms
            ? 'promote_optimized_defaults'
            : 'keep_feature_flags_and_iterate'
    };

    const outDir = path.join(config.workspaceDir, 'automation', 'benchmarks');
    await fsPromises.mkdir(outDir, { recursive: true });
    const outPath = path.join(outDir, `computer-workflow-benchmark-${Date.now()}.json`);
    await fsPromises.writeFile(outPath, JSON.stringify(report, null, 2), 'utf8');

    console.log('\nBenchmark Summary');
    console.log(`- baseline  : p50=${baseline.summary.p50Ms}ms p95=${baseline.summary.p95Ms}ms success=${baseline.summary.successRate}`);
    console.log(`- optimized : p50=${optimized.summary.p50Ms}ms p95=${optimized.summary.p95Ms}ms success=${optimized.summary.successRate}`);
    console.log(`- recommendation: ${report.rolloutRecommendation}`);
    console.log(`- report: ${outPath}`);
};

main().catch((error) => {
    console.error(`computer benchmark failed: ${String(error?.message || error)}`);
    process.exitCode = 1;
});

