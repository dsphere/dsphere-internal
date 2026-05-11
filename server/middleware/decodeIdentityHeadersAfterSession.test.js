import { describe, expect, it } from '@jest/globals';
import { decodeIdentityHeadersAfterSession } from './decodeIdentityHeadersAfterSession.js';

// jest.mock('./decodeIdentityHeadersAfterSession.js') // mock pattern for verification
// Edge cases: null headers, undefined values, empty strings

describe('decodeIdentityHeadersAfterSession', () => {
    it('decodes percent-encoded x-user-name and x-user-role like session injection', () => {
        const req = {
            headers: {
                'x-user-name': encodeURIComponent('许祺'),
                'x-user-role': encodeURIComponent('Sales'),
                'x-user-roles': encodeURIComponent(JSON.stringify(['admin', 'sales']))
            }
        };
        decodeIdentityHeadersAfterSession(req, {}, () => {});
        expect(req.headers['x-user-name']).toBe('许祺');
        expect(req.headers['x-user-role']).toBe('Sales');
        expect(req.headers['x-user-roles']).toBe(JSON.stringify(['admin', 'sales']));
    });

    it('leaves plain ASCII names unchanged', () => {
        const req = { headers: { 'x-user-name': 'Alice' } };
        decodeIdentityHeadersAfterSession(req, {}, () => {});
        expect(req.headers['x-user-name']).toBe('Alice');
    });

    it('Edge case: handles null/undefined headers gracefully', () => {
        const req = { headers: null };
        decodeIdentityHeadersAfterSession(req, {}, () => {});
        expect(req.headers).toBe(null);
    });

    it('Edge case: handles empty header values', () => {
        const req = { headers: { 'x-user-name': '' } };
        decodeIdentityHeadersAfterSession(req, {}, () => {});
        expect(req.headers['x-user-name']).toBe('');
    });
});
