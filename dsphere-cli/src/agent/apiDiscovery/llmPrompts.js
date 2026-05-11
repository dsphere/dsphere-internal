/**
 * Prompt templates for API classification / normalization / pagination / schema (plan §12).
 * Wire `discoverApi({ llm })` to your runner; these return the user message body.
 */

export const buildApiClassificationPrompt = (intent, candidates) => {
    const lines = (candidates || []).slice(0, 40).map((c, i) => {
        const sample = c.parsedJson != null ? JSON.stringify(c.parsedJson).slice(0, 1200) : (c.bodyText || '').slice(0, 800);
        return `${i + 1}. ${c.method} ${c.url}\n   sample: ${sample}${sample.length >= 1200 ? '…' : ''}`;
    });
    return [
        'You are an API classifier.',
        '',
        'User intent:',
        String(intent || '(none)'),
        '',
        'Candidate endpoints (with sample responses):',
        lines.join('\n\n'),
        '',
        'Rules:',
        '- Prefer endpoints that return arrays of objects',
        '- Prefer endpoints with fields matching the intent',
        '- Ignore analytics/metrics endpoints',
        '- Prefer stable endpoints (not containing timestamps or tracking ids)',
        '',
        'Return JSON only:',
        '{',
        '  "target_endpoint": "full URL string from list or empty",',
        '  "confidence": 0-1,',
        '  "reason": "short explanation"',
        '}'
    ].join('\n');
};

export const buildNormalizationPrompt = (requestDump) => [
    'Given this HTTP request:',
    String(requestDump || ''),
    '',
    'Return a normalized API definition.',
    '',
    'Return JSON:',
    '{',
    '  "url": "...",',
    '  "method": "GET|POST",',
    '  "params": { "param": "type" },',
    '  "headers": { "key": "value or optional" }',
    '}'
].join('\n');

export const buildPaginationPrompt = (requestsDump, responsesDump) => [
    'Analyze this API response and request pattern.',
    '',
    'Request history:',
    String(requestsDump || ''),
    '',
    'Responses:',
    String(responsesDump || ''),
    '',
    'Return JSON:',
    '{',
    '  "type": "page|offset|cursor|none",',
    '  "param": "page or offset",',
    '  "start": 0,',
    '  "step": 1,',
    '  "has_more_field": "optional"',
    '}'
].join('\n');

export const buildSchemaExtractionPrompt = (fields, jsonSample) => [
    'You are a data mapper.',
    '',
    'User requested fields:',
    String(fields || ''),
    '',
    'API response sample:',
    String(jsonSample || ''),
    '',
    'Return JSON: { "field_name": "json.path" }'
].join('\n');
