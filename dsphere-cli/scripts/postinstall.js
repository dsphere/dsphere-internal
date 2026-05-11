#!/usr/bin/env node

const isGlobalInstall = !process.env.INIT_CWD
    || process.env.npm_config_global === 'true'
    || (process.env.npm_command || '').includes('install');

if (isGlobalInstall) {
    console.log('');
    console.log('  \x1b[36mdsphere-cli\x1b[0m installed successfully.');
    console.log('');
    console.log('  Next steps:');
    console.log('    \x1b[1mdsphere setup\x1b[0m     Install Python dependencies for computer-use features');
    console.log('    \x1b[1mdsphere doctor\x1b[0m    Verify your installation');
    console.log('    \x1b[1mdsphere help\x1b[0m      Show all available commands');
    console.log('');
}
