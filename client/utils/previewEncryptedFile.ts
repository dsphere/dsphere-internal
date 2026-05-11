/**
 * Encrypted File Preview Module
 * 
 * Provides utilities for fetching, decrypting, and preparing encrypted OSS files for preview.
 * This module abstracts the complexity of authorization, proxying, and client-side decryption.
 * 
 * Usage:
 * ```typescript
 * import { fetchAndDecryptFile, isEncryptedFile } from '../utils/previewEncryptedFile';
 * 
 * if (isEncryptedFile(fileData)) {
 *   const blobUrl = await fetchAndDecryptFile(fileData, 'application/pdf');
 *   // Use blobUrl in <iframe src={blobUrl} />
 * }
 * ```
 */

import { decryptFile, createDecryptedObjectURL, revokeObjectURL } from './fileEncryption';

const parseJsonString = (value: string): any | null => {
    const text = String(value || '').trim();
    if (!text.startsWith('{') || !text.endsWith('}')) return null;
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};

/**
 * Helper to safely extract file path from various data structures
 */
export const getFilePath = (data: any): string => {
    if (!data) return '';
    if (typeof data === 'string') {
        const parsed = parseJsonString(data);
        if (parsed && typeof parsed === 'object') return getFilePath(parsed);
        return data;
    }
    if (typeof data === 'object') {
        return data.filePath || data.url || data.ossUrl || '';
    }
    return '';
};

/**
 * Check if a file is encrypted based on metadata or file extension
 */
export const isEncryptedFile = (data: any): boolean => {
    if (typeof data === 'string') {
        const parsed = parseJsonString(data);
        if (parsed && typeof parsed === 'object') return isEncryptedFile(parsed);
    }
    const path = getFilePath(data);
    const lowerPath = path.toLowerCase();

    // Check property first (if available from DB)
    if (data && typeof data === 'object' && data.encrypted === true) {
        return true;
    }

    // Fallback to extension check
    return lowerPath.endsWith('.encrypted');
};

/**
 * Helper to determine if file is PDF
 * Handles both regular and encrypted files (checks original filename if encrypted)
 */
export const isPdfFile = (data: any): boolean => {
    if (typeof data === 'string') {
        const parsed = parseJsonString(data);
        if (parsed && typeof parsed === 'object') return isPdfFile(parsed);
    }
    // For encrypted files, check the original filename
    if (data?.encrypted && data?.originalFileName) {
        return data.originalFileName.toLowerCase().endsWith('.pdf');
    }

    const path = getFilePath(data);
    if (!path) return false;

    // Strip .encrypted extension if present, then check for .pdf
    const cleanPath = path.toLowerCase().replace('.encrypted', '');
    return cleanPath.endsWith('.pdf');
};

/**
 * Helper to determine if file is image
 * Handles both regular and encrypted files
 */
export const isImageFile = (data: any): boolean => {
    if (typeof data === 'string') {
        const parsed = parseJsonString(data);
        if (parsed && typeof parsed === 'object') return isImageFile(parsed);
    }
    // For encrypted files, check the original filename
    if (data?.encrypted && data?.originalFileName) {
        const lowerName = data.originalFileName.toLowerCase();
        return lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg') ||
            lowerName.endsWith('.png') || lowerName.endsWith('.gif') ||
            lowerName.endsWith('.webp');
    }

    const path = getFilePath(data);
    if (!path) return false;

    // Strip .encrypted extension if present, then check for image extensions
    const cleanPath = path.toLowerCase().replace('.encrypted', '');
    return cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg') ||
        cleanPath.endsWith('.png') || cleanPath.endsWith('.gif') ||
        cleanPath.endsWith('.webp');
};

/**
 * Helper to determine if file is text-based
 * Handles both regular and encrypted files
 */
export const isTextFile = (data: any): boolean => {
    if (typeof data === 'string') {
        const parsed = parseJsonString(data);
        if (parsed && typeof parsed === 'object') return isTextFile(parsed);
    }
    // For encrypted files, check the original filename
    if (data?.encrypted && data?.originalFileName) {
        const lowerName = data.originalFileName.toLowerCase();
        return lowerName.endsWith('.txt') || lowerName.endsWith('.md') ||
            lowerName.endsWith('.json') || lowerName.endsWith('.xml') ||
            lowerName.endsWith('.log') || lowerName.endsWith('.csv') ||
            lowerName.endsWith('.yml') || lowerName.endsWith('.yaml') ||
            lowerName.endsWith('.ini') || lowerName.endsWith('.conf') ||
            lowerName.endsWith('.key') || lowerName.endsWith('.lic') ||
            lowerName.endsWith('.license');
    }

    const path = getFilePath(data);
    if (!path) return false;

    // Strip .encrypted extension if present, then check for text extensions
    const cleanPath = path.toLowerCase().replace('.encrypted', '');
    return cleanPath.endsWith('.txt') || cleanPath.endsWith('.md') ||
        cleanPath.endsWith('.json') || cleanPath.endsWith('.xml') ||
        cleanPath.endsWith('.log') || cleanPath.endsWith('.csv') ||
        cleanPath.endsWith('.yml') || cleanPath.endsWith('.yaml') ||
        cleanPath.endsWith('.ini') || cleanPath.endsWith('.conf') ||
        cleanPath.endsWith('.key') || cleanPath.endsWith('.lic') ||
        cleanPath.endsWith('.license');
};

/**
 * Helper to extract filename from URL or file object
 */
export const getFileName = (data: any): string => {
    if (!data) return '';
    if (typeof data === 'string') {
        const parsed = parseJsonString(data);
        if (parsed && typeof parsed === 'object') return getFileName(parsed);
    }

    // For encrypted files, use the original filename
    if (data?.encrypted && data?.originalFileName) {
        return data.originalFileName;
    }

    // For file objects with fileName property
    if (typeof data === 'object' && data.fileName) {
        return data.fileName;
    }

    // Extract filename from URL string
    const path = getFilePath(data);
    if (!path) return '';

    // Get the last part after the last slash
    const parts = path.split('/');
    let filename = parts[parts.length - 1];

    // Remove .encrypted extension if present
    if (filename.endsWith('.encrypted')) {
        filename = filename.replace('.encrypted', '');
    }

    return filename;
};

/**
 * Construct the OSS Proxy URL for secure access
 */
export const getOssProxyUrl = (path: string): string => {
    if (!path) return '';
    if (path.startsWith('/api')) {
        return path;
    }

    if (path.startsWith('http')) {
        try {
            const parsed = new URL(path);
            // For OSS-style URLs, always route through backend proxy to avoid direct-read permission issues.
            if (parsed.hostname.includes('aliyuncs.com')) {
                const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
                return `/api/oss/proxy?key=${encodeURIComponent(key)}`;
            }
            return path;
        } catch {
            return path;
        }
    }

    return `/api/oss/proxy?key=${encodeURIComponent(path)}`;
};

/**
 * Same-origin URL for iframe / img preview: routes through OSS proxy with `stream=1` so the
 * server streams with `Content-Disposition: inline`. Direct OSS signed URLs often use
 * `attachment`, which triggers download instead of inline display.
 */
export const buildInlineOssPreviewUrl = (pathOrUrl: string, displayFileName?: string): string => {
    const proxied = getOssProxyUrl(pathOrUrl);
    if (!proxied.startsWith('/api/oss/proxy')) {
        return proxied;
    }
    if (typeof window === 'undefined' || !window.location?.origin) {
        const sep = proxied.includes('?') ? '&' : '?';
        let s = proxied.includes('stream=') ? proxied : `${proxied}${sep}stream=1`;
        if (displayFileName?.trim()) {
            s += `${s.includes('?') ? '&' : '?'}name=${encodeURIComponent(displayFileName.trim())}`;
        }
        return s;
    }
    const u = new URL(proxied, window.location.origin);
    u.searchParams.set('stream', '1');
    if (displayFileName?.trim()) {
        u.searchParams.set('name', displayFileName.trim());
    }
    return `${u.pathname}${u.search}`;
};

/**
 * Fetch and decrypt an encrypted file from OSS
 * 
 * @param fileData - File path string or file object
 * @param mimeType - Target MIME type after decryption (default: application/pdf)
 * @returns Promise resolving to a Blob URL
 */
export const fetchAndDecryptFile = async (
    fileData: any,
    mimeType: string = 'application/pdf'
): Promise<string> => {
    const filePath = getFilePath(fileData);
    const proxyUrl = getOssProxyUrl(filePath);
    const sep = proxyUrl.includes('?') ? '&' : '?';
    const fetchUrl = `${proxyUrl}${sep}stream=1`;

    try {
        console.log('[previewEncryptedFile] Fetching from:', fetchUrl);
        const response = await fetch(fetchUrl);

        if (!response.ok) {
            throw new Error(`Failed to fetch file: ${response.status} ${response.statusText}`);
        }

        const encryptedBlob = await response.blob();
        console.log('[previewEncryptedFile] Encrypted blob size:', encryptedBlob.size);

        // Decrypt
        const decryptedBlob = await decryptFile(encryptedBlob, mimeType);
        console.log('[previewEncryptedFile] Decrypted blob size:', decryptedBlob.size);

        // Create URL
        return createDecryptedObjectURL(decryptedBlob);
    } catch (error) {
        console.error('[previewEncryptedFile] Decryption failed:', error);
        throw error;
    }
};

/**
 * Clean up decrypted resources
 * Re-exporting for convenience
 */
export { revokeObjectURL };
