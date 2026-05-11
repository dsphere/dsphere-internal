export const createScanRulesCommandHandlers = (deps = {}) => {
    const {
        path,
        process,
        scanLocalProjectRules,
        S,
        WHITE,
        GRAY,
        BR_CYAN,
        BR_GREEN,
        BR_YELLOW,
        BR_RED,
        BR_MAGENTA,
        BOLD,
        c,
        printJson,
        printSection,
        printKv,
        printError,
        withLoading
    } = deps;

    const cmdScanRules = async ({ flags }) => {
        const projectPath = String(flags.path || '').trim();
        if (!projectPath) {
            printError('Missing --path <project_path>');
            process.exit(1);
        }
        const projectName = String(flags['project-name'] || '').trim();
        const productLine = String(flags['product-line'] || '').trim();

        const result = await withLoading(`Scanning ${path.resolve(projectPath)}`, () => scanLocalProjectRules({ projectPath, projectName, productLine }), { enabled: !flags.json });

        if (flags.json) {
            printJson(result);
            return;
        }

        printSection('Project Scan');
        printKv('Project', c(WHITE + BOLD, result.projectName));
        printKv('Path', c(GRAY, result.projectPath));
        printKv('At', c(GRAY, result.generatedAt));

        printSection('Summary');
        printKv('Files', `${c(WHITE, String(result.summary.scannedFiles))} ${c(GRAY, `(${result.summary.scannedSourceFileCount} source, ${result.summary.scannedRuleFileCount} rules)`)}`);
        printKv('UI Components', c(BR_CYAN, String(result.summary.detectedUiComponentCount)));
        printKv('Rules', c(BR_GREEN, String(result.summary.synthesizedRuleCount)));

        if (result.uiComponents.length > 0) {
            printSection(`UI Components (${Math.min(20, result.uiComponents.length)})`);
            for (const comp of result.uiComponents.slice(0, 20)) {
                console.log(`    ${c(BR_CYAN, S.dot)} ${c(WHITE, comp.name)} ${c(GRAY, comp.paths[0] || '')} ${c(GRAY, `decl=${comp.declarationCount} jsx=${comp.jsxTagHits}`)}`);
            }
        }

        if (result.generatedRules.length > 0) {
            printSection(`Rules (${Math.min(15, result.generatedRules.length)})`);
            for (const rule of result.generatedRules.slice(0, 15)) {
                const conf = (Number(rule.confidence || 0) * 100).toFixed(0);
                const confColor = conf >= 70 ? BR_GREEN : conf >= 40 ? BR_YELLOW : BR_RED;
                console.log(`    ${c(BR_MAGENTA, S.star)} ${c(WHITE + BOLD, rule.title)} ${c(GRAY, rule.scope)} ${c(confColor, conf + '%')}`);
                console.log(`      ${c(GRAY, rule.instruction.slice(0, 120))}`);
            }
        }
        console.log('');
    };

    return { cmdScanRules };
};
