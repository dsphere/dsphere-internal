import { jest } from '@jest/globals';

jest.mock('./logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('pdfExtractor', () => {
  it('reports parser availability and version', async () => {
    jest.resetModules();
    const mod = await import('./pdfExtractor.js');
    expect(mod.isPDFExtractionAvailable()).toBe(true);
    expect(['v1','v2']).toContain(mod.getPDFParserVersion());
  });

  describe('errors', () => {
    it('throws on non-buffer input', async () => {
      jest.resetModules();
      const mod = await import('./pdfExtractor.js');
      await expect(mod.extractPDFText('not-buffer')).rejects.toThrow('Invalid buffer');
      await expect(mod.extractPDFMetadata('not-buffer')).rejects.toThrow('Invalid buffer');
      await expect(mod.extractPDFComplete('not-buffer')).rejects.toThrow('Invalid buffer');
    });

    it('handles null input gracefully', async () => {
      jest.resetModules();
      const mod = await import('./pdfExtractor.js');
      await expect(mod.extractPDFText(null)).rejects.toThrow('Invalid buffer');
    });

    it('handles undefined input gracefully', async () => {
      jest.resetModules();
      const mod = await import('./pdfExtractor.js');
      await expect(mod.extractPDFMetadata(undefined)).rejects.toThrow('Invalid buffer');
    });
  });
})
