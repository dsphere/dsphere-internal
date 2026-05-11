/**
 * Unit tests for Delivery Process API
 * Tests file upload validation logic with mocked OSS
 */

import { jest } from '@jest/globals';

// Mock OSS client
const mockPut = jest.fn();
const mockClient = { put: mockPut };
const mockGetOSSClientForTenant = jest.fn(() => Promise.resolve(mockClient));
jest.unstable_mockModule('../../utils/ossClient.js', () => ({
  getOSSClientForTenant: mockGetOSSClientForTenant,
}));

const deliveryProcessApi = await import('../../modules/delivery_center/deliveryProcessApi.js');

describe('deliveryProcessApi', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetOSSClientForTenant.mockResolvedValue(mockClient);
    mockPut.mockResolvedValue({ url: 'https://oss.example.com/file.pdf' });
  });

  describe('uploadDeliveryPhaseFile', () => {
    // Helper to create buffer with magic bytes
    function createFakeFileBuffer(ext, content = 'test content') {
      const buffers = {
        pdf: Buffer.from([0x25, 0x50, 0x44, 0x46, ...Buffer.from(content)]), // %PDF
        docx: Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from(content)]), // PK (zip)
        xlsx: Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from(content)]), // PK (zip)
        md: Buffer.from(content) // plain text
      };
      return buffers[ext] || buffers.pdf;
    }

    test('should accept valid PDF file', async () => {
      const buffer = createFakeFileBuffer('pdf');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'test.pdf', 'tenant-1', 1, 'poc', null
      );

      expect(result).toHaveProperty('file_path');
      expect(result).toHaveProperty('file_name', 'test.pdf');
      expect(result).toHaveProperty('file_size', buffer.length);
      expect(result).toHaveProperty('file_type', 'pdf');
    });

    test('should accept valid DOCX file', async () => {
      const buffer = createFakeFileBuffer('docx');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'test.docx', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_type).toBe('docx');
    });

    test('should accept valid XLSX file', async () => {
      const buffer = createFakeFileBuffer('xlsx');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'test.xlsx', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_type).toBe('xlsx');
    });

    test('should accept markdown file', async () => {
      const buffer = createFakeFileBuffer('md', '# Markdown content');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'readme.md', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_type).toBe('md');
    });

    test('should reject invalid file extension', async () => {
      const buffer = createFakeFileBuffer('pdf');

      await expect(
        deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.exe', 'tenant-1', 1, 'poc', null
        )
      ).rejects.toThrow('INVALID_FILE_TYPE');
    });

    test('should reject file with mismatched magic bytes', async () => {
      // PDF magic bytes but .docx extension
      const buffer = Buffer.from([0x25, 0x50, 0x44, 0x46, ...Buffer.from('test content')]);

      await expect(
        deliveryProcessApi.uploadDeliveryPhaseFile(
          buffer, 'test.docx', 'tenant-1', 1, 'poc', null
        )
      ).rejects.toThrow('INVALID_FILE_CONTENT');
    });

    test('should reject file exceeding 50MB', async () => {
      const largeBuffer = Buffer.alloc(51 * 1024 * 1024); // 51MB
      largeBuffer[0] = 0x25; // % for PDF
      largeBuffer[1] = 0x50; // P
      largeBuffer[2] = 0x44; // D
      largeBuffer[3] = 0x46; // F

      await expect(
        deliveryProcessApi.uploadDeliveryPhaseFile(
          largeBuffer, 'large.pdf', 'tenant-1', 1, 'poc', null
        )
      ).rejects.toThrow('FILE_TOO_LARGE');
    });

    test('should accept file exactly at 50MB limit', async () => {
      // Create buffer exactly 50MB
      const buffer = Buffer.alloc(50 * 1024 * 1024);
      buffer[0] = 0x25; // % for PDF
      buffer[1] = 0x50; // P
      buffer[2] = 0x44; // D
      buffer[3] = 0x46; // F

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'exactly50mb.pdf', 'tenant-1', 1, 'poc', null
      );

      expect(result).toHaveProperty('file_type', 'pdf');
    });

    test('should sanitize extension and accept file with uppercase extension', async () => {
      const buffer = createFakeFileBuffer('pdf');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'test.PDF', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_type).toBe('pdf');
    });

    test('should handle file without extension (defaults to pdf)', async () => {
      const buffer = createFakeFileBuffer('pdf');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'testfile', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_type).toBe('pdf');
    });

    test('should handle file with no dot in name', async () => {
      const buffer = createFakeFileBuffer('pdf');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'testfile_no_extension', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_type).toBe('pdf');
    });

    test('should strip leading dot from extension', async () => {
      const buffer = createFakeFileBuffer('pdf');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, '.pdf', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_type).toBe('pdf');
    });

    test('should generate correct OSS path format', async () => {
      const buffer = createFakeFileBuffer('pdf');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'test.pdf', 'tenant-1', 123, 'poc', null
      );

      expect(result.file_path).toMatch(/^delivery-phase\/tenant-1\/123\/poc\/\d{4}-\d{2}\//);
      expect(result.file_path).toMatch(/\.pdf$/);
    });

    test('should sanitize filename for OSS upload', async () => {
      const buffer = createFakeFileBuffer('pdf');

      await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'test file with spaces & symbols.pdf', 'tenant-1', 1, 'poc', null
      );

      expect(mockPut).toHaveBeenCalledWith(
        expect.stringMatching(/^delivery-phase\/tenant-1\/1\/poc\/\d{4}-\d{2}\/.*\.pdf$/),
        buffer,
        expect.objectContaining({ headers: expect.objectContaining({ 'x-oss-object-acl': 'private' }) })
      );
    });

    test('should preserve Chinese characters in filename', async () => {
      const buffer = createFakeFileBuffer('pdf');

      const result = await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, '测试文件.pdf', 'tenant-1', 1, 'poc', null
      );

      expect(result.file_name).toBe('测试文件.pdf');
      expect(result.file_path).toMatch(/^delivery-phase\/tenant-1\/1\/poc\/\d{4}-\d{2}\/.*\.pdf$/);
    });

    test('should upload to OSS with correct parameters', async () => {
      const buffer = createFakeFileBuffer('pdf');

      await deliveryProcessApi.uploadDeliveryPhaseFile(
        buffer, 'test.pdf', 'tenant-1', 1, 'poc', null
      );

      expect(mockPut).toHaveBeenCalledWith(
        expect.stringMatching(/^delivery-phase\/tenant-1\/1\/poc\/\d{4}-\d{2}\/.*\.pdf$/),
        buffer,
        expect.any(Object)
      );
    });
  });
});
