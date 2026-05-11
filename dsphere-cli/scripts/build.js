#!/usr/bin/env node

import { runCommand, setupPythonVenv, NPM_COMMAND, PROJECT_ROOT } from '../src/core/setupUtils.js';

const fail = (message) => {
    console.error(`\n[build] ERROR: ${message}`);
    process.exit(1);
};

const main = async () => {
    console.log('[build] DSphere CLI dependency bootstrap started.');

    const npmInstall = await runCommand({
        command: NPM_COMMAND,
        args: ['install'],
        stepName: 'Install Node.js dependencies'
    });
    if (!npmInstall.ok) fail('npm install failed.');

    const pythonResult = await setupPythonVenv();
    if (!pythonResult.ok && !pythonResult.skipped) {
        fail('Python environment setup failed.');
    }

    console.log('\n[build] Completed successfully.');
    console.log('[build] Next steps: copy .env.example to .env if needed, then run npm start.');
};

main().catch((error) => fail(String(error?.message || error)));
