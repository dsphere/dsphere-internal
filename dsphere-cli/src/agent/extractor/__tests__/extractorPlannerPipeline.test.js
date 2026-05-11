import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildExploreStructurePrompt,
    validateExploreOutput,
    buildExploreRetryPrompt,
    buildDesignRulesPrompt,
    validateDesignOutput,
    buildDesignRetryPrompt,
    buildWriteScriptPrompt,
    buildDiagnosticReport,
    buildRepairPrompt
} from '../extractorPlannerPrompts.js';
import {
    parseJsonFromPlannerResult,
    runExtractorPlannerPipeline,
    _testInternals
} from '../extractorPlannerPipeline.js';

jest.mock('../extractorPlannerPrompts.js');
jest.mock('../extractorPlannerPipeline.js');

const {
    detectEntitySeparator,
    discoverFieldsFromBlock,
    synthesizeStructureReport,
    synthesizeExtractionPlan,
    generateDeterministicScript,
    wordOverlapScore,
    locationToExtractorCode,
    entitySeparatorToRegex
} = _testInternals;

// ── Prompt builder tests ────────────────────────────────────────────────────

describe('buildExploreStructurePrompt', () => {
    test('includes content type and goal', () => {
        const prompt = buildExploreStructurePrompt({
            contentSample: '## Entity 1\nSome data\n\n## Entity 2\nMore data',
            contentType: 'markdown',
            totalChars: 5000,
            goal: 'extract exhibitor names'
        });
        assert.ok(prompt.includes('markdown'));
        assert.ok(prompt.includes('5000'));
        assert.ok(prompt.includes('extract exhibitor names'));
        assert.ok(prompt.includes('entitySeparator'));
    });

    test('truncates large content samples', () => {
        const bigContent = 'x'.repeat(20000);
        const prompt = buildExploreStructurePrompt({
            contentSample: bigContent,
            contentType: 'text',
            totalChars: 20000,
            goal: 'extract data'
        });
        assert.ok(prompt.length < bigContent.length);
        assert.ok(prompt.includes('truncated'));
    });
});

describe('validateExploreOutput', () => {
    const validOutput = {
        entitySeparator: 'double newline before markdown link',
        estimatedEntityCount: 104,
        fieldsDiscovered: [
            { name: 'Exhibitor Name', location: 'first line', example: 'BRACE GmbH' }
        ],
        contentPattern: 'Each entity starts with [Name](URL)...'
    };

    test('accepts valid output', () => {
        assert.deepStrictEqual(validateExploreOutput(validOutput), { valid: true });
    });

    test('rejects null', () => {
        const r = validateExploreOutput(null);
        assert.equal(r.valid, false);
        assert.equal(r.error, 'not_a_json_object');
    });

    test('rejects missing entitySeparator', () => {
        const r = validateExploreOutput({ ...validOutput, entitySeparator: '' });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('entitySeparator'));
    });

    test('rejects negative estimatedEntityCount', () => {
        const r = validateExploreOutput({ ...validOutput, estimatedEntityCount: -1 });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('estimatedEntityCount'));
    });

    test('rejects empty fieldsDiscovered', () => {
        const r = validateExploreOutput({ ...validOutput, fieldsDiscovered: [] });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('fieldsDiscovered'));
    });

    test('rejects fieldsDiscovered item with no name', () => {
        const r = validateExploreOutput({
            ...validOutput,
            fieldsDiscovered: [{ name: '', location: 'x', example: 'y' }]
        });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('name'));
    });

    test('rejects missing contentPattern', () => {
        const r = validateExploreOutput({ ...validOutput, contentPattern: '' });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('contentPattern'));
    });
});

describe('buildExploreRetryPrompt', () => {
    test('includes error and previous answer', () => {
        const prompt = buildExploreRetryPrompt({
            originalPrompt: 'original prompt text',
            previousAnswer: '{"partial": true}',
            validationError: 'missing_entitySeparator'
        });
        assert.ok(prompt.includes('[RETRY]'));
        assert.ok(prompt.includes('missing_entitySeparator'));
        assert.ok(prompt.includes('partial'));
    });
});

// ── Design rules prompt & validation ────────────────────────────────────────

describe('buildDesignRulesPrompt', () => {
    test('includes structure report and fields', () => {
        const prompt = buildDesignRulesPrompt({
            structureReport: { entitySeparator: 'link blocks', estimatedEntityCount: 50 },
            goal: 'extract names and URLs',
            requiredFields: ['Name', 'URL'],
            contentSample: 'sample text',
            contentType: 'markdown'
        });
        assert.ok(prompt.includes('link blocks'));
        assert.ok(prompt.includes('Name, URL'));
        assert.ok(prompt.includes('splitStrategy'));
    });
});

describe('validateDesignOutput', () => {
    const validOutput = {
        splitStrategy: '/\\n{2,}(?=\\[)/',
        fieldRules: [
            { field: 'Name', rule: 'match first line /^\\[([^\\]]+)\\]/' },
            { field: 'URL', rule: 'extract from markdown link href' }
        ],
        edgeCases: ['some entities lack URL']
    };

    test('accepts valid output', () => {
        assert.deepStrictEqual(validateDesignOutput(validOutput), { valid: true });
    });

    test('rejects missing splitStrategy', () => {
        const r = validateDesignOutput({ ...validOutput, splitStrategy: '' });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('splitStrategy'));
    });

    test('rejects empty fieldRules', () => {
        const r = validateDesignOutput({ ...validOutput, fieldRules: [] });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('fieldRules'));
    });

    test('rejects fieldRule with missing field name', () => {
        const r = validateDesignOutput({
            ...validOutput,
            fieldRules: [{ field: '', rule: 'some rule' }]
        });
        assert.equal(r.valid, false);
        assert.ok(r.error.includes('field'));
    });
});

// ── Write script prompt ─────────────────────────────────────────────────────

describe('buildWriteScriptPrompt', () => {
    test('includes extraction plan and sample blocks', () => {
        const prompt = buildWriteScriptPrompt({
            extractionPlan: {
                splitStrategy: 'split on double newline',
                fieldRules: [{ field: 'Name', rule: 'first line' }]
            },
            sampleBlocks: ['[Entity 1](http://example.com)\nDesc'],
            contentType: 'markdown',
            hasFilePath: true,
            goal: 'extract names',
            requiredFields: ['Name']
        });
        assert.ok(prompt.includes('readFileSync'));
        assert.ok(prompt.includes('Entity block 1'));
        assert.ok(prompt.includes('columns'));
        assert.ok(prompt.includes('Name'));
    });

    test('uses inline text method when no file path', () => {
        const prompt = buildWriteScriptPrompt({
            extractionPlan: { splitStrategy: 'x', fieldRules: [{ field: 'A', rule: 'r' }] },
            sampleBlocks: [],
            contentType: 'text',
            hasFilePath: false,
            goal: 'extract A',
            requiredFields: ['A']
        });
        assert.ok(prompt.includes('context.domLlmMarkdownText'));
        assert.ok(!prompt.includes('readFileSync'));
    });
});

// ── Diagnostic report builder ───────────────────────────────────────────────

describe('buildDiagnosticReport', () => {
    test('reports runtime error', () => {
        const report = buildDiagnosticReport({
            runtimeError: 'ReferenceError: foo is not defined',
            columns: [], rows: [],
            estimatedEntityCount: 100,
            sourceText: 'some text'
        });
        assert.equal(report.runtimeError, 'ReferenceError: foo is not defined');
        assert.equal(report.rowCount, 0);
        assert.equal(report.expectedCount, 100);
    });

    test('calculates empty cell density', () => {
        const report = buildDiagnosticReport({
            columns: ['Name', 'URL'],
            rows: [
                ['Alice', 'http://a.com'],
                ['Bob', ''],
                ['', ''],
                ['', ''],
                ['Dave', 'http://d.com']
            ],
            estimatedEntityCount: 5,
            sourceText: 'Alice\nhttp://a.com\nBob\nDave\nhttp://d.com'
        });
        assert.equal(report.rowCount, 5);
        assert.equal(report.coverageRatio, 1);
        assert.ok(report.emptyCellDensity.Name >= 0.3, `Name density=${report.emptyCellDensity.Name}`);
        assert.ok(report.emptyCellDensity.URL >= 0.3, `URL density=${report.emptyCellDensity.URL}`);
    });

    test('detects spot check failures', () => {
        const report = buildDiagnosticReport({
            columns: ['Name'],
            rows: [['FABRICATED_VALUE']],
            estimatedEntityCount: 1,
            sourceText: 'This source does not contain that name'
        });
        assert.ok(report.spotCheckIssues.length > 0);
        assert.equal(report.spotCheckIssues[0].reason, 'value_not_found_in_source');
    });

    test('handles empty rows gracefully', () => {
        const report = buildDiagnosticReport({
            columns: [],
            rows: [],
            estimatedEntityCount: 0,
            sourceText: ''
        });
        assert.equal(report.rowCount, 0);
        assert.equal(report.coverageRatio, null);
        assert.deepStrictEqual(report.spotCheckIssues, []);
    });
});

// ── Repair prompt ───────────────────────────────────────────────────────────

describe('buildRepairPrompt', () => {
    test('includes problem descriptions', () => {
        const prompt = buildRepairPrompt({
            currentScript: 'const rows = []; return { columns: [], rows };',
            diagnosticReport: {
                runtimeError: '',
                rowCount: 0,
                expectedCount: 100,
                emptyCellDensity: {},
                spotCheckIssues: [],
                sampleRows: []
            },
            extractionPlan: { splitStrategy: 'x', fieldRules: [] },
            contentType: 'markdown',
            hasFilePath: true,
            sampleBlocks: ['sample block'],
            iteration: 2
        });
        assert.ok(prompt.includes('ZERO ROWS'));
        assert.ok(prompt.includes('repair iteration 2'));
        assert.ok(prompt.includes('sample block'));
    });

    test('reports high empty cell density and low row count', () => {
        const prompt = buildRepairPrompt({
            currentScript: 'return { columns: ["A"], rows: [["x"]] };',
            diagnosticReport: {
                runtimeError: '',
                rowCount: 20,
                expectedCount: 100,
                emptyCellDensity: { 'Email': 0.8 },
                spotCheckIssues: [],
                sampleRows: []
            },
            extractionPlan: {},
            sampleBlocks: [],
            iteration: 1
        });
        assert.ok(prompt.includes('Email'), 'should mention the empty field');
        assert.ok(prompt.includes('80%'), 'should show density percentage');
        assert.ok(prompt.includes('LOW ROW COUNT'), 'should flag low row count (20 vs 100)');
    });
});

// ── JSON parser for planner results ─────────────────────────────────────────

describe('parseJsonFromPlannerResult', () => {
    test('parses raw JSON answer', () => {
        const result = parseJsonFromPlannerResult({
            answer: '{"entitySeparator":"newline","estimatedEntityCount":10}'
        });
        assert.equal(result.ok, true);
        assert.equal(result.value.estimatedEntityCount, 10);
    });

    test('extracts JSON from code fence', () => {
        const result = parseJsonFromPlannerResult({
            answer: 'Here is the result:\n```json\n{"splitStrategy":"regex","fieldRules":[{"field":"A","rule":"r"}]}\n```'
        });
        assert.equal(result.ok, true);
        assert.equal(result.value.splitStrategy, 'regex');
    });

    test('extracts JSON from prose with embedded braces', () => {
        const result = parseJsonFromPlannerResult({
            answer: 'I analyzed the content. {"entitySeparator":"links","estimatedEntityCount":50,"fieldsDiscovered":[{"name":"Name","location":"first"}],"contentPattern":"repeats"}'
        });
        assert.equal(result.ok, true);
        assert.equal(result.value.estimatedEntityCount, 50);
    });

    test('returns error for empty answer', () => {
        const result = parseJsonFromPlannerResult({ answer: '' });
        assert.equal(result.ok, false);
        assert.equal(result.error, 'planner_answer_empty');
    });

    test('returns error for non-JSON answer', () => {
        const result = parseJsonFromPlannerResult({ answer: 'This is just prose with no JSON.' });
        assert.equal(result.ok, false);
        assert.equal(result.error, 'could_not_parse_json');
    });

    test('rejects arrays at top level', () => {
        const result = parseJsonFromPlannerResult({ answer: '[1, 2, 3]' });
        assert.equal(result.ok, false);
    });
});

// ── Generic structure detection ─────────────────────────────────────────────

describe('detectEntitySeparator', () => {
    test('prefers markdown link blocks over paragraphs for multi-line entity content', () => {
        const text = [
            '[Company A](http://a.com)',
            'Description A paragraph one',
            'Category: Food',
            'Website: http://a.com',
            '',
            '[Company B](http://b.com)',
            'Description B paragraph one',
            'Category: Tech',
            'Website: http://b.com',
            '',
            '[Company C](http://c.com)',
            'Description C paragraph one',
            'Category: Bio',
            'Website: http://c.com'
        ].join('\n');
        const result = detectEntitySeparator(text, text.length);
        assert.ok(result.entitySeparator.includes('markdown link'), `got: ${result.entitySeparator}`);
        assert.equal(result.blocks.length, 3);
    });

    test('detects ## headings when they are diverse top-level entities', () => {
        const text = [
            '## Alice Smith',
            'Role: Engineer',
            'Email: alice@co.com',
            '',
            '## Bob Jones',
            'Role: Designer',
            'Email: bob@co.com',
            '',
            '## Carol White',
            'Role: Manager',
            'Email: carol@co.com'
        ].join('\n');
        const result = detectEntitySeparator(text, text.length);
        assert.ok(result.entitySeparator.includes('heading'), `got: ${result.entitySeparator}`);
        assert.equal(result.blocks.length, 3);
    });

    test('detects horizontal rule separator', () => {
        const text = [
            'Name: Widget A',
            'Price: $10',
            'Color: Red',
            '---',
            'Name: Widget B',
            'Price: $20',
            'Color: Blue',
            '---',
            'Name: Widget C',
            'Price: $15',
            'Color: Green'
        ].join('\n');
        const result = detectEntitySeparator(text, text.length);
        assert.ok(result.entitySeparator.includes('---'), `got: ${result.entitySeparator}`);
    });
});

describe('discoverFieldsFromBlock', () => {
    test('discovers markdown links', () => {
        const block = '[Acme Inc](https://acme.com/page)\nSome text';
        const fields = discoverFieldsFromBlock(block);
        assert.ok(fields.some((f) => f.location.includes('markdown link text #1')));
        assert.ok(fields.some((f) => f.location.includes('markdown link href #1')));
    });

    test('discovers key-value lines', () => {
        const block = 'Name: John Doe\nEmail: john@example.com\nPhone: +1-555-1234';
        const fields = discoverFieldsFromBlock(block);
        assert.ok(fields.some((f) => f.name === 'Name'), 'should find Name');
        assert.ok(fields.some((f) => f.name === 'Email'), 'should find Email');
        assert.ok(fields.some((f) => f.name === 'Phone'), 'should find Phone');
        for (const f of fields) {
            assert.ok(f.location.includes('key-value line'), `field ${f.name} location: ${f.location}`);
        }
    });

    test('discovers heading-then-value lines', () => {
        const block = 'Stand\n2R11\nHall\nWest Wing';
        const fields = discoverFieldsFromBlock(block);
        assert.ok(fields.some((f) => f.name === 'Stand' && f.example === '2R11'), 'should find Stand');
        assert.ok(fields.some((f) => f.name === 'Hall' && f.example === 'West Wing'), 'should find Hall');
    });

    test('handles a mixed block like a real exhibitor entry', () => {
        const block = [
            '[BRACE GmbH](https://example.com/brace)',
            '[Our patented drip-casting processes are highly suitable for forming spherical microgranules.](https://example.com/brace-desc)',
            'Stand',
            '2R11',
            'Website URL: https://brace.de',
            'Email Address: info@brace.de',
            'Phone Number: +49 123 456'
        ].join('\n');
        const fields = discoverFieldsFromBlock(block);
        const names = fields.map((f) => f.name);
        assert.ok(names.includes('Link Text 1'), 'should discover link text');
        assert.ok(names.includes('Link URL 1'), 'should discover link url');
        assert.ok(names.includes('Website URL'), 'should discover Website URL key-value');
        assert.ok(names.includes('Email Address'), 'should discover Email Address key-value');
        assert.ok(names.includes('Phone Number'), 'should discover Phone Number key-value');
        assert.ok(names.includes('Stand'), 'should discover Stand heading');
    });
});

describe('wordOverlapScore', () => {
    test('exact match returns 1', () => {
        assert.equal(wordOverlapScore('Email Address', 'Email Address'), 1);
    });

    test('typo still scores high', () => {
        const score = wordOverlapScore('exhibotor name', 'Exhibitor Name');
        assert.ok(score >= 0.5, `score=${score} should be >=0.5`);
    });

    test('unrelated returns 0', () => {
        assert.equal(wordOverlapScore('phone number', 'stand hall'), 0);
    });
});

describe('locationToExtractorCode', () => {
    test('generates code for markdown link text #1', () => {
        const code = locationToExtractorCode('markdown link text #1', 'Name', 'f_name');
        assert.ok(code.includes('match'), 'should generate a regex match');
        assert.ok(code.includes('[^\\]]+'), 'should match link text pattern');
    });

    test('generates code for markdown link href #1', () => {
        const code = locationToExtractorCode('markdown link href #1', 'URL', 'f_url');
        assert.ok(code.includes('https?'), 'should match URL pattern');
    });

    test('generates code for key-value line', () => {
        const code = locationToExtractorCode('key-value line "Email Address: ..."', 'Email', 'f_email');
        assert.ok(code.includes('Email Address'), 'should use the original key');
        assert.ok(code.includes('(.+)'), 'should capture the value');
    });

    test('generates code for heading-then-value', () => {
        const code = locationToExtractorCode('line after heading "Stand"', 'Stand', 'f_stand');
        assert.ok(code.includes('Stand'), 'should use the heading name');
        assert.ok(code.includes('\\n(.+)'), 'should match the next line');
    });

    test('falls back to column-name regex for unknown location', () => {
        const code = locationToExtractorCode('', 'Custom Field', 'f_custom_field');
        assert.ok(code.includes('Custom Field'), 'should use column name');
    });
});

describe('entitySeparatorToRegex', () => {
    test('maps markdown link separator', () => {
        assert.ok(entitySeparatorToRegex('double newline before markdown link [Name](URL)').includes('\\['));
    });
    test('maps ## heading separator', () => {
        assert.ok(entitySeparatorToRegex('## headings').includes('## '));
    });
    test('maps --- separator', () => {
        assert.ok(entitySeparatorToRegex('horizontal rule ---').includes('---'));
    });
    test('defaults to double newline', () => {
        assert.ok(entitySeparatorToRegex('unknown thing').includes('\\n{2,}'));
    });
});

describe('generateDeterministicScript', () => {
    test('produces runnable script from discovered fields', () => {
        const structureReport = {
            entitySeparator: 'double newline before markdown link [Name](URL)',
            estimatedEntityCount: 2,
            fieldsDiscovered: [
                { name: 'Link Text 1', location: 'markdown link text #1', example: 'Acme' },
                { name: 'Link URL 1', location: 'markdown link href #1', example: 'https://acme.com' },
                { name: 'Category', location: 'key-value line "Category: ..."', example: 'Tech' }
            ]
        };
        const extractionPlan = {
            splitStrategy: 'markdown link',
            fieldRules: structureReport.fieldsDiscovered.map((f) => ({ field: f.name, rule: f.location }))
        };
        const script = generateDeterministicScript({
            structureReport, extractionPlan, hasFilePath: false, requiredFields: ['Link Text 1', 'Category']
        });
        assert.ok(script.includes('columns'), 'should declare columns');
        assert.ok(script.includes('rows'), 'should declare rows');
        assert.ok(script.includes('return { columns, rows }'), 'should return result');
        assert.ok(!script.includes('readFileSync'), 'should not use file path');
    });

    test('deduplicates fuzzy-matching required fields', () => {
        const structureReport = {
            entitySeparator: '## headings',
            fieldsDiscovered: [
                { name: 'Exhibitor Name', location: 'markdown link text #1', example: 'X' }
            ]
        };
        const extractionPlan = {
            splitStrategy: '## headings',
            fieldRules: [{ field: 'Exhibitor Name', rule: 'markdown link text #1' }]
        };
        const script = generateDeterministicScript({
            structureReport, extractionPlan, hasFilePath: false,
            requiredFields: ['exhibotor name']
        });
        const colMatch = script.match(/const columns = (\[.*?\])/);
        assert.ok(colMatch, 'should have columns');
        const cols = JSON.parse(colMatch[1]);
        assert.equal(cols.length, 1, `should have 1 column (deduped), got: ${JSON.stringify(cols)}`);
    });

    test('script is syntactically valid', () => {
        const structureReport = {
            entitySeparator: 'horizontal rule ---',
            fieldsDiscovered: [
                { name: 'Name', location: 'key-value line "Name: ..."', example: 'Alice' },
                { name: 'Role', location: 'key-value line "Role: ..."', example: 'Dev' },
                { name: 'Dept', location: 'line after heading "Dept"', example: 'Eng' }
            ]
        };
        const extractionPlan = {
            splitStrategy: '---',
            fieldRules: structureReport.fieldsDiscovered.map((f) => ({ field: f.name, rule: f.location }))
        };
        const script = generateDeterministicScript({
            structureReport, extractionPlan, hasFilePath: false, requiredFields: []
        });
        assert.doesNotThrow(() => new Function('context', script), 'script should be valid JS');
    });
});

describe('synthesizeStructureReport', () => {
    test('discovers entity separator and fields from generic content', () => {
        const content = [
            '[Alice Corp](http://alice.com)',
            'Sector: Biotech',
            'Location: Berlin',
            '',
            '[Bob LLC](http://bob.com)',
            'Sector: Fintech',
            'Location: London',
            '',
            '[Carol Inc](http://carol.com)',
            'Sector: AI',
            'Location: NYC'
        ].join('\n');
        const report = synthesizeStructureReport({
            analysis: { combined: 'some analysis' },
            contentSample: content,
            contentType: 'markdown',
            totalChars: content.length,
            goal: 'extract company name, sector, location'
        });
        assert.ok(report.entitySeparator.includes('markdown link'), `sep: ${report.entitySeparator}`);
        assert.equal(report.estimatedEntityCount, 3);
        const names = report.fieldsDiscovered.map((f) => f.name);
        assert.ok(names.some((n) => n.includes('Link')), 'should find link fields');
        assert.ok(names.includes('Sector'), 'should find Sector');
        assert.ok(names.includes('Location'), 'should find Location');
    });
});

// ── Full pipeline with mocked WS ───────────────────────────────────────────

describe('runExtractorPlannerPipeline (mocked)', () => {
    const sampleMarkdown = [
        '[BRACE GmbH](https://example.com/brace)',
        '[Description](https://example.com/brace-desc)',
        '',
        '## Products',
        '- **Website URL:** https://brace.de',
        '- **Email Address:** info@brace.de',
        '- **Stand:** Hall 1, Stand A1',
        '',
        '[Alpha Corp](https://example.com/alpha)',
        '[Description](https://example.com/alpha-desc)',
        '',
        '## Products',
        '- **Website URL:** https://alpha.com',
        '- **Email Address:** hello@alpha.com',
        '- **Stand:** Hall 2, Stand B3'
    ].join('\n');

    const step1Response = JSON.stringify({
        entitySeparator: 'double newline before markdown link',
        estimatedEntityCount: 2,
        fieldsDiscovered: [
            { name: 'Exhibitor Name', location: 'first line link text', example: 'BRACE GmbH' },
            { name: 'Website URL', location: 'line starting with Website URL:', example: 'https://brace.de' },
            { name: 'Email Address', location: 'line starting with Email Address:', example: 'info@brace.de' },
            { name: 'Stand', location: 'line starting with Stand:', example: 'Hall 1, Stand A1' }
        ],
        contentPattern: 'Each entity starts with [Name](URL) followed by subsections with bullet fields.'
    });

    const step2Response = JSON.stringify({
        splitStrategy: 'Split on double-newline followed by markdown link: /\\n{2,}(?=\\[)/m',
        fieldRules: [
            { field: 'Exhibitor Name', rule: 'First line: match /^\\[([^\\]]+)\\]/ capture group 1' },
            { field: 'Website URL', rule: 'Line matching /Website URL:\\s*(.+)/ capture group 1' },
            { field: 'Email Address', rule: 'Line matching /Email Address:\\s*(.+)/ capture group 1' },
            { field: 'Stand', rule: 'Line matching /Stand:\\s*(.+)/ capture group 1' }
        ],
        edgeCases: ['Some entities may lack certain fields']
    });

    const step3Script = [
        'const text = context.domLlmMarkdownText;',
        'const blocks = text.split(/\\n{2,}(?=\\[)/);',
        'const columns = ["Exhibitor Name", "Website URL", "Email Address", "Stand"];',
        'const rows = [];',
        'for (const block of blocks) {',
        '  const nameMatch = block.match(/^\\[([^\\]]+)\\]/);',
        '  if (!nameMatch) continue;',
        '  const name = nameMatch[1];',
        '  const website = (block.match(/Website URL:\\s*(.+)/i) || [])[1] || "";',
        '  const email = (block.match(/Email Address:\\s*(.+)/i) || [])[1] || "";',
        '  const stand = (block.match(/Stand:\\s*(.+)/i) || [])[1] || "";',
        '  rows.push([name.trim(), website.trim(), email.trim(), stand.trim()]);',
        '}',
        'return { columns, rows };'
    ].join('\n');

    const createMockWsRequest = (responses) => {
        let callIndex = 0;
        return async () => {
            const idx = callIndex++;
            if (idx < responses.length) {
                return responses[idx];
            }
            return { answer: '' };
        };
    };

    test('completes full pipeline successfully with mocked responses', async () => {
        const wsRequest = createMockWsRequest([
            { answer: step1Response },
            { answer: step2Response },
            { answer: step3Script }
        ]);
        const logs = [];

        const result = await runExtractorPlannerPipeline({
            wsRequest,
            userId: 1,
            goal: 'extract exhibitor name, website URL, email address, stand',
            markdownText: sampleMarkdown,
            markdownFilePath: '',
            contentType: 'markdown',
            sampleBlocks: [sampleMarkdown.split('\n\n')[0]],
            timeoutMs: 5000,
            workspaceDir: '',
            taskSessionId: 'test-session',
            maxRetries: 1,
            onLog: (msg) => logs.push(msg)
        });

        assert.equal(result.ok, true, `Expected ok=true, got error: ${result.error}`);
        assert.equal(result.strategy, 'planner_pipeline');
        assert.ok(Array.isArray(result.columns));
        assert.ok(result.columns.length > 0);
        assert.ok(Array.isArray(result.rows));
        assert.ok(result.rows.length >= 1);
        assert.equal(typeof result.lastExecutionLog, 'object');
        assert.ok(Number(result.lastExecutionLog?.iteration) >= 1);
        assert.ok(logs.some((l) => l.includes('step1')));
        assert.ok(logs.some((l) => l.includes('step2')));
        assert.ok(logs.some((l) => l.includes('step3')));
        assert.ok(logs.some((l) => l.includes('step4')));
        assert.ok(logs.some((l) => l.includes('execution iteration=')));
        assert.ok(logs.some((l) => l.includes('step5')));
    });

    test('step 1 synthesizes structure from local heuristics when AI returns prose', async () => {
        const wsRequest = createMockWsRequest([
            { answer: 'This is just prose, no JSON at all.', reasoning: 'some analysis' },
            { answer: 'Design step response' },
            { answer: 'return { columns: ["A"], rows: [["x"]] };' }
        ]);

        const result = await runExtractorPlannerPipeline({
            wsRequest,
            userId: 1,
            goal: 'extract data',
            markdownText: '[Entity1](http://example.com)\nSome text\n\n[Entity2](http://example.com)\nMore text',
            contentType: 'markdown',
            timeoutMs: 5000,
            workspaceDir: '',
            taskSessionId: 'test-synthesis',
            maxRetries: 0,
            onLog: () => {}
        });

        // Pipeline should proceed despite non-JSON AI responses thanks to local synthesis
        assert.equal(result.strategy, 'planner_pipeline');
    });
});
