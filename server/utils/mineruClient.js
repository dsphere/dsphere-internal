import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';

/**
 * MinerU API Utility
 * Provides functions to extract content from PDF and image files using MinerU API
 * 
 * API Documentation: https://mineru.net/apiManage/docs
 * 
 * Features:
 * - PDF to Markdown/JSON conversion
 * - Image to text extraction (OCR)
 * - Table extraction (HTML format)
 * - Formula extraction (LaTeX format)
 * - Support for 109 languages
 */

/**
 * Parse a file using MinerU API (direct upload)
 * 
 * @param {Buffer|string} file - File buffer or file path
 * @param {Object} options - Parsing options
 * @param {string} options.parseMethod - Parse method: 'auto', 'ocr', 'txt' (default: 'auto')
 * @param {boolean} options.formulaEnable - Enable formula recognition (default: true)
 * @param {boolean} options.tableEnable - Enable table recognition (default: true)
 * @param {string[]} options.langList - List of languages for OCR (default: ['en', 'zh'])
 * @param {string} options.backend - Backend engine: 'cpu', 'cuda', 'mps' (default: 'cpu')
 * @param {string} options.baseUrl - MinerU API base URL (default: from env or 'https://mineru.net')
 * @param {string} options.apiToken - MinerU API token (default: from env)
 * @returns {Promise<Object>} Parsed content with markdown, json, and extracted elements
 */
export async function parseMinerUFile(file, options = {}) {
    const {
        parseMethod = 'auto',
        formulaEnable = true,
        tableEnable = true,
        langList = ['en', 'zh'],
        backend = 'cpu',
        baseUrl = process.env.MINERU_BASE_URL || 'https://mineru.net',
        apiToken = process.env.MINERU_API_TOKEN
    } = options;

    if (!apiToken) {
        throw new Error('MinerU API token is required (provide via options.apiToken or MINERU_API_TOKEN env var)');
    }

    try {
        // Create form data
        const formData = new FormData();

        // Add file to form data
        if (Buffer.isBuffer(file)) {
            formData.append('files', file, {
                filename: 'document.pdf',
                contentType: 'application/pdf'
            });
        } else if (typeof file === 'string') {
            // File path provided
            const fileBuffer = fs.readFileSync(file);
            const fileName = file.split('/').pop() || file.split('\\').pop() || 'document.pdf';
            formData.append('files', fileBuffer, {
                filename: fileName,
                contentType: getContentType(fileName)
            });
        } else {
            throw new Error('File must be a Buffer or file path string');
        }

        // Add parsing options
        formData.append('parse_method', parseMethod);
        formData.append('formula_enable', formulaEnable ? 'true' : 'false');
        formData.append('table_enable', tableEnable ? 'true' : 'false');
        formData.append('lang_list', langList.join(','));
        formData.append('backend', backend);

        console.log('[MinerU] Uploading file for parsing...');
        console.log('[MinerU] Base URL:', baseUrl);
        console.log('[MinerU] Options:', { parseMethod, formulaEnable, tableEnable, langList, backend });

        // Determine the correct endpoint based on the base URL
        // IMPORTANT: The hosted MinerU service (mineru.net) does NOT support direct file uploads
        // It only supports URL-based parsing via /api/v4/extract/task
        // Direct file upload (/file_parse) is only available for self-hosted instances

        let endpoint;
        if (baseUrl.includes('mineru.net')) {
            // Hosted service - direct file upload not supported
            throw new Error(
                'The hosted MinerU service (mineru.net) does not support direct file uploads. ' +
                'Please either: (1) Deploy a self-hosted MinerU instance and update the base URL, ' +
                'or (2) Use the parseMinerUFileFromUrl function with a publicly accessible file URL.'
            );
        } else {
            // Self-hosted instance
            endpoint = '/file_parse';
        }

        // Make API request
        const response = await axios.post(
            `${baseUrl}${endpoint}`,
            formData,
            {
                headers: {
                    ...formData.getHeaders(),
                    'Authorization': `Bearer ${apiToken}`
                },
                timeout: 120000 // 2 minutes timeout
            }
        );

        console.log('[MinerU] File parsed successfully');

        return {
            success: true,
            markdown: response.data.markdown || response.data.text || '',
            json: response.data.json || response.data.content_list || [],
            images: response.data.images || [],
            tables: response.data.tables || [],
            formulas: response.data.formulas || [],
            fullZipUrl: response.data.full_zip_url || null,
            rawResponse: response.data
        };

    } catch (error) {
        console.error('[MinerU] File parsing failed:', error.message);

        if (error.response) {
            console.error('[MinerU] API Error:', error.response.status, error.response.data);
            throw new Error(`MinerU API Error: ${error.response.status} - ${JSON.stringify(error.response.data)}`);
        }

        throw error;
    }
}

/**
 * Parse a file from URL using MinerU API
 * 
 * @param {string} fileUrl - URL of the file to parse
 * @param {Object} options - Parsing options
 * @param {string} options.modelVersion - Model version (default: 'latest')
 * @param {string} options.apiToken - MinerU API token (default: from env)
 * @param {string} options.baseUrl - MinerU API base URL (default: from env or 'https://mineru.net')
 * @returns {Promise<Object>} Task information with task_id for polling
 */
export async function parseMinerUFileFromUrl(fileUrl, options = {}) {
    const {
        modelVersion = 'latest',
        apiToken = process.env.MINERU_API_TOKEN,
        baseUrl = process.env.MINERU_BASE_URL || 'https://mineru.net'
    } = options;

    if (!apiToken) {
        throw new Error('MINERU_API_TOKEN is not defined');
    }

    try {
        console.log('[MinerU] Creating parsing task for URL:', fileUrl);

        // Create parsing task
        const response = await axios.post(
            `${baseUrl}/api/v4/extract/task`,
            {
                url: fileUrl,
                model_version: modelVersion
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiToken}`
                }
            }
        );

        console.log('[MinerU] Task created:', response.data.task_id);

        return {
            success: true,
            taskId: response.data.task_id,
            status: response.data.status,
            rawResponse: response.data
        };

    } catch (error) {
        console.error('[MinerU] Task creation failed:', error.message);

        if (error.response) {
            console.error('[MinerU] API Error:', error.response.status, error.response.data);
            throw new Error(`MinerU API Error: ${error.response.status} - ${JSON.stringify(error.response.data)}`);
        }

        throw error;
    }
}

/**
 * Get task status and result
 * 
 * @param {string} taskId - Task ID from parseMinerUFileFromUrl
 * @param {Object} options - Options
 * @param {string} options.apiToken - MinerU API token (default: from env)
 * @param {string} options.baseUrl - MinerU API base URL (default: from env or 'https://mineru.net')
 * @returns {Promise<Object>} Task status and result
 */
export async function getMinerUTaskResult(taskId, options = {}) {
    const {
        apiToken = process.env.MINERU_API_TOKEN,
        baseUrl = process.env.MINERU_BASE_URL || 'https://mineru.net'
    } = options;

    if (!apiToken) {
        throw new Error('MINERU_API_TOKEN is not defined');
    }

    try {
        const response = await axios.get(
            `${baseUrl}/api/v4/extract/task/${taskId}`,
            {
                headers: {
                    'Authorization': `Bearer ${apiToken}`
                }
            }
        );

        const { status, result } = response.data;

        return {
            success: true,
            status, // 'pending', 'processing', 'completed', 'failed'
            isComplete: status === 'completed',
            markdown: result?.markdown || result?.text || '',
            json: result?.json || result?.content_list || [],
            images: result?.images || [],
            tables: result?.tables || [],
            formulas: result?.formulas || [],
            fullZipUrl: result?.full_zip_url || null,
            rawResponse: response.data
        };

    } catch (error) {
        console.error('[MinerU] Failed to get task result:', error.message);

        if (error.response) {
            console.error('[MinerU] API Error:', error.response.status, error.response.data);
            throw new Error(`MinerU API Error: ${error.response.status} - ${JSON.stringify(error.response.data)}`);
        }

        throw error;
    }
}

/**
 * Parse file from URL and wait for completion (with polling)
 * 
 * @param {string} fileUrl - URL of the file to parse
 * @param {Object} options - Parsing options
 * @param {number} options.maxWaitTime - Maximum wait time in milliseconds (default: 300000 = 5 minutes)
 * @param {number} options.pollInterval - Polling interval in milliseconds (default: 3000 = 3 seconds)
 * @param {string} options.apiToken - MinerU API token (default: from env)
 * @param {string} options.baseUrl - MinerU API base URL (default: from env or 'https://mineru.net')
 * @returns {Promise<Object>} Parsed content
 */
export async function parseMinerUFileFromUrlAndWait(fileUrl, options = {}) {
    const {
        maxWaitTime = 300000, // 5 minutes
        pollInterval = 3000, // 3 seconds
        apiToken,
        baseUrl,
        ...parseOptions
    } = options;

    // Create task
    const taskInfo = await parseMinerUFileFromUrl(fileUrl, {
        ...parseOptions,
        apiToken,
        baseUrl
    });
    const { taskId } = taskInfo;

    const startTime = Date.now();

    // Poll for result
    while (true) {
        const elapsed = Date.now() - startTime;

        if (elapsed > maxWaitTime) {
            throw new Error(`MinerU parsing timeout after ${maxWaitTime}ms`);
        }

        // Get task result - pass apiToken and baseUrl
        const result = await getMinerUTaskResult(taskId, { apiToken, baseUrl });

        if (result.status === 'completed') {
            console.log('[MinerU] Parsing completed successfully');
            return result;
        }

        if (result.status === 'failed') {
            throw new Error('MinerU parsing failed');
        }

        console.log(`[MinerU] Task status: ${result.status}, waiting...`);

        // Wait before next poll
        await new Promise(resolve => setTimeout(resolve, pollInterval));
    }
}

/**
 * Helper function to determine content type from filename
 * @private
 */
function getContentType(filename) {
    const ext = filename.split('.').pop()?.toLowerCase();

    const contentTypes = {
        'pdf': 'application/pdf',
        'png': 'image/png',
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'doc': 'application/msword',
        'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'ppt': 'application/vnd.ms-powerpoint',
        'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    };

    return contentTypes[ext] || 'application/octet-stream';
}

/**
 * Extract invoice data from PDF using MinerU
 * Specialized function for invoice parsing
 * 
 * @param {Buffer|string} file - PDF file buffer or path
 * @returns {Promise<Object>} Extracted invoice data in markdown and JSON format
 */
export async function extractInvoiceWithMinerU(file) {
    console.log('[MinerU] Extracting invoice data...');

    const result = await parseMinerUFile(file, {
        parseMethod: 'auto',
        formulaEnable: false, // Invoices typically don't have formulas
        tableEnable: true,    // Invoices often have tables
        langList: ['en', 'zh'], // Support English and Chinese
        backend: 'cpu'
    });

    return {
        markdown: result.markdown,
        json: result.json,
        tables: result.tables,
        images: result.images,
        rawText: result.markdown
    };
}
