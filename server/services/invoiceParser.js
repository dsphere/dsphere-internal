import { getInvoiceParsingPrompt, INVOICE_PARSING_SYSTEM_MESSAGE, parseAIResponse, AI_TEMPERATURES } from '../utils/aiPrompts.js';
import { getInvoiceImageParsingModel, getInvoiceTextParsingModel } from '../utils/aiModelHelper.js';
import { extractPDFText } from '../utils/pdfExtractor.js';
import { llmGatewayService } from '../modules/llm_gateway/llmGateway.service.js';

/**
 * Invoice Parser Service
 * Uses AI for direct PDF/image content extraction and structured data extraction
 * 
 * Flow:
 * 1. Check if AI model is configured
 * 2. For PDFs: Extract text content first, then send to AI
 * 3. For images: Send file directly to AI vision model
 * 4. AI model extracts and structures invoice fields
 * 5. Returns structured invoice data with permanent URL
 */

const isPDF = (buffer) => {
    return buffer.toString('ascii', 0, 4).startsWith('%PDF');
};

const validateParsedData = (parsedData) => {
    if (parsedData && Object.keys(parsedData).length > 0) {
        if (!parsedData.amount || parsedData.amount <= 0) {
            console.warn('[InvoiceParser] Parse validation failed: No valid amount found');
            return {};
        }
    }
    return parsedData || {};
};

const parseInvoiceTextContentWithModel = async (aiModel, textContent, tenantId) => {
    if (!textContent || !textContent.trim()) return {};
    const completion = await llmGatewayService.invoke({
        model: aiModel.modelName,
        messages: [
            { role: 'system', content: INVOICE_PARSING_SYSTEM_MESSAGE },
            {
                role: 'user',
                content: `${getInvoiceParsingPrompt('text')}\n\nExtracted Invoice Content:\n${textContent}`
            }
        ],
        temperature: AI_TEMPERATURES.INVOICE_PARSING,
        metadata: {
            tenantId,
            userId: 'system',
            operation: 'invoice_text_parse',
            moduleKey: 'invoice_text_parse',
        },
    });
    const aiResponse = completion?.content || '';
    return parseAIResponse(aiResponse);
};

/**
 * Parse invoice using AI
 * 
 * @param {Buffer} fileBuffer - Invoice file buffer (PDF or image)
 * @param {string} filename - Original filename
 * @param {string} permanentUrl - Optional permanent OSS URL (already uploaded by upload route)
 * @param {string} providedText - Optional pre-extracted text content
 * @param {string} reqTenantId - Tenant ID from request context
 * @returns {Promise<Object>} Parsed invoice data
 */
export const parseInvoiceText = async (fileBuffer, filename = 'invoice.pdf', permanentUrl = null, providedText = '', reqTenantId = null) => {
    if (!reqTenantId) {
        throw new Error('[InvoiceParser] Tenant ID is required for invoice parsing');
    }
    let parsedData = {};

    try {
        console.log(`[InvoiceParser] Starting text/pdf parsing for ${filename}...`);
        const tenantId = reqTenantId;

        // Get AI model configuration (checks module assignments first, then fallback)
        let aiModel;
        try {
            aiModel = await getInvoiceTextParsingModel(tenantId);
            console.log(`[InvoiceParser] Using text model: ${aiModel.provider} (${aiModel.modelName})`);
        } catch (modelError) {
            console.warn('[InvoiceParser] No active AI model configured:', modelError.message);
            parsedData = {};
        }

        if (aiModel) {

            try {
                let invoiceText = '';
                if (providedText && String(providedText).trim()) {
                    invoiceText = String(providedText);
                } else if (fileBuffer && isPDF(fileBuffer)) {
                    // For PDFs: Extract text content first
                    console.log('[InvoiceParser] Extracting PDF text content...');
                    try {
                        invoiceText = await extractPDFText(fileBuffer);
                        console.log('[InvoiceParser] PDF text extracted, length:', invoiceText.length);
                    } catch (pdfError) {
                        console.error('[InvoiceParser] PDF text extraction failed:', pdfError.message);
                        console.error('[InvoiceParser] Cannot parse PDF without text content');
                        parsedData = {};
                        return parsedData; // Exit early, no fallback
                    }
                } else {
                    const utfText = fileBuffer ? fileBuffer.toString('utf-8') : '';
                    invoiceText = utfText;
                }

                if (invoiceText && invoiceText.trim()) {
                    parsedData = await parseInvoiceTextContentWithModel(aiModel, invoiceText, tenantId);
                } else {
                    console.warn('[InvoiceParser] Text parsing input is empty');
                    parsedData = {};
                }
            } catch (aiError) {
                console.error('[InvoiceParser] AI text parsing failed:', aiError.message);
                parsedData = {};
            }
        }

    } catch (error) {
        console.error('[InvoiceParser] Invoice parsing failed:', error);
        parsedData = {};
    }

    parsedData = validateParsedData(parsedData);

    // Include permanent OSS URL in the result
    if (permanentUrl && parsedData && Object.keys(parsedData).length > 0) {
        parsedData.permanentUrl = permanentUrl;
    }

    return parsedData;
};

/**
 * Parse invoice from image file using AI
 * Specifically designed for image files (JPG, PNG, etc.)
 * 
 * @param {Buffer} imageBuffer - Image file buffer
 * @param {string} filename - Original filename
 * @param {string} mimeType - Image MIME type (e.g., 'image/jpeg', 'image/png')
 * @param {string} reqTenantId - Tenant ID from request context
 * @returns {Promise<Object>} Parsed invoice data
 */
export const parseInvoiceImage = async (imageBuffer, filename = 'invoice.jpg', mimeType = 'image/jpeg', reqTenantId = null) => {
    if (!reqTenantId) {
        throw new Error('[InvoiceParser] Tenant ID is required for invoice parsing');
    }
    let parsedData = {};

    try {
        console.log(`[InvoiceParser] Starting image-based parsing for ${filename} (${mimeType})...`);
        const tenantId = reqTenantId;

        // Validate that we have an image buffer
        if (!imageBuffer || !Buffer.isBuffer(imageBuffer)) {
            throw new Error('Invalid image buffer provided');
        }

        // Get AI model configuration (checks module assignments first, then fallback)
        let aiModel;
        try {
            aiModel = await getInvoiceImageParsingModel(tenantId);
            console.log(`[InvoiceParser] Using image model: ${aiModel.provider} (${aiModel.modelName})`);
        } catch (modelError) {
            console.warn('[InvoiceParser] No active AI model configured:', modelError.message);
            return {};
        }

        // Convert image buffer to base64 data URI
        const base64Data = imageBuffer.toString('base64');
        const dataUri = `data:${mimeType};base64,${base64Data}`;

        console.log('[InvoiceParser] Sending image to AI for vision analysis...');

        try {
            // Use vision API for direct image analysis
            const completion = await llmGatewayService.invoke({
                model: aiModel.modelName,
                messages: [
                    { role: 'system', content: INVOICE_PARSING_SYSTEM_MESSAGE },
                    {
                        role: 'user',
                        content: [
                            {
                                type: 'image_url',
                                image_url: {
                                    url: dataUri,
                                    detail: 'high' // Request high detail for better OCR
                                }
                            },
                            {
                                type: 'text',
                                text: getInvoiceParsingPrompt('image')
                            }
                        ]
                    }
                ],
                temperature: AI_TEMPERATURES.INVOICE_PARSING,
                max_tokens: 2000, // Ensure enough tokens for detailed response
                metadata: {
                    tenantId,
                    userId: 'system',
                    operation: 'invoice_image_parse',
                    moduleKey: 'invoice_image_parse',
                },
            });

            const aiResponse = completion?.content || '';
            console.log('[InvoiceParser] AI vision analysis completed');
            console.log('[InvoiceParser] Raw AI response:', aiResponse);

            // Parse the AI response to extract structured data
            parsedData = parseAIResponse(aiResponse);

            // Log extracted fields for debugging
            console.log('[InvoiceParser] Extracted fields:', {
                amount: parsedData.amount,
                date: parsedData.date,
                invoiceNumber: parsedData.invoiceNumber,
                seller: parsedData.seller,
                city: parsedData.city,
                type: parsedData.type
            });

        } catch (aiError) {
            console.error('[InvoiceParser] AI image parsing failed:', aiError.message);
            if (aiError.response) {
                console.error('[InvoiceParser] AI error response:', aiError.response.data);
            }
            parsedData = {};
        }

    } catch (error) {
        console.error('[InvoiceParser] Image parsing failed:', error.message);
        parsedData = {};
    }

    return validateParsedData(parsedData);
};

/**
 * Backward-compatible parser that routes by detected input type.
 * @param {Buffer} fileBuffer
 * @param {string} filename
 * @param {string} permanentUrl
 * @param {string} reqTenantId - Tenant ID from request context
 */
export const parseInvoice = async (fileBuffer, filename = 'invoice.pdf', permanentUrl = null, reqTenantId = null) => {
    if (!fileBuffer || !Buffer.isBuffer(fileBuffer)) return {};
    const isPdfFile = isPDF(fileBuffer) || /\.pdf$/i.test(String(filename || ''));
    if (isPdfFile) {
        return parseInvoiceText(fileBuffer, filename, permanentUrl, '', reqTenantId);
    }
    return parseInvoiceImage(fileBuffer, filename, 'image/jpeg', reqTenantId);
};

/**
 * Parse invoice from text content.
 * @param {string} textContent
 * @param {string} filename
 * @param {string} reqTenantId - Tenant ID from request context
 */
export const parseInvoiceTextContent = async (textContent, filename = 'invoice.txt', reqTenantId = null) => {
    const text = String(textContent || '').trim();
    if (!text) return {};
    return parseInvoiceText(Buffer.from(text, 'utf-8'), filename, null, text, reqTenantId);
};
