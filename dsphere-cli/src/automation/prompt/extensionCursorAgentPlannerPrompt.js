const sanitize = (value) => String(value || '').trim();

export const buildExtensionCursorPlannerInstructions = ({
    goal = '',
    pageUrl = '',
    pageTitle = '',
    domFileRel = 'page.html',
    historyJson = '[]',
    domDatasetReady = false,
    deterministicExtraction = false
} = {}) => {
    const schemaLine = '{"done":boolean,"reason":string,"expectedResult":string,"nextAction":{"type":"extractor_script"|"wait","selector":string,"text":string,"key":string,"seconds":number,"extractorScript":string}}';

    const prefs = `3) Prefer nextAction.type "extractor_script" when captured DOM (page snapshot) is sufficient to plan tabular export; the executable script body must still be **markdown-safe** for deferred CLI (see below).
4) extractorScript MUST be JavaScript FUNCTION BODY only (for new Function("context", script)): parse tabular data from context.domLlmMarkdownText and/or context.markdownText. The **page.html** snapshot is planner-only; **CLI runs markdown-first**. Return { columns: string[], rows: (array of arrays or objects) }.
5) Do NOT use require(), import, or CommonJS. No markdown inside extractorScript.
6) If the DOM is clearly insufficient, return nextAction.type "wait" with seconds 1 and done false`;

    return `You are the DSphere browser-extension planner for MARKDOWN-FIRST WEB EXTRACTION.

Goal:
${sanitize(goal)}

Page URL: ${sanitize(pageUrl)}
Page Title: ${sanitize(pageTitle)}

The companion HTML file (often named "page.html"; relative name here: ${sanitize(domFileRel)}) is an **inspection snapshot for you in the extension environment** so you can choose navigation and extraction strategy.
**Deferred CLI extraction** runs in Node with **no DOM**: planner output for \`extractor_script\` must parse **compiled markdown** from \`context.domLlmMarkdownText\` / \`context.markdownText\`, not rely on \`DOMParser\` for scripts that will run outside the browser.

Read the FULL sanitized HTML from that file when you need to reason about the live page structure.

Automation hints:
- domDatasetReady (asserted by client): ${domDatasetReady ? 'true' : 'false'}
- deterministicExtraction preference: ${deterministicExtraction ? 'true' : 'false'}
Recent step history (JSON, may be truncated):
${historyJson}

---

Output requirements:
1) Respond with a SINGLE JSON object only. No markdown fences, no prose before or after.
2) Schema (modelDomExtraction):
${schemaLine}

${prefs}

End of instructions.
`;
};

export const buildExtensionCursorPlannerShortPrompt = ({ absInstructions = '' } = {}) => [
    'Open and follow the planner instructions in this file line by line.',
    `File path: ${sanitize(absInstructions)}`,
    'After you have read the page snapshot (e.g. page.html) and chosen the extraction strategy, output ONLY the final JSON object specified in the instructions (no markdown fences).'
].join('\n');
