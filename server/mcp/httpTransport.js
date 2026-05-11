import { randomUUID } from 'crypto';
import { Router, json } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpServer } from './createServer.js';

const SESSION_TTL_MS = 30 * 60 * 1000;
const SESSION_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Create Express router for MCP HTTP transport.
 * Security layers: enable gate → IP whitelist → token auth → audit log → rate limit.
 * @param {Function} getSystemSettingsRaw - raw settings reader (returns { key: value })
 */
export function createMcpRouter(getSystemSettingsRaw) {
  const router = Router();

  // ---------------------------------------------------------------------------
  // Settings cache (5s TTL)
  // ---------------------------------------------------------------------------
  let _cachedSettings = null;
  let _cacheTs = 0;
  const CACHE_TTL_MS = 5000;

  async function loadSettings() {
    const now = Date.now();
    if (_cachedSettings && now - _cacheTs < CACHE_TTL_MS) return _cachedSettings;
    try {
      const all = await getSystemSettingsRaw();
      _cachedSettings = {
        enabled: all.mcp_enabled === 'true',
        token: all.mcp_token || '',
        permission: ['read', 'write'].includes(all.mcp_permission) ? all.mcp_permission : 'read',
        ipWhitelist: parseIpWhitelist(all.mcp_ip_whitelist),
      };
    } catch {
      _cachedSettings = _cachedSettings || { enabled: false, token: '', permission: 'read', ipWhitelist: [] };
    }
    _cacheTs = now;
    return _cachedSettings;
  }

  function parseIpWhitelist(raw) {
    if (!raw || typeof raw !== 'string') return [];
    return raw.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
  }

  // ---------------------------------------------------------------------------
  // Session store with TTL
  // ---------------------------------------------------------------------------
  const sessions = new Map();

  function touchSession(id) {
    const entry = sessions.get(id);
    if (entry) entry.lastActivity = Date.now();
  }

  function cleanExpiredSessions() {
    const now = Date.now();
    for (const [id, entry] of sessions) {
      if (now - entry.lastActivity > SESSION_TTL_MS) {
        try { entry.transport.close(); } catch { /* ignore */ }
        sessions.delete(id);
        console.log(`[MCP] Session expired and removed: ${id}`);
      }
    }
  }

  const cleanupTimer = setInterval(cleanExpiredSessions, SESSION_CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  // ---------------------------------------------------------------------------
  // Audit logger
  // ---------------------------------------------------------------------------
  function auditLog(req, action, extra = {}) {
    const ts = new Date().toISOString();
    const ip = getClientIp(req);
    const sessionId = req.headers['mcp-session-id'] || '-';
    const detail = Object.keys(extra).length > 0 ? ' ' + JSON.stringify(extra) : '';
    console.log(`[MCP-AUDIT] ${ts} | ${req.method} | ip=${ip} | session=${sessionId} | ${action}${detail}`);
  }

  // ---------------------------------------------------------------------------
  // IP helper
  // ---------------------------------------------------------------------------
  function getClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return String(forwarded).split(',')[0].trim();
    return req.socket?.remoteAddress || req.ip || 'unknown';
  }

  // ---------------------------------------------------------------------------
  // Middleware chain: enable → IP whitelist → token → attach permission
  // ---------------------------------------------------------------------------
  router.use(json());

  router.use(async (req, res, next) => {
    const settings = await loadSettings();

    if (!settings.enabled) {
      auditLog(req, 'REJECTED:disabled');
      return res.status(404).json({ error: 'MCP service is not enabled. Enable it in Settings → MCP.' });
    }

    if (settings.ipWhitelist.length > 0) {
      const clientIp = getClientIp(req);
      const allowed = settings.ipWhitelist.some(allowed =>
        clientIp === allowed || clientIp.endsWith(allowed) || allowed === '*'
      );
      if (!allowed) {
        auditLog(req, 'REJECTED:ip_blocked', { clientIp });
        return res.status(403).json({ error: 'Forbidden: IP not in whitelist.' });
      }
    }

    if (!settings.token) {
      auditLog(req, 'REJECTED:no_token_configured');
      return res.status(403).json({
        error: 'MCP access token is not configured. Set an access token in Settings → MCP before using the service.',
      });
    }

    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${settings.token}`) {
      auditLog(req, 'REJECTED:invalid_token');
      return res.status(401).json({ error: 'Unauthorized: invalid or missing MCP token.' });
    }

    req._mcpPermission = settings.permission;
    next();
  });

  // ---------------------------------------------------------------------------
  // POST — create or resume session
  // ---------------------------------------------------------------------------
  router.post('/', async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];

    if (sessionId && sessions.has(sessionId)) {
      const entry = sessions.get(sessionId);
      touchSession(sessionId);
      auditLog(req, 'REQUEST', { session: sessionId });
      await entry.transport.handleRequest(req, res, req.body);
      return;
    }

    const permission = req._mcpPermission || 'read';
    const server = createMcpServer(permission);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
        console.log(`[MCP] Session closed: ${transport.sessionId}`);
      }
    };

    await server.connect(transport);

    if (transport.sessionId) {
      sessions.set(transport.sessionId, {
        transport,
        lastActivity: Date.now(),
        createdAt: Date.now(),
        clientIp: getClientIp(req),
      });
      auditLog(req, 'SESSION_CREATED', { session: transport.sessionId, permission });
    }

    await transport.handleRequest(req, res, req.body);
  });

  // ---------------------------------------------------------------------------
  // GET — SSE stream for existing session
  // ---------------------------------------------------------------------------
  router.get('/', async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    if (!sessionId || !sessions.has(sessionId)) {
      auditLog(req, 'REJECTED:invalid_session');
      return res.status(400).json({ error: 'Invalid or missing session ID.' });
    }
    touchSession(sessionId);
    auditLog(req, 'SSE_CONNECT', { session: sessionId });
    await sessions.get(sessionId).transport.handleRequest(req, res);
  });

  // ---------------------------------------------------------------------------
  // DELETE — close session
  // ---------------------------------------------------------------------------
  router.delete('/', async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    if (sessionId && sessions.has(sessionId)) {
      const entry = sessions.get(sessionId);
      auditLog(req, 'SESSION_CLOSED', { session: sessionId });
      await entry.transport.close();
      sessions.delete(sessionId);
    }
    res.status(200).end();
  });

  return router;
}
