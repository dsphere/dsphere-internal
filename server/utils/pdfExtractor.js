/**
 * Universal PDF Content Extraction Utility
 * 
 * Provides a unified interface for extracting text content from PDF files
 * with full compatibility across different PDF versions and formats.
 * 
 * Features:
 * - Supports both pdf-parse v1 and v2 APIs
 * - Automatic fallback between API versions
 * - DOMMatrix polyfill for Node.js environments
 * - Proper resource cleanup
 * - Comprehensive error handling
 * - Metadata extraction support
 * 
 * Usage:
 *   import { extractPDFText, extractPDFMetadata } from './utils/pdfExtractor.js';
 *   
 *   const text = await extractPDFText(buffer);
 *   const metadata = await extractPDFMetadata(buffer);
 */

import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ensureDirFactoryUrl = (dirPath) => {
    // IMPORTANT (Node.js + pdfjs-dist):
    // NodeCMapReaderFactory/NodeStandardFontDataFactory call fs.readFile(urlString) directly.
    // A "file://..." string is treated as a literal path by fs and fails on Windows.
    // Therefore pass a normalized absolute filesystem path with trailing "/" instead.
    const normalizedPath = String(dirPath || '').replace(/\\/g, '/');
    return normalizedPath.endsWith('/') ? normalizedPath : `${normalizedPath}/`;
};
const fileExists = (p) => {
    try {
        return fs.existsSync(p);
    } catch {
        return false;
    }
};

const PROJECT_CMAP_DIR_PATH = path.resolve(__dirname, '../fonts/cmaps');
const PDFJS_DIST_ROOT_PATH = (() => {
    try {
        return path.dirname(require.resolve('pdfjs-dist/package.json'));
    } catch {
        return '';
    }
})();
const PDFJS_DIST_CMAP_DIR_PATH = PDFJS_DIST_ROOT_PATH ? path.join(PDFJS_DIST_ROOT_PATH, 'cmaps') : '';
const PDFJS_DIST_STANDARD_FONT_DIR_PATH = PDFJS_DIST_ROOT_PATH ? path.join(PDFJS_DIST_ROOT_PATH, 'standard_fonts') : '';
const REQUIRED_CMAP_FILE = 'UniGB-UCS2-H.bcmap';

const CMAP_DIR_PATH = fileExists(path.join(PROJECT_CMAP_DIR_PATH, REQUIRED_CMAP_FILE))
    ? PROJECT_CMAP_DIR_PATH
    : (fileExists(path.join(PDFJS_DIST_CMAP_DIR_PATH, REQUIRED_CMAP_FILE)) ? PDFJS_DIST_CMAP_DIR_PATH : PROJECT_CMAP_DIR_PATH);
const STANDARD_FONT_DIR_PATH = fileExists(PDFJS_DIST_STANDARD_FONT_DIR_PATH)
    ? PDFJS_DIST_STANDARD_FONT_DIR_PATH
    : path.resolve(__dirname, '../fonts/standard_fonts');

if (!fileExists(path.join(CMAP_DIR_PATH, REQUIRED_CMAP_FILE))) {
    console.warn(`[PDFExtractor] CMap file missing: ${path.join(CMAP_DIR_PATH, REQUIRED_CMAP_FILE)}`);
}
if (!fileExists(STANDARD_FONT_DIR_PATH)) {
    console.warn(`[PDFExtractor] standard_fonts directory missing: ${STANDARD_FONT_DIR_PATH}`);
}

const PDFJS_ASSET_CONFIG = {
    cMapUrl: ensureDirFactoryUrl(CMAP_DIR_PATH),
    cMapPacked: true,
    standardFontDataUrl: ensureDirFactoryUrl(STANDARD_FONT_DIR_PATH),
    useWorkerFetch: false
};

// Polyfill DOMMatrix for pdf-parse compatibility in Node.js
// This is required for certain PDF rendering operations
if (typeof globalThis.DOMMatrix === 'undefined') {
    globalThis.DOMMatrix = class DOMMatrix {
        constructor() {
            // 2D transformation matrix properties
            this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;

            // 3D transformation matrix properties
            this.m11 = 1; this.m12 = 0; this.m13 = 0; this.m14 = 0;
            this.m21 = 0; this.m22 = 1; this.m23 = 0; this.m24 = 0;
            this.m31 = 0; this.m32 = 0; this.m33 = 1; this.m34 = 0;
            this.m41 = 0; this.m42 = 0; this.m43 = 0; this.m44 = 1;
        }
    };
}

// Load pdf-parse library with version detection
let pdf = null;
let pdfVersion = null;
let pdfjsDistModule = null;

try {
    const pdfLib = require('pdf-parse');
    pdf = (pdfLib && pdfLib.default) ? pdfLib.default : pdfLib;

    // Detect version based on available API
    if (pdf && typeof pdf.PDFParse === 'function') {
        pdfVersion = 'v2'; // Class-based API
    } else if (typeof pdf === 'function') {
        pdfVersion = 'v1'; // Function-based API
    }

    console.log(`[PDFExtractor] Loaded pdf-parse ${pdfVersion || 'unknown version'}`);
} catch (e) {
    console.error('[PDFExtractor] Failed to load pdf-parse:', e.message);
    console.error('[PDFExtractor] PDF extraction will not be available');
}

const loadPdfjsDist = async () => {
    if (pdfjsDistModule) return pdfjsDistModule;
    try {
        console.log('[PDFExtractor][pdfjs] Loading module: pdfjs-dist/legacy/build/pdf.mjs');
        pdfjsDistModule = await import('pdfjs-dist/legacy/build/pdf.mjs');
        console.log('[PDFExtractor][pdfjs] Module loaded successfully');
        return pdfjsDistModule;
    } catch (error) {
        console.error('[PDFExtractor] Failed to load pdfjs-dist:', error.message);
        return null;
    }
};

/**
 * Fallback PDF text extractor using `pdfjs-dist` directly.
 *
 * Why this exists:
 * - The primary extractor uses `pdf-parse`, which works for most files.
 * - Some non-image PDFs (especially CJK-heavy layouts) return short/partial text.
 * - In that suspicious window, we retry with pdfjs-dist for better recovery.
 *
 * Behavior:
 * - Loads `pdfjs-dist/legacy/build/pdf.mjs` lazily (only when fallback runs).
 * - Applies shared PDF asset config so CJK glyph maps resolve consistently.
 * - Iterates pages, reads text items, and concatenates page text.
 *
 * @param {Buffer} buffer - Raw PDF bytes.
 * @param {Object} options - Optional extraction config.
 * @param {number} [options.max=0] - Max pages to parse (0 => all pages).
 * @returns {Promise<string>} Combined extracted text from parsed pages.
 * @throws {Error} When pdfjs-dist is unavailable or document parsing fails.
 */
const extractWithPdfjsDist = async (buffer, options = {}) => {
    console.log('[PDFExtractor][pdfjs] Starting extraction fallback with options:', {
        max: options.max || 0,
        cMapUrl: PDFJS_ASSET_CONFIG.cMapUrl,
        cMapPacked: PDFJS_ASSET_CONFIG.cMapPacked,
        standardFontDataUrl: PDFJS_ASSET_CONFIG.standardFontDataUrl
    });
    const pdfjs = await loadPdfjsDist();
    if (!pdfjs?.getDocument) {
        throw new Error('pdfjs-dist is not available');
    }

    // Important: Buffer is a Uint8Array subclass, but pdfjs-dist explicitly rejects Buffer.
    // Always normalize Buffer to a plain Uint8Array view.
    const binaryData = Buffer.isBuffer(buffer)
        ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
        : (buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(buffer));

    const loadingTask = pdfjs.getDocument({
        data: binaryData,
        disableWorker: true,
        ...(options.max ? { maxImageSize: -1 } : {}),
        ...PDFJS_ASSET_CONFIG
    });
    console.log('[PDFExtractor][pdfjs] getDocument task created');

    const doc = await loadingTask.promise;
    const maxPages = options.max && options.max > 0 ? Math.min(doc.numPages, options.max) : doc.numPages;
    console.log('[PDFExtractor][pdfjs] Document loaded:', {
        totalPages: doc.numPages,
        pagesToParse: maxPages
    });
    let text = '';

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
        const page = await doc.getPage(pageNum);
        const textContent = await page.getTextContent({
            normalizeWhitespace: false,
            disableCombineTextItems: false
        });
        console.log(`[PDFExtractor][pdfjs] Page ${pageNum}: text items count = ${(textContent.items || []).length}`);
        const pageText = (textContent.items || [])
            .map((item) => (item && typeof item.str === 'string' ? item.str : ''))
            .filter(Boolean)
            .join(' ');
        console.log(`[PDFExtractor][pdfjs] Page ${pageNum}: extracted length = ${pageText.length}`);
        if (pageText) {
            text += `${pageText}\n`;
        }
    }

    console.log('[PDFExtractor][pdfjs] Extraction done. totalLength =', text.trim().length);
    return text.trim();
};

/**
 * Extract text content from a PDF buffer
 * 
 * @param {Buffer} buffer - PDF file buffer
 * @param {Object} options - Extraction options
 * @param {number} options.max - Maximum number of pages to parse (default: 0 = all)
 * @param {string} options.version - PDF version to use (default: auto-detect)
 * @returns {Promise<string>} Extracted text content
 * @throws {Error} If PDF parsing fails or library is not available
 */
export async function extractPDFText(buffer, options = {}) {
    if (!buffer || !Buffer.isBuffer(buffer)) {
        throw new Error('Invalid buffer: Expected a Buffer object');
    }

    if (!pdf) {
        throw new Error('PDF parser not available. Please install pdf-parse: npm install pdf-parse');
    }

    const { max = 0, version = pdfVersion, ...restOptions } = options;
    let parser = null;

    // Custom render function for better Chinese character support
    const customRenderPage = (pageData) => {
        // Render page with proper text extraction
        let renderOptions = {
            normalizeWhitespace: false,
            disableCombineTextItems: false
        };

        return pageData.getTextContent(renderOptions)
            .then((textContent) => {
                let lastY, text = '';

                console.log('[PDFExtractor] Text items found:', textContent.items.length);

                for (let item of textContent.items) {
                    // Debug first few items
                    if (textContent.items.indexOf(item) < 5 && item.str) {
                        console.log('[PDFExtractor] Sample item:', item.str, 'hasChineseChars:', /[\u4e00-\u9fa5]/.test(item.str));
                    }

                    // Add line breaks when Y position changes significantly
                    if (lastY !== undefined && lastY !== item.transform[5]) {
                        text += '\n';
                    }

                    // Handle Chinese characters properly
                    if (item.str) {
                        text += item.str;
                    }

                    lastY = item.transform[5];
                }

                console.log('[PDFExtractor] Total text length:', text.length);
                console.log('[PDFExtractor] Has Chinese:', /[\u4e00-\u9fa5]/.test(text));

                return text;
            });
    };

    try {
        let text = '';

        if (version === 'v2' && pdf.PDFParse) {
            // Use v2 Class-based API with custom render
            parser = new pdf.PDFParse({
                data: buffer,
                max: max || undefined,
                pagerender: customRenderPage,
                ...PDFJS_ASSET_CONFIG,
                ...restOptions
            });

            const pdfData = await parser.getText();
            text = pdfData.text;

        } else if (version === 'v1' || typeof pdf === 'function') {
            // Use v1 Function-based API with custom render
            const data = await pdf(buffer, {
                max,
                pagerender: customRenderPage,
                ...PDFJS_ASSET_CONFIG,
                ...restOptions
            });
            text = data.text;

        } else {
            throw new Error('Unsupported pdf-parse version or API');
        }

        // Fallback extractor:
        // If text length is in (50, 300), retry with pdfjs-dist + CMap config.
        // This range usually indicates partially extracted text from non-image PDFs.
        const trimmedLength = (text || '').trim().length;
        console.log('[PDFExtractor] Primary extractor summary:', {
            version,
            length: trimmedLength,
            triggerRange: '(50, 300)'
        });
        if (trimmedLength > 50 && trimmedLength < 300) {
            console.log('[PDFExtractor] Triggering pdfjs-dist fallback due to suspicious text length window');
            try {
                const pdfjsText = await extractWithPdfjsDist(buffer, { max });
                const pdfjsLength = (pdfjsText || '').trim().length;
                console.log('[PDFExtractor] Fallback comparison:', {
                    primaryLength: trimmedLength,
                    fallbackLength: pdfjsLength
                });
                if (pdfjsLength > trimmedLength) {
                    console.log(`[PDFExtractor] Switched to pdfjs-dist result (length: ${trimmedLength} -> ${pdfjsLength})`);
                    text = pdfjsText;
                } else {
                    console.log(`[PDFExtractor] Kept pdf-parse result (length: ${trimmedLength}, pdfjs-dist: ${pdfjsLength})`);
                }
            } catch (fallbackError) {
                console.warn('[PDFExtractor] pdfjs-dist fallback failed:', fallbackError.message);
            }
        } else {
            console.log('[PDFExtractor] Skipping pdfjs-dist fallback, primary length outside configured window');
        }

        return text;

    } catch (error) {
        const message = String(error?.message || '');
        const isFontOrCMapFailure =
            /Unable to load binary CMap/i.test(message) ||
            /Unable to load font data/i.test(message) ||
            /translateFont failed/i.test(message) ||
            /standardFontDataUrl/i.test(message) ||
            /cMapUrl/i.test(message);

        if (isFontOrCMapFailure) {
            console.warn('[PDFExtractor] Primary extractor hit CMap/font issue, trying direct pdfjs-dist fallback...');
            try {
                const fallbackText = await extractWithPdfjsDist(buffer, { max });
                if ((fallbackText || '').trim().length > 0) {
                    console.log('[PDFExtractor] Recovered text via direct pdfjs-dist fallback after primary failure');
                    return fallbackText;
                }
            } catch (fallbackError) {
                console.warn('[PDFExtractor] Recovery fallback after primary failure also failed:', fallbackError.message);
            }
        }

        console.error('[PDFExtractor] Text extraction failed:', error.message);
        throw new Error(`Failed to extract PDF text: ${error.message}`);

    } finally {
        // Clean up resources for v2 API
        if (parser && typeof parser.destroy === 'function') {
            try {
                await parser.destroy();
            } catch (cleanupError) {
                console.warn('[PDFExtractor] Cleanup warning:', cleanupError.message);
            }
        }
    }
}

/**
 * Extract metadata from a PDF buffer
 * 
 * @param {Buffer} buffer - PDF file buffer
 * @returns {Promise<Object>} PDF metadata (title, author, pages, etc.)
 * @throws {Error} If PDF parsing fails or library is not available
 */
export async function extractPDFMetadata(buffer) {
    if (!buffer || !Buffer.isBuffer(buffer)) {
        throw new Error('Invalid buffer: Expected a Buffer object');
    }

    if (!pdf) {
        throw new Error('PDF parser not available. Please install pdf-parse: npm install pdf-parse');
    }

    let parser = null;

    try {
        let metadata = {};

        if (pdfVersion === 'v2' && pdf.PDFParse) {
            // Use v2 Class-based API
            parser = new pdf.PDFParse({
                data: buffer,
                ...PDFJS_ASSET_CONFIG
            });
            const pdfData = await parser.getText();

            metadata = {
                numpages: pdfData.numpages || 0,
                numrender: pdfData.numrender || 0,
                info: pdfData.info || {},
                metadata: pdfData.metadata || null,
                version: pdfData.version || null
            };

        } else if (pdfVersion === 'v1' || typeof pdf === 'function') {
            // Use v1 Function-based API
            const data = await pdf(buffer, { ...PDFJS_ASSET_CONFIG });

            metadata = {
                numpages: data.numpages || 0,
                numrender: data.numrender || 0,
                info: data.info || {},
                metadata: data.metadata || null,
                version: data.version || null
            };
        }

        return metadata;

    } catch (error) {
        console.error('[PDFExtractor] Metadata extraction failed:', error.message);
        throw new Error(`Failed to extract PDF metadata: ${error.message}`);

    } finally {
        // Clean up resources for v2 API
        if (parser && typeof parser.destroy === 'function') {
            try {
                await parser.destroy();
            } catch (cleanupError) {
                console.warn('[PDFExtractor] Cleanup warning:', cleanupError.message);
            }
        }
    }
}

/**
 * Extract both text and metadata from a PDF buffer
 * 
 * @param {Buffer} buffer - PDF file buffer
 * @param {Object} options - Extraction options
 * @returns {Promise<Object>} Object containing text and metadata
 */
export async function extractPDFComplete(buffer, options = {}) {
    if (!buffer || !Buffer.isBuffer(buffer)) {
        throw new Error('Invalid buffer: Expected a Buffer object');
    }

    if (!pdf) {
        throw new Error('PDF parser not available. Please install pdf-parse: npm install pdf-parse');
    }

    let parser = null;

    // Custom render function for better Chinese character support
    const customRenderPage = (pageData) => {
        let renderOptions = {
            normalizeWhitespace: false,
            disableCombineTextItems: false
        };

        return pageData.getTextContent(renderOptions)
            .then((textContent) => {
                let lastY, text = '';

                console.log('[PDFExtractor Complete] Text items found:', textContent.items.length);

                for (let item of textContent.items) {
                    if (textContent.items.indexOf(item) < 5 && item.str) {
                        console.log('[PDFExtractor Complete] Sample item:', item.str, 'hasChineseChars:', /[\u4e00-\u9fa5]/.test(item.str));
                    }

                    if (lastY !== undefined && lastY !== item.transform[5]) {
                        text += '\n';
                    }

                    if (item.str) {
                        text += item.str;
                    }

                    lastY = item.transform[5];
                }

                console.log('[PDFExtractor Complete] Total text length:', text.length);
                console.log('[PDFExtractor Complete] Has Chinese:', /[\u4e00-\u9fa5]/.test(text));

                return text;
            });
    };

    try {
        let result = {
            text: '',
            metadata: {}
        };

        if (pdfVersion === 'v2' && pdf.PDFParse) {
            // Use v2 Class-based API with custom render
            parser = new pdf.PDFParse({
                data: buffer,
                max: options.max || undefined,
                pagerender: customRenderPage,
                ...PDFJS_ASSET_CONFIG
            });

            const pdfData = await parser.getText();

            result.text = pdfData.text;
            result.metadata = {
                numpages: pdfData.numpages || 0,
                numrender: pdfData.numrender || 0,
                info: pdfData.info || {},
                metadata: pdfData.metadata || null,
                version: pdfData.version || null
            };

        } else if (pdfVersion === 'v1' || typeof pdf === 'function') {
            // Use v1 Function-based API with custom render
            const data = await pdf(buffer, {
                ...options,
                pagerender: customRenderPage,
                ...PDFJS_ASSET_CONFIG
            });

            result.text = data.text;
            result.metadata = {
                numpages: data.numpages || 0,
                numrender: data.numrender || 0,
                info: data.info || {},
                metadata: data.metadata || null,
                version: data.version || null
            };
        }

        return result;

    } catch (error) {
        console.error('[PDFExtractor] Complete extraction failed:', error.message);
        throw new Error(`Failed to extract PDF content: ${error.message}`);

    } finally {
        // Clean up resources for v2 API
        if (parser && typeof parser.destroy === 'function') {
            try {
                await parser.destroy();
            } catch (cleanupError) {
                console.warn('[PDFExtractor] Cleanup warning:', cleanupError.message);
            }
        }
    }
}

/**
 * Check if PDF extraction is available
 * 
 * @returns {boolean} True if pdf-parse is loaded and ready
 */
export function isPDFExtractionAvailable() {
    return pdf !== null && pdfVersion !== null;
}

/**
 * Get the loaded pdf-parse version
 * 
 * @returns {string|null} Version string ('v1', 'v2') or null if not loaded
 */
export function getPDFParserVersion() {
    return pdfVersion;
}

// Default export for convenience
export default {
    extractPDFText,
    extractPDFMetadata,
    extractPDFComplete,
    isPDFExtractionAvailable,
    getPDFParserVersion
};
