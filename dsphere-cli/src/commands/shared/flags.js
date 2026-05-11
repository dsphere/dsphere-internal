export const parseFlags = (argv) => {
    const flags = {};
    const positional = [];
    let i = 0;
    while (i < argv.length) {
        const arg = argv[i];
        if (arg.startsWith('--')) {
            const key = arg.slice(2);
            const eqIndex = key.indexOf('=');
            if (eqIndex >= 0) {
                flags[key.slice(0, eqIndex)] = key.slice(eqIndex + 1);
            } else {
                const next = argv[i + 1];
                if (next && !next.startsWith('--')) {
                    flags[key] = next;
                    i++;
                } else {
                    flags[key] = true;
                }
            }
        } else {
            positional.push(arg);
        }
        i++;
    }
    return { flags, positional };
};
