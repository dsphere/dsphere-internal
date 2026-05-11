export const createArchiveCommandHandlers = (deps = {}) => {
    const {
        fs,
        path,
        process,
        S,
        W,
        c,
        YELLOW,
        GRAY,
        WHITE,
        BR_CYAN,
        BR_GREEN,
        BR_MAGENTA,
        BOLD,
        printJson,
        printSection,
        printKv,
        printWarn,
        printError,
        promptInput
    } = deps;

    const cmdArchives = async ({ flags }) => {
        const resolveArchiveBaseDir = () => {
            const candidates = [
                path.resolve(process.cwd(), '.dsphere', '.coding', '.conversation'),
                path.resolve(process.cwd(), '..', '.dsphere', '.coding', '.conversation')
            ];
            return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isDirectory()) || candidates[0];
        };
        const archiveBaseDir = resolveArchiveBaseDir();
        const taskId = String(flags['task-id'] || '').trim();
        const title = String(flags.title || '').trim();
        const fileName = String(flags['file-name'] || '').trim();

        if (!taskId && !title && !fileName) {
            if (!fs.existsSync(archiveBaseDir)) {
                printWarn(`No archive directory found at ${c(GRAY, archiveBaseDir)}`);
                return;
            }
            const entries = fs.readdirSync(archiveBaseDir, { withFileTypes: true })
                .filter((e) => e.isDirectory())
                .map((e) => e.name)
                .sort((a, b) => b.localeCompare(a));
            if (flags.json) {
                printJson(entries);
                return;
            }
            printSection(`Archives (${entries.length})`);
            for (const name of entries.slice(0, 50)) {
                const promptFile = path.join(archiveBaseDir, name, '01-user-prompt.txt');
                let preview = '';
                try {
                    preview = fs.readFileSync(promptFile, 'utf8').replace(/\s+/g, ' ').trim().slice(0, 80);
                } catch { /* ignore */ }
                console.log(`    ${c(BR_CYAN, S.arrow)} ${c(WHITE, name)}${preview ? `  ${c(GRAY, preview)}` : ''}`);
            }
            if (entries.length > 50) {
                console.log(c(GRAY, `    ${S.ellipsis} and ${entries.length - 50} more`));
            }
            console.log('');
            return;
        }

        const normalizeSearch = (v) => String(v || '').trim().toLowerCase();
        const terms = [taskId, title, fileName].map(normalizeSearch).filter(Boolean);
        if (!fs.existsSync(archiveBaseDir)) {
            console.log(c(YELLOW, 'No archive directory found.'));
            return;
        }
        const entries = fs.readdirSync(archiveBaseDir, { withFileTypes: true })
            .filter((e) => e.isDirectory())
            .map((e) => e.name)
            .sort((a, b) => b.localeCompare(a));
        const matches = [];
        if (taskId) {
            const directDir = path.join(archiveBaseDir, taskId);
            if (fs.existsSync(directDir) && fs.statSync(directDir).isDirectory()) {
                matches.push({ id: taskId, path: directDir, matchedOn: ['taskIdFolderName'] });
            }
        }
        const readSafe = (fp) => { try { return fs.readFileSync(fp, 'utf8'); } catch { return ''; } };
        for (const entryName of entries) {
            if (taskId && entryName === taskId) continue;
            const dir = path.join(archiveBaseDir, entryName);
            const prompt = readSafe(path.join(dir, '01-user-prompt.txt'));
            const summary = readSafe(path.join(dir, '02-summary-and-notes.txt'));
            const haystack = `${normalizeSearch(prompt)}\n${normalizeSearch(summary)}`;
            const matched = terms.filter((t) => haystack.includes(t));
            if (matched.length > 0) {
                matches.push({
                    id: entryName, path: dir, matchedOn: matched,
                    prompt: prompt.replace(/\s+/g, ' ').trim().slice(0, 100),
                    summary: summary.replace(/\s+/g, ' ').trim().slice(0, 100)
                });
            }
        }
        if (flags.json) {
            printJson(matches);
            return;
        }
        printSection(`Matches (${matches.length})`);
        if (matches.length === 0) {
            printWarn('No matches found.');
        }
        for (const m of matches) {
            console.log(`    ${c(BR_CYAN, S.arrow)} ${c(WHITE, m.id)} ${c(GRAY, `[${m.matchedOn.join(', ')}]`)}`);
            if (m.prompt) console.log(`      ${c(GRAY, m.prompt)}`);
        }
        console.log('');
    };

    const cmdArchive = async ({ flags }) => {
        const archivePath = String(flags.path || '').trim();
        if (!archivePath) {
            printError('Missing --path <archive_path>');
            process.exit(1);
        }
        const resolved = path.resolve(archivePath);
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
            printError(`Archive path does not exist: ${resolved}`);
            process.exit(1);
        }
        const readSafe = (fp) => { try { return fs.readFileSync(fp, 'utf8'); } catch { return ''; } };
        const promptText = readSafe(path.join(resolved, '01-user-prompt.txt'));
        const summaryText = readSafe(path.join(resolved, '02-summary-and-notes.txt'));

        const files = [];
        const walk = (dir) => {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(dir, entry.name);
                if (entry.isDirectory()) { walk(fullPath); continue; }
                files.push(path.relative(resolved, fullPath).replace(/\\/g, '/'));
            }
        };
        walk(resolved);

        if (flags.json) {
            printJson({ archivePath: resolved, folderName: path.basename(resolved), promptText, summaryText, files });
            return;
        }
        printSection(`Archive: ${path.basename(resolved)}`);
        printKv('Path', c(GRAY, resolved));

        if (promptText) {
            console.log(`\n  ${c(BR_CYAN + BOLD, S.diamond)}  ${c(BOLD + WHITE, 'User Prompt')}`);
            console.log(`  ${c(GRAY, S.boxH.repeat(W))}`);
            for (const aLine of promptText.split('\n').slice(0, 20)) {
                console.log(`    ${aLine}`);
            }
        }
        if (summaryText) {
            console.log(`\n  ${c(BR_GREEN + BOLD, S.diamond)}  ${c(BOLD + WHITE, 'Summary')}`);
            console.log(`  ${c(GRAY, S.boxH.repeat(W))}`);
            for (const aLine of summaryText.split('\n').slice(0, 30)) {
                console.log(`    ${aLine}`);
            }
        }
        if (files.length > 0) {
            console.log(`\n  ${c(BR_MAGENTA + BOLD, S.diamond)}  ${c(BOLD + WHITE, `Files (${files.length})`)}`);
            console.log(`  ${c(GRAY, S.boxH.repeat(W))}`);
            for (const f of files) {
                console.log(`    ${c(GRAY, S.bar)} ${c(GRAY, f)}`);
            }
        }
        console.log('');
    };

    const parseSkillIdFlag = (value) => String(value || '')
        .split(',')
        .map((item) => String(item || '').trim())
        .filter(Boolean);

    const promptSkillConfirmation = async (matches = []) => {
        if (!process.stdin.isTTY || matches.length <= 0) {
            return [];
        }
        printSection('Skill Match Suggestions');
        for (let i = 0; i < matches.length; i++) {
            const row = matches[i];
            const runtimeIds = Array.isArray(row?.selectedSkillIds) ? row.selectedSkillIds : [];
            const score = Number(row?.score);
            const scoreLabel = Number.isFinite(score) ? score.toFixed(2) : '-';
            console.log(`    ${c(BR_CYAN, `[${i + 1}]`)} ${c(WHITE, row?.name || row?.skillRecordId || 'unknown')}`);
            console.log(`       ${c(GRAY, `score=${scoreLabel}`)} ${c(GRAY, S.bullet)} ${c(GRAY, (row?.reason || '').slice(0, 180) || 'No reason')}`);
            if (runtimeIds.length > 0) {
                console.log(`       ${c(GRAY, 'skillIds:')} ${c(BR_MAGENTA, runtimeIds.join(', '))}`);
            }
        }
        console.log(`\n  ${c(GRAY, 'Confirm selection: enter index (1-3), comma list, or press Enter to skip.')}`);
        const input = await promptInput(`  ${c(GRAY, S.arrow)} Select skill(s): `);
        const token = String(input || '').trim();
        if (!token) return [];
        const choices = token
            .split(/[,\s]+/g)
            .map((item) => Number(item))
            .filter((n) => Number.isFinite(n) && n > 0 && n <= matches.length);
        if (choices.length <= 0) return [];
        const selected = [];
        for (const idx of choices) {
            const row = matches[idx - 1];
            if (!row) continue;
            const runtimeIds = Array.isArray(row?.selectedSkillIds) ? row.selectedSkillIds : [];
            selected.push(...runtimeIds);
        }
        return Array.from(new Set(selected.map((item) => String(item || '').trim()).filter(Boolean)));
    };

    return {
        cmdArchives,
        cmdArchive,
        parseSkillIdFlag,
        promptSkillConfirmation
    };
};
