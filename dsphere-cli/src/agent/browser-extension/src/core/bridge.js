export const send = (type, payload) => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, payload }, (response) => {
        const err = chrome.runtime.lastError;
        if (err) { reject(new Error(err.message || 'Runtime error')); return; }
        if (!response?.ok) {
            const error = new Error(response?.error || 'Unknown error');
            error.code = String(response?.code || '').trim() || undefined;
            error.details = response?.details && typeof response.details === 'object' ? response.details : undefined;
            reject(error);
            return;
        }
        resolve(response.data);
    });
});
