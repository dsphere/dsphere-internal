import iconv from 'iconv-lite';

/**
 * Decode email content with proper encoding support for Chinese characters
 * @param {string} content - The email content to decode
 * @param {string} mimePart - The full MIME part for context (to extract encoding/charset)
 * @returns {string} - Decoded content in UTF-8
 */
export const decodeEmailContent = (content, mimePart = '') => {
    if (!content) return '';

    try {
        let decoded = content;

        // Check for Content-Transfer-Encoding in the MIME part
        const encodingMatch = mimePart.match(/Content-Transfer-Encoding:\s*([^\r\n]+)/i);
        const encoding = encodingMatch ? encodingMatch[1].trim().toLowerCase() : '';

        // Check for charset
        const charsetMatch = mimePart.match(/charset=["']?([^"'\s;]+)/i);
        let charset = charsetMatch ? charsetMatch[1].trim().toLowerCase() : 'utf-8';

        // Normalize charset names for iconv-lite
        if (charset === 'gb2312' || charset === 'gb18030') {
            charset = 'gbk'; // iconv-lite uses 'gbk' for all GB variants
        }

        // Decode based on transfer encoding
        if (encoding === 'base64') {
            try {
                const buffer = Buffer.from(content, 'base64');
                // Decode using the specified charset
                if (iconv.encodingExists(charset)) {
                    decoded = iconv.decode(buffer, charset);
                } else {
                    decoded = buffer.toString('utf-8');
                }
            } catch (e) {
                console.warn('[Email Decode] Base64 decode failed:', e.message);
                decoded = content;
            }
        } else if (encoding === 'quoted-printable' || content.includes('=\r\n') || content.includes('=\n')) {
            // First decode quoted-printable to bytes
            const qpDecoded = content
                .replace(/=\r?\n/g, '') // Remove soft line breaks
                .replace(/=([0-9A-F]{2})/gi, (match, hex) => {
                    return String.fromCharCode(parseInt(hex, 16));
                });

            // Then convert from charset to UTF-8
            try {
                // Convert string to byte buffer
                const bytes = [];
                for (let i = 0; i < qpDecoded.length; i++) {
                    bytes.push(qpDecoded.charCodeAt(i) & 0xFF);
                }
                const buffer = Buffer.from(bytes);

                if (iconv.encodingExists(charset)) {
                    decoded = iconv.decode(buffer, charset);
                } else {
                    decoded = iconv.decode(buffer, 'utf-8');
                }
            } catch (e) {
                console.warn('[Email Decode] Charset conversion failed:', e.message);
                decoded = qpDecoded;
            }
        } else if (charset !== 'utf-8' && charset !== 'utf8' && iconv.encodingExists(charset)) {
            // No transfer encoding, but non-UTF-8 charset
            try {
                const bytes = [];
                for (let i = 0; i < content.length; i++) {
                    bytes.push(content.charCodeAt(i) & 0xFF);
                }
                const buffer = Buffer.from(bytes);
                decoded = iconv.decode(buffer, charset);
            } catch (e) {
                console.warn('[Email Decode] Direct charset conversion failed:', e.message);
                decoded = content;
            }
        }

        // Final check: detect mojibake (garbled text) and try to fix it
        // Common patterns:
        // 1. Replacement characters (��)
        // 2. High-byte sequences that look wrong
        // 3. Charset says GB but no Chinese characters present
        const hasMojibake = /[��]/.test(decoded) || /[\xC0-\xFF]{2,}/.test(decoded);
        const hasNoChineseButShouldHave = charset.includes('gb') && !/[\u4e00-\u9fa5]/.test(decoded);

        if (hasMojibake || hasNoChineseButShouldHave) {
            console.log('[Email Decode] Detected possible mojibake, attempting to fix...');
            console.log('[Email Decode] Charset hint:', charset);

            // Try multiple charsets in order of likelihood for Chinese
            const charsetsToTry = ['gbk', 'gb2312', 'gb18030', 'big5'];

            for (const tryCharset of charsetsToTry) {
                try {
                    if (!iconv.encodingExists(tryCharset)) continue;

                    // Try treating the string as if it was incorrectly decoded
                    const bytes = Buffer.from(decoded, 'binary');
                    const fixed = iconv.decode(bytes, tryCharset);

                    // Check if the result looks better
                    const hasChinese = /[\u4e00-\u9fa5]/.test(fixed);
                    const hasReplacementChar = fixed.includes('�');

                    if (hasChinese && !hasReplacementChar) {
                        console.log(`[Email Decode] Successfully fixed mojibake using ${tryCharset}`);
                        decoded = fixed;
                        break;
                    }
                } catch (e) {
                    console.warn(`[Email Decode] Mojibake fix attempt failed for ${tryCharset}:`, e.message);
                }
            }
        }

        return decoded;
    } catch (e) {
        console.warn('[Email Decode] Decoding failed:', e.message);
        return content;
    }
};
