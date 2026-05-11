import { describe, expect, it } from '@jest/globals';
import { maskContactEmail, maskContactPhone, maskPersonName } from '../contactPiiMask';

describe('contactPiiMask', () => {
  it('maskPersonName matches server word-split behavior', () => {
    expect(maskPersonName('kila-janky')).toBe('k*********');
    expect(maskPersonName('Li Wei')).toBe('L* W**');
    expect(maskPersonName('')).toBe('');
  });

  it('maskContactEmail matches server-style local and host masking', () => {
    expect(maskContactEmail('john@example.com')).toBe('j***@e******.com');
    expect(maskContactEmail('')).toBe('');
  });

  it('maskContactPhone matches server slice pattern', () => {
    expect(maskContactPhone('13182321817')).toBe('131******17');
    expect(maskContactPhone('')).toBe('');
  });
});
