import { safeDecodeIdentityHeader } from '../utils/safeDecodeIdentityHeader.js';

/**
 * Runs **after** `attachAuthHeadersFromSessionCookie`.
 *
 * Session injection sets `encodeURIComponent` on `x-user-name`, `x-user-role`, and `x-user-roles`
 * (`sessionAuth.js`). The early decode middleware in `index.js` runs **before** session attach,
 * so those values stay percent-encoded until here.
 *
 * Safe-decode once so all routes see UTF-8 plain text. Uses the same helper as controllers
 * (`safeDecodeIdentityHeader`) so behavior matches when tests call handlers without this middleware.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
export const decodeIdentityHeadersAfterSession = (req, _res, next) => {
    const applyKey = (key) => {
        const v = req.headers[key];
        if (v == null || v === '') return;
        req.headers[key] = safeDecodeIdentityHeader(v);
    };

    applyKey('x-user-name');
    applyKey('x-user-role');
    applyKey('x-user-roles');

    next();
};
