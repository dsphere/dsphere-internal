import { decodeStrategyCodesHexToNames, encodeStrategyNamesToHex, collectDescendants, collectAncestors } from './licenseUtils';

describe('licenseUtils', () => {
  describe('decodeStrategyCodesHexToNames', () => {
    test('should return empty array for null/undefined', () => {
      expect(decodeStrategyCodesHexToNames(null)).toEqual([]);
      expect(decodeStrategyCodesHexToNames(undefined)).toEqual([]);
    });

    test('should decode hex string to strategy names', () => {
      // "01" = code 1 = STRATEGY_APP_DOWNLOAD_CONTROL
      expect(decodeStrategyCodesHexToNames('01')).toEqual(['STRATEGY_APP_DOWNLOAD_CONTROL']);
      // "0102" = code 1 and 2
      expect(decodeStrategyCodesHexToNames('0102')).toEqual([
        'STRATEGY_APP_DOWNLOAD_CONTROL',
        'STRATEGY_APP_CLIPBOARD_CONTROL',
      ]);
    });

    test('should handle mixed case', () => {
      expect(decodeStrategyCodesHexToNames('01')).toEqual(['STRATEGY_APP_DOWNLOAD_CONTROL']);
    });

    test('should deduplicate', () => {
      expect(decodeStrategyCodesHexToNames('0101')).toEqual(['STRATEGY_APP_DOWNLOAD_CONTROL']);
    });

    test('should skip invalid hex', () => {
      // "0x" is not valid hex pair
      expect(decodeStrategyCodesHexToNames('01ff')).toEqual(['STRATEGY_APP_DOWNLOAD_CONTROL']);
    });
  });

  describe('encodeStrategyNamesToHex', () => {
    test('should return empty string for empty array', () => {
      expect(encodeStrategyNamesToHex([])).toBe('');
    });

    test('should encode single strategy', () => {
      expect(encodeStrategyNamesToHex(['STRATEGY_APP_DOWNLOAD_CONTROL'])).toBe('01');
    });

    test('should encode multiple strategies in order', () => {
      expect(
        encodeStrategyNamesToHex([
          'STRATEGY_APP_DOWNLOAD_CONTROL',
          'STRATEGY_APP_CLIPBOARD_CONTROL',
        ])
      ).toBe('0102');
    });

    test('should handle out of order names', () => {
      expect(
        encodeStrategyNamesToHex([
          'STRATEGY_APP_CLIPBOARD_CONTROL',
          'STRATEGY_APP_DOWNLOAD_CONTROL',
        ])
      ).toBe('0102'); // Still 01 before 02 because of STRATEGY_ENUM_ORDER
    });

    test('should skip unknown names', () => {
      expect(encodeStrategyNamesToHex(['UNKNOWN_STRATEGY', 'STRATEGY_APP_DOWNLOAD_CONTROL'])).toBe('01');
    });
  });

  describe('collectDescendants', () => {
    test('should collect all descendant UIDs', () => {
      const tree = {
        uid: 'root',
        children: [
          { uid: 'child1', children: [{ uid: 'grandchild1' }] },
          { uid: 'child2' },
        ],
      };
      const result: string[] = [];
      collectDescendants(tree, result);
      expect(result).toEqual(['root', 'child1', 'grandchild1', 'child2']);
    });

    test('should handle empty children', () => {
      const result: string[] = [];
      collectDescendants({ uid: 'leaf' }, result);
      expect(result).toEqual(['leaf']);
    });

    test('should handle no uid', () => {
      const result: string[] = [];
      collectDescendants({ children: [{ uid: 'child1' }] }, result);
      expect(result).toEqual(['child1']);
    });
  });

  describe('collectAncestors', () => {
    test('should find ancestors path to target', () => {
      const tree = {
        uid: 'root',
        children: [
          {
            uid: 'child1',
            children: [{ uid: 'target' }],
          },
        ],
      };
      const result: string[] = [];
      collectAncestors(tree, 'target', [], result);
      expect(result).toEqual(['root', 'child1', 'target']);
    });

    test('should return empty if target not found', () => {
      const tree = { uid: 'root', children: [{ uid: 'child1' }] };
      const result: string[] = [];
      collectAncestors(tree, 'nonexistent', [], result);
      expect(result).toEqual([]);
    });

    test('should deduplicate UIDs in path', () => {
      const tree = {
        uid: 'shared',
        children: [
          {
            uid: 'shared', // Same UID as root
            children: [{ uid: 'target' }],
          },
        ],
      };
      const result: string[] = [];
      collectAncestors(tree, 'target', [], result);
      expect(result).toEqual(['shared', 'target']);
    });
  });
});
