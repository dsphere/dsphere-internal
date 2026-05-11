const normalizeLower = (value) => String(value || '').trim().toLowerCase();

export const resolveManualLocalProject = ({ localProjects, productLineName, projectPathOverride, projectNameOverride }) => {
    const normalizedProductLine = String(productLineName || '').trim();
    const rows = Array.isArray(localProjects) ? localProjects : [];
    if (!normalizedProductLine && !projectPathOverride) {
        throw new Error('productLine is required when projectPath is not provided');
    }

    if (projectPathOverride) {
        return {
            productLine: normalizedProductLine || 'Unknown',
            projectName: String(projectNameOverride || '').trim() || 'Manual Project',
            projectPath: String(projectPathOverride).trim(),
            cursorCliPath: '',
            systemType: 'windows'
        };
    }

    const matches = rows.filter((item) => normalizeLower(item?.productLine) === normalizeLower(normalizedProductLine));
    if (matches.length <= 0) {
        throw new Error(`No Local Project mapping found for product line: ${normalizedProductLine}`);
    }
    if (matches.length > 1) {
        throw new Error(`Multiple Local Project mappings found for product line: ${normalizedProductLine}`);
    }
    const selected = matches[0];
    return {
        productLine: normalizedProductLine,
        projectName: String(selected?.projectName || '').trim(),
        projectPath: String(selected?.projectPath || '').trim(),
        cursorCliPath: String(selected?.cursorCliPath || '').trim(),
        systemType: normalizeLower(selected?.systemType) === 'macos' ? 'macos' : 'windows'
    };
};

export const buildProductManualPrompt = ({
    jobId,
    productLineName,
    projectName,
    projectPath
}) => {
    return [
        'Generate a concrete Product Manual for this product line by scanning the source project.',
        `Manual Job ID: ${String(jobId || '').trim() || '-'}`,
        `Product Line: ${String(productLineName || '').trim() || '-'}`,
        `Source Project Name: ${String(projectName || '').trim() || '-'}`,
        `Source Project Path: ${String(projectPath || '').trim() || '-'}`,
        '',
        'Goals:',
        '- Produce a human-readable product manual that explains business context, user flows, modules, and core capabilities.',
        '- Produce an AI-ready context file that future agents can use for precise product design and technical solution generation.',
        '',
        'Output files in project root:',
        '- PRODUCT_MANUAL.md',
        '- PRODUCT_MANUAL.context.json',
        '',
        'Manual structure requirements:',
        '1) Product Overview',
        '2) Key Personas and Scenarios',
        '3) Feature/Module Map',
        '4) Business Rules and Constraints',
        '5) Domain Entities and Data Semantics',
        '6) Integration Points and Dependencies',
        '7) Environment/Configuration Notes',
        '8) Requirement-to-Design Guidance',
        '9) Requirement-to-Technical-Solution Guidance',
        '10) Glossary',
        '',
        'Quality requirements:',
        '- Cite concrete code references and config references.',
        '- Avoid assumptions; use evidence from the repository.',
        '- Keep content structured and versioned.',
        '',
        'After finishing generation:',
        '- Run: dsphere manual:upload --job-id <MANUAL_JOB_ID> --manual-file PRODUCT_MANUAL.md --context-file PRODUCT_MANUAL.context.json',
        `- Use MANUAL_JOB_ID=${String(jobId || '').trim() || '-'}.`
    ].join('\n');
};
