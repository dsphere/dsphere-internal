import { getSessionUserId } from '../../../sessionStore.js';

export const createSkillsCommandHandlers = (deps = {}) => {
    const {
        process,
        config,
        ws,
        S,
        WHITE,
        GRAY,
        BR_CYAN,
        BR_GREEN,
        BR_YELLOW,
        BR_MAGENTA,
        BOLD,
        c,
        printJson,
        printSection,
        printKv,
        printSuccess,
        printWarn,
        printError,
        printHint,
        withLoading
    } = deps;

    const WS_TIMEOUT = 30_000;

    const printSkillRow = (skill, index) => {
        const num = c(GRAY, String(index + 1).padStart(3, ' '));
        const name = c(WHITE, String(skill.name || 'Untitled').slice(0, 40));
        const version = c(GRAY, skill.version || '');
        const installed = skill.installed
            ? c(BR_GREEN, 'installed')
            : c(GRAY, 'available');
        const tags = (skill.tags || []).slice(0, 3).join(', ');
        console.log(`   ${num}  ${name}  ${version}  ${installed}`);
        if (tags) {
            console.log(`        ${c(GRAY, S.bar)}  ${c(BR_CYAN, tags)}`);
        }
    };

    const cmdSkillsList = async ({ flags }) => {
        const userId = getSessionUserId();
        if (!userId) {
            printError('Not signed in. Run `dsphere login` first.');
            process.exit(1);
        }
        const payload = {
            search: flags.search || undefined,
            limit: Number(flags.limit) || 50,
            offset: Number(flags.offset) || 0
        };
        const result = await withLoading(
            'Loading skills',
            () => ws.request('runner.cli.skills.list', payload, WS_TIMEOUT),
            { enabled: !flags.json }
        );
        if (flags.json) {
            printJson(result);
            return;
        }
        const skills = result?.data || [];
        printSection('Skill Marketplace');
        printKv('Total', c(WHITE + BOLD, String(result?.total || skills.length)));
        console.log('');
        if (skills.length === 0) {
            console.log(`   ${c(GRAY, '(no skills found)')}`);
        } else {
            for (let i = 0; i < skills.length; i++) {
                printSkillRow(skills[i], i);
            }
        }
        console.log('');
    };

    const cmdSkillsSearch = async ({ flags, args }) => {
        const userId = getSessionUserId();
        if (!userId) {
            printError('Not signed in. Run `dsphere login` first.');
            process.exit(1);
        }
        const query = args.join(' ').trim() || flags.query || '';
        if (!query) {
            printError('Search query is required. Usage: dsphere skills search <query>');
            process.exit(1);
        }
        const payload = {
            goal: query,
            userId,
            limit: Number(flags.limit) || 5
        };
        const result = await withLoading(
            'Searching skills',
            () => ws.request('runner.cli.skills.match', payload, WS_TIMEOUT),
            { enabled: !flags.json }
        );
        if (flags.json) {
            printJson(result);
            return;
        }
        const matches = result?.matches || [];
        printSection('Skill Search Results');
        printKv('Query', c(BR_CYAN, query));
        printKv('Matches', c(WHITE + BOLD, String(matches.length)));
        console.log('');
        if (matches.length === 0) {
            console.log(`   ${c(GRAY, '(no matching skills)')}`);
            printHint('Try different keywords or check available skills with `dsphere skills list`');
        } else {
            for (let i = 0; i < matches.length; i++) {
                const match = matches[i];
                const num = c(GRAY, String(i + 1).padStart(3, ' '));
                const name = c(WHITE, String(match.name || match.skillId || 'Unknown').slice(0, 40));
                const score = match.score ? c(BR_YELLOW, `${Math.round(match.score * 100)}%`) : '';
                console.log(`   ${num}  ${name}  ${score}`);
                if (match.description) {
                    console.log(`        ${c(GRAY, S.bar)}  ${c(GRAY, match.description.slice(0, 60))}`);
                }
            }
        }
        console.log('');
    };

    const cmdSkillsInstall = async ({ flags, args }) => {
        const userId = getSessionUserId();
        if (!userId) {
            printError('Not signed in. Run `dsphere login` first.');
            process.exit(1);
        }
        const skillId = args[0] || flags.id || flags.skill;
        if (!skillId) {
            printError('Skill ID is required. Usage: dsphere skills install <skill-id>');
            process.exit(1);
        }
        const payload = { skillId };
        const result = await withLoading(
            `Installing skill ${skillId}`,
            () => ws.request('runner.cli.skills.install', payload, WS_TIMEOUT),
            { enabled: !flags.json }
        );
        if (flags.json) {
            printJson(result);
            return;
        }
        if (result?.success || result?.installed) {
            printSuccess(`Skill "${skillId}" installed successfully`);
        } else {
            printWarn(result?.message || 'Install result unknown');
        }
    };

    const cmdSkillsUninstall = async ({ flags, args }) => {
        const userId = getSessionUserId();
        if (!userId) {
            printError('Not signed in. Run `dsphere login` first.');
            process.exit(1);
        }
        const skillId = args[0] || flags.id || flags.skill;
        if (!skillId) {
            printError('Skill ID is required. Usage: dsphere skills uninstall <skill-id>');
            process.exit(1);
        }
        const payload = { skillId };
        const result = await withLoading(
            `Uninstalling skill ${skillId}`,
            () => ws.request('runner.cli.skills.uninstall', payload, WS_TIMEOUT),
            { enabled: !flags.json }
        );
        if (flags.json) {
            printJson(result);
            return;
        }
        if (result?.success || result?.uninstalled) {
            printSuccess(`Skill "${skillId}" uninstalled`);
        } else {
            printWarn(result?.message || 'Uninstall result unknown');
        }
    };

    const cmdSkillsInfo = async ({ flags, args }) => {
        const userId = getSessionUserId();
        if (!userId) {
            printError('Not signed in. Run `dsphere login` first.');
            process.exit(1);
        }
        const skillId = args[0] || flags.id || flags.skill;
        if (!skillId) {
            printError('Skill ID is required. Usage: dsphere skills info <skill-id>');
            process.exit(1);
        }
        const payload = { skillId };
        const result = await withLoading(
            'Loading skill info',
            () => ws.request('runner.cli.skills.info', payload, WS_TIMEOUT),
            { enabled: !flags.json }
        );
        if (flags.json) {
            printJson(result);
            return;
        }
        const skill = result || {};
        printSection('Skill Info');
        printKv('Name', c(WHITE + BOLD, skill.name || skillId));
        printKv('Version', c(BR_CYAN, skill.version || '-'));
        printKv('Description', c(GRAY, skill.description || '-'));
        printKv('Tags', c(BR_MAGENTA, (skill.tags || []).join(', ') || '-'));
        printKv('Installed', skill.installed ? c(BR_GREEN, 'Yes') : c(GRAY, 'No'));
        if (skill.skillIds?.length) {
            printKv('Runtime IDs', c(GRAY, skill.skillIds.join(', ')));
        }
        if (skill.createdByName) {
            printKv('Uploader', c(GRAY, skill.createdByName));
        }
        console.log('');
    };

    const cmdSkillsMatch = async ({ flags, args }) => {
        const userId = getSessionUserId();
        if (!userId) {
            printError('Not signed in. Run `dsphere login` first.');
            process.exit(1);
        }
        const goal = args.join(' ').trim() || flags.goal || '';
        if (!goal) {
            printError('Goal description is required. Usage: dsphere skills match <goal>');
            process.exit(1);
        }
        const payload = {
            goal,
            userId,
            limit: Number(flags.limit) || 3
        };
        const result = await withLoading(
            'Matching skills to goal',
            () => ws.request('runner.cli.skills.match', payload, WS_TIMEOUT),
            { enabled: !flags.json }
        );
        if (flags.json) {
            printJson(result);
            return;
        }
        const matches = result?.matches || [];
        printSection('Skill Match Results');
        printKv('Goal', c(BR_CYAN, goal));
        printKv('Considered', c(GRAY, String(result?.consideredCount || 0)));
        printKv('Matches', c(WHITE + BOLD, String(matches.length)));
        console.log('');
        if (matches.length === 0) {
            console.log(`   ${c(GRAY, '(no skills matched your goal)')}`);
            printHint('Install more skills or refine your goal description.');
        } else {
            for (let i = 0; i < matches.length; i++) {
                const match = matches[i];
                const num = c(GRAY, String(i + 1).padStart(3, ' '));
                const name = c(WHITE, String(match.name || match.skillId || 'Unknown').slice(0, 40));
                const score = match.score ? c(BR_YELLOW, `${Math.round(match.score * 100)}%`) : '';
                console.log(`   ${num}  ${name}  ${score}`);
                if (match.description) {
                    console.log(`        ${c(GRAY, S.bar)}  ${c(GRAY, match.description.slice(0, 60))}`);
                }
            }
            if (result?.requiresConfirmation) {
                console.log('');
                printHint('Use `dsphere skills install <skill-id>` to add a skill to your environment.');
            }
        }
        console.log('');
    };

    const cmdSkillsMy = async ({ flags }) => {
        const userId = getSessionUserId();
        if (!userId) {
            printError('Not signed in. Run `dsphere login` first.');
            process.exit(1);
        }
        const payload = { userId };
        const result = await withLoading(
            'Loading my installed skills',
            () => ws.request('runner.cli.skills.my', payload, WS_TIMEOUT),
            { enabled: !flags.json }
        );
        if (flags.json) {
            printJson(result);
            return;
        }
        const skills = result?.data || [];
        printSection('My Installed Skills');
        printKv('Total', c(WHITE + BOLD, String(skills.length)));
        console.log('');
        if (skills.length === 0) {
            console.log(`   ${c(GRAY, '(no skills installed)')}`);
            printHint('Use `dsphere skills search <query>` or `dsphere skills list` to find skills.');
        } else {
            for (let i = 0; i < skills.length; i++) {
                printSkillRow({ ...skills[i], installed: true }, i);
            }
        }
        console.log('');
    };

    return {
        cmdSkillsList,
        cmdSkillsSearch,
        cmdSkillsInstall,
        cmdSkillsUninstall,
        cmdSkillsInfo,
        cmdSkillsMatch,
        cmdSkillsMy
    };
};
