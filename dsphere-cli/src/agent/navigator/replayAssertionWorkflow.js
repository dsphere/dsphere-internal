const ASSERTION_LIMIT = 80;
const DB_QUERY_TIMEOUT_DEFAULT_MS = 10000;

const toText = (value, maxLen = 2000) => String(value == null ? '' : value).trim().slice(0, maxLen);

const parseDbCredentialFromRef = (ref) => {
    const key = toText(ref, 200);
    if (!key) return null;
    try {
        const mapRaw = String(process.env.DSPHERE_DB_CREDENTIALS_JSON || '').trim();
        if (mapRaw) {
            const parsedMap = JSON.parse(mapRaw);
            if (parsedMap && typeof parsedMap === 'object' && !Array.isArray(parsedMap)) {
                const candidate = parsedMap[key];
                if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
                    return {
                        username: toText(candidate.username, 120) || undefined,
                        password: toText(candidate.password, 240) || undefined
                    };
                }
            }
        }
    } catch {
        // ignore malformed shared credential map
    }
    try {
        const envKey = `DSPHERE_DB_CREDENTIAL_${key.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_JSON`;
        const credentialRaw = String(process.env[envKey] || '').trim();
        if (!credentialRaw) return null;
        const candidate = JSON.parse(credentialRaw);
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
        return {
            username: toText(candidate.username, 120) || undefined,
            password: toText(candidate.password, 240) || undefined
        };
    } catch {
        return null;
    }
};

const normalizeRule = (raw = {}) => {
    if (!raw || typeof raw !== 'object') return null;
    const id = toText(raw.id, 80);
    const type = toText(raw.type, 40);
    if (!id || !['url', 'title', 'networkFingerprint', 'domText', 'database'].includes(type)) return null;
    const operatorRaw = toText(raw.operator, 20);
    const operator = ['equals', 'includes', 'regex', 'gte'].includes(operatorRaw) ? operatorRaw : undefined;
    let expected;
    if (typeof raw.expected === 'number' && Number.isFinite(raw.expected)) expected = raw.expected;
    else {
        const txt = toText(raw.expected, 500);
        if (txt) expected = txt;
    }
    const timeoutMs = Number.isFinite(Number(raw.timeoutMs))
        ? Math.max(0, Math.min(120000, Math.floor(Number(raw.timeoutMs))))
        : undefined;
    const selector = toText(raw.selector, 240) || undefined;
    const method = toText(raw.method, 12).toUpperCase() || undefined;
    const urlPattern = toText(raw.urlPattern, 240) || undefined;
    const statusClassRaw = toText(raw.statusClass, 10).toLowerCase();
    const statusClass = ['1xx', '2xx', '3xx', '4xx', '5xx'].includes(statusClassRaw) ? statusClassRaw : undefined;
    const minCount = Number.isFinite(Number(raw.minCount))
        ? Math.max(1, Math.min(10, Math.floor(Number(raw.minCount))))
        : undefined;
    const dbTypeRaw = toText(raw.dbType, 20).toLowerCase();
    const dbType = ['mysql', 'postgres', 'mssql', 'sqlite'].includes(dbTypeRaw) ? dbTypeRaw : undefined;
    const databaseLink = toText(raw.databaseLink, 1024) || undefined;
    const dbCredentialRef = toText(raw.dbCredentialRef, 200) || undefined;
    const query = toText(raw.query, 4000) || undefined;
    const resultModeRaw = toText(raw.resultMode, 20);
    const resultMode = ['rowCount', 'scalar', 'exists'].includes(resultModeRaw) ? resultModeRaw : undefined;
    const resultPath = toText(raw.resultPath, 120) || undefined;
    const inlineCredential = raw.dbCredential && typeof raw.dbCredential === 'object' && !Array.isArray(raw.dbCredential)
        ? {
            username: toText(raw.dbCredential.username, 120) || undefined,
            password: toText(raw.dbCredential.password, 240) || undefined
        }
        : undefined;
    const refCredential = dbCredentialRef ? parseDbCredentialFromRef(dbCredentialRef) : undefined;
    const dbCredential = inlineCredential || refCredential || undefined;
    return {
        id,
        type,
        ...(operator ? { operator } : {}),
        ...(expected !== undefined ? { expected } : {}),
        required: raw.required !== false,
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
        ...(selector ? { selector } : {}),
        ...(method ? { method } : {}),
        ...(urlPattern ? { urlPattern } : {}),
        ...(statusClass ? { statusClass } : {}),
        ...(minCount !== undefined ? { minCount } : {}),
        ...(dbType ? { dbType } : {}),
        ...(databaseLink ? { databaseLink } : {}),
        ...(dbCredentialRef ? { dbCredentialRef } : {}),
        ...(query ? { query } : {}),
        ...(resultMode ? { resultMode } : {}),
        ...(resultPath ? { resultPath } : {}),
        ...(dbCredential && (dbCredential.username || dbCredential.password) ? { dbCredential } : {})
    };
};

export const normalizeAssertionBundle = (rawBundle = {}) => {
    if (!rawBundle || typeof rawBundle !== 'object' || Array.isArray(rawBundle)) {
        return { assertionsVersion: 1, assertions: [] };
    }
    const rawAssertions = Array.isArray(rawBundle.assertions) ? rawBundle.assertions : [];
    const assertions = rawAssertions
        .map((raw) => normalizeRule(raw))
        .filter(Boolean)
        .slice(0, ASSERTION_LIMIT);
    return {
        assertionsVersion: 1,
        assertions
    };
};

const evalTextAssertion = ({ operator = 'equals', expected, observed }) => {
    const observedText = String(observed || '');
    if (operator === 'regex') {
        try {
            const re = new RegExp(String(expected || ''));
            return re.test(observedText);
        } catch {
            return false;
        }
    }
    if (operator === 'includes') return observedText.includes(String(expected || ''));
    if (operator === 'gte') {
        const observedNum = Number(observed);
        const expectedNum = Number(expected);
        if (!Number.isFinite(observedNum) || !Number.isFinite(expectedNum)) return false;
        return observedNum >= expectedNum;
    }
    return observedText === String(expected || '');
};

const evaluateNetworkFingerprint = (rule = {}, networkEvents = []) => {
    const expectedMin = Number.isFinite(Number(rule.minCount)) ? Number(rule.minCount) : 1;
    const events = Array.isArray(networkEvents) ? networkEvents : [];
    let count = 0;
    for (const event of events) {
        if (!event || typeof event !== 'object') continue;
        const method = String(event.method || '').toUpperCase();
        const url = String(event.url || '');
        const status = Number(event.status);
        if (rule.method && rule.method !== method) continue;
        if (rule.urlPattern && !url.includes(String(rule.urlPattern))) continue;
        if (rule.statusClass) {
            if (!Number.isFinite(status)) continue;
            const statusClass = `${String(status).slice(0, 1)}xx`;
            if (statusClass !== rule.statusClass) continue;
        }
        count += 1;
    }
    return {
        ok: count >= expectedMin,
        observed: count
    };
};

const withTimeout = async (promise, timeoutMs, timeoutMessage) => {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
    let timer;
    try {
        return await Promise.race([
            promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
            })
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
};

const resolveRuleDbType = (rule = {}, linkUrl) => {
    const explicit = toText(rule.dbType, 20).toLowerCase();
    if (explicit) return explicit;
    const protocol = toText(linkUrl?.protocol, 20).toLowerCase().replace(':', '');
    if (protocol === 'mysql') return 'mysql';
    if (protocol === 'postgres' || protocol === 'postgresql') return 'postgres';
    if (protocol === 'mssql' || protocol === 'sqlserver') return 'mssql';
    if (protocol === 'sqlite') return 'sqlite';
    return '';
};

const resolveDbAuth = (rule = {}, linkUrl) => {
    const credential = rule.dbCredential && typeof rule.dbCredential === 'object' ? rule.dbCredential : {};
    const username = toText(
        credential.username || decodeURIComponent(linkUrl?.username || ''),
        120
    ) || undefined;
    const password = toText(
        credential.password || decodeURIComponent(linkUrl?.password || ''),
        240
    ) || undefined;
    return { username, password };
};

const executeMysqlQuery = async ({ linkUrl, auth, query, timeoutMs }) => {
    const mysql = await import('mysql2/promise');
    const database = toText(linkUrl.pathname || '', 256).replace(/^\//, '');
    const connection = await mysql.createConnection({
        host: linkUrl.hostname || 'localhost',
        port: Number(linkUrl.port || 3306),
        user: auth.username,
        password: auth.password,
        database: database || undefined
    });
    try {
        const [rows] = await withTimeout(
            connection.query({ sql: query, timeout: timeoutMs }),
            timeoutMs,
            'database query timeout'
        );
        if (Array.isArray(rows)) {
            return { rows, rowCount: rows.length };
        }
        return { rows: [], rowCount: Number(rows?.affectedRows || 0) };
    } finally {
        await connection.end().catch(() => {});
    }
};

const executePostgresQuery = async ({ linkUrl, auth, query, timeoutMs }) => {
    const { Client } = await import('pg');
    const client = new Client({
        connectionString: linkUrl.toString(),
        user: auth.username || undefined,
        password: auth.password || undefined
    });
    await client.connect();
    try {
        const result = await withTimeout(
            client.query(query),
            timeoutMs,
            'database query timeout'
        );
        return {
            rows: Array.isArray(result?.rows) ? result.rows : [],
            rowCount: Number(result?.rowCount || 0)
        };
    } finally {
        await client.end().catch(() => {});
    }
};

const executeDatabaseQuery = async ({ rule, timeoutMs }) => {
    const databaseLink = toText(rule.databaseLink, 1024);
    const query = toText(rule.query, 4000);
    if (!databaseLink) throw new Error('databaseLink is required');
    if (!query) throw new Error('query is required');
    let linkUrl;
    try {
        linkUrl = new URL(databaseLink);
    } catch {
        throw new Error('databaseLink must be a valid URL');
    }
    const dbType = resolveRuleDbType(rule, linkUrl);
    if (!dbType) throw new Error('dbType is required');
    if (!['mysql', 'postgres'].includes(dbType)) {
        throw new Error(`unsupported dbType "${dbType}"`);
    }
    const auth = resolveDbAuth(rule, linkUrl);
    if (!auth.username || !auth.password) {
        throw new Error('database credentials are required');
    }
    if (dbType === 'mysql') {
        return executeMysqlQuery({ linkUrl, auth, query, timeoutMs });
    }
    return executePostgresQuery({ linkUrl, auth, query, timeoutMs });
};

const evaluateDatabaseAssertion = async ({
    rule,
    databaseExecutor
}) => {
    const execute = typeof databaseExecutor === 'function'
        ? databaseExecutor
        : ({ rule: executeRule, timeoutMs }) => executeDatabaseQuery({ rule: executeRule, timeoutMs });
    try {
        const timeoutMs = Number.isFinite(Number(rule.timeoutMs))
            ? Math.max(1000, Math.min(120000, Number(rule.timeoutMs)))
            : DB_QUERY_TIMEOUT_DEFAULT_MS;
        const { rows, rowCount } = await execute({ rule, timeoutMs });
        const resultMode = rule.resultMode || 'rowCount';
        let observed;
        let expected = rule.expected;
        let operator = rule.operator || 'equals';
        if (resultMode === 'exists') {
            observed = Number(rowCount > 0 ? 1 : 0);
            if (expected === undefined) expected = 1;
            if (!rule.operator) operator = 'gte';
        } else if (resultMode === 'scalar') {
            const firstRow = Array.isArray(rows) ? rows[0] : null;
            if (firstRow && typeof firstRow === 'object') {
                if (rule.resultPath && Object.prototype.hasOwnProperty.call(firstRow, rule.resultPath)) {
                    observed = firstRow[rule.resultPath];
                } else {
                    const firstKey = Object.keys(firstRow)[0];
                    observed = firstKey ? firstRow[firstKey] : undefined;
                }
            } else observed = undefined;
        } else {
            observed = Number(rowCount || 0);
            if (expected === undefined) expected = 1;
            if (!rule.operator) operator = 'gte';
        }
        const ok = evalTextAssertion({
            operator,
            expected,
            observed
        });
        return {
            ok,
            observed,
            message: ok ? 'Database assertion passed' : 'Database assertion failed'
        };
    } catch (error) {
        return {
            ok: false,
            observed: undefined,
            message: `Database assertion failed: ${String(error?.message || 'unknown error')}`
        };
    }
};

export const evaluateReplayAssertions = async ({
    assertions,
    replayContext,
    page,
    networkEvents,
    databaseExecutor
}) => {
    void page;
    const list = Array.isArray(assertions) ? assertions : [];
    const finalUrl = toText(replayContext?.finalUrl || replayContext?.url || '', 4000);
    const finalTitle = toText(replayContext?.finalTitle || replayContext?.title || '', 1000);
    const finalCompiledMarkdown = toText(replayContext?.finalCompiledMarkdown || replayContext?.compiledMarkdown || '', 200000);
    const rules = [];
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    let requiredFailures = 0;

    for (const raw of list) {
        const rule = normalizeRule(raw);
        if (!rule) continue;
        let status = 'skipped';
        let message = 'unsupported assertion type';
        let observed;

        if (rule.type === 'url') {
            observed = finalUrl;
            const ok = evalTextAssertion({ operator: rule.operator || 'equals', expected: rule.expected, observed });
            status = ok ? 'passed' : 'failed';
            message = ok ? 'URL assertion passed' : 'URL assertion failed';
        } else if (rule.type === 'title') {
            observed = finalTitle;
            const ok = evalTextAssertion({ operator: rule.operator || 'equals', expected: rule.expected, observed });
            status = ok ? 'passed' : 'failed';
            message = ok ? 'Title assertion passed' : 'Title assertion failed';
        } else if (rule.type === 'domText') {
            observed = finalCompiledMarkdown;
            const ok = evalTextAssertion({ operator: rule.operator || 'equals', expected: rule.expected, observed });
            status = ok ? 'passed' : 'failed';
            message = ok ? 'DOM text assertion passed' : 'DOM text assertion failed';
        } else if (rule.type === 'networkFingerprint') {
            const result = evaluateNetworkFingerprint(rule, networkEvents);
            observed = result.observed;
            status = result.ok ? 'passed' : 'failed';
            message = result.ok ? 'Network fingerprint assertion passed' : 'Network fingerprint assertion failed';
        } else if (rule.type === 'database') {
            const result = await evaluateDatabaseAssertion({
                rule,
                databaseExecutor
            });
            observed = result.observed;
            status = result.ok ? 'passed' : 'failed';
            message = result.message;
        }

        if (status === 'passed') passed += 1;
        else if (status === 'failed') {
            failed += 1;
            if (rule.required !== false) requiredFailures += 1;
        } else skipped += 1;

        rules.push({
            id: rule.id,
            status,
            required: rule.required !== false,
            message,
            ...(observed !== undefined ? { observed } : {})
        });
    }

    return {
        total: rules.length,
        passed,
        failed,
        skipped,
        requiredFailures,
        rules
    };
};

export const hasRequiredAssertionFailures = (report) =>
    Number(report?.requiredFailures || 0) > 0;

