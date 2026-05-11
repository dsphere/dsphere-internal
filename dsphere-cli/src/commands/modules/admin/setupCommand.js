import { checkNodeVersion, setupPythonVenv, copyEnvExample } from '../../../core/setupUtils.js';

export const cmdSetup = async () => {
    console.log('\n\x1b[36m[dsphere setup]\x1b[0m Starting environment setup...\n');

    const nodeCheck = checkNodeVersion();
    if (!nodeCheck.ok) {
        process.exit(1);
    }

    const pythonResult = await setupPythonVenv();

    copyEnvExample();

    console.log('\n' + '─'.repeat(50));
    if (pythonResult.ok) {
        console.log('\x1b[32m✓\x1b[0m Setup completed successfully.');
    } else if (pythonResult.skipped) {
        console.log('\x1b[33m⚠\x1b[0m Setup completed (Python skipped — computer-use features unavailable).');
    } else {
        console.log('\x1b[31m✗\x1b[0m Setup completed with errors. Check output above.');
    }
    console.log('');
    console.log('  Next steps:');
    console.log('    \x1b[1mdsphere doctor\x1b[0m    Verify your installation');
    console.log('    \x1b[1mdsphere signin\x1b[0m    Sign in to your DSphere account');
    console.log('    \x1b[1mdsphere start\x1b[0m     Start the desktop runner');
    console.log('    \x1b[1mdsphere help\x1b[0m      Show all available commands');
    console.log('');
};
