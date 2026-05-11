import { jest } from '@jest/globals';

const mockFindMany = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    industries: {
      findMany: mockFindMany
    },
    communication_channels: {
      findMany: mockFindMany
    }
  }
}));

const { getIndustries, getCommunicationChannels } = await import('./metadata.service.js');

describe('Metadata Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('service', () => {
    test('getIndustries should return list of industry names', async () => {
      mockFindMany.mockResolvedValue([{ name: 'IT' }, { name: 'Finance' }]);

      const result = await getIndustries();

      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        orderBy: { name: 'asc' },
        select: { name: true }
      }));
      expect(result).toEqual(['IT', 'Finance']);
    });

    test('getCommunicationChannels should return list of channel names', async () => {
      mockFindMany.mockResolvedValue([{ name: 'Email' }, { name: 'Phone' }]);

      const result = await getCommunicationChannels();

      expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
        orderBy: { name: 'asc' },
        select: { name: true }
      }));
      expect(result).toEqual(['Email', 'Phone']);
    });
  });

  describe('edge cases', () => {
    test('should handle empty results', async () => {
      mockFindMany.mockResolvedValue([]);
      const result = await getIndustries();
      expect(result).toEqual([]);
    });

    test('should handle null/undefined values in results', async () => {
      mockFindMany.mockResolvedValue([null, undefined, { name: 'Test' }]);
      const result = await getIndustries();
      expect(result).toEqual(['Test']);
    });

    test('should reject on database error', async () => {
      mockFindMany.mockRejectedValue(new Error('DB Error'));
      await expect(getIndustries()).rejects.toThrow('DB Error');
    });
  });
});
