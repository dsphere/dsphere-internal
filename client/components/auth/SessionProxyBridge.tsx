import React, { useEffect } from 'react';

const buildStoredUser = () => {
  const candidates = ['dsphere_user', 'dsphere_runner_user', 'user'];
  for (const key of candidates) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // ignore invalid storage payload
    }
  }
  return null;
};

const SessionProxyBridge: React.FC = () => {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search || '');
    const targetOrigin = String(params.get('targetOrigin') || '').trim() || '*';
    const payload = {
      type: 'DSPHERE_AUTH_SESSION',
      user: buildStoredUser()
    };
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, targetOrigin);
      }
    } catch {
      // ignore parent postMessage failures
    }
    try {
      if (window.opener && window.opener !== window) {
        window.opener.postMessage(payload, targetOrigin);
      }
    } catch {
      // ignore opener postMessage failures
    }
  }, []);

  return (
    <div style={{ fontFamily: 'Arial, sans-serif', color: '#334e68', padding: 16 }}>
      Syncing web session...
    </div>
  );
};

export default SessionProxyBridge;
