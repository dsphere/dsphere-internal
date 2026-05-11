/**
 * Encrypted File Upload Module
 * 
 * Provides a reusable utility for encrypting files and uploading them to private OSS bucket.
 * This module handles the complete workflow: encryption → upload → metadata return
 * 
 * Usage:
 * ```typescript
 * import { uploadEncryptedFile } from '../utils/uploadEncryptedFile';
 * 
 * const result = await uploadEncryptedFile(file, 'orders/contracts');
 * // result contains: { filePath, fileName, fileSize, originalFileName, originalFileType, encrypted: true }
 * ```
 */

import { encryptFile } from './fileEncryption';
import { api } from '../services/api';

export interface EncryptedFileUploadResult {
    /** OSS file path (relative key) */
    filePath: string;
    /** Encrypted filename on OSS */
    fileName: string;
    /** File size in bytes */
    fileSize: number;
    /** Original filename before encryption */
    originalFileName: string;
    /** Original MIME type before encryption */
    originalFileType: string;
    /** Flag indicating this is an encrypted file */
    encrypted: true;
    /** Full OSS URL (if available) */
    url?: string;
    /** OSS URL without signature (if available) */
    ossUrl?: string;
}

export interface UploadEncryptedFileOptions {
    /** Optional callback for upload progress */
    onProgress?: (progress: number) => void;
    /** Optional callback when upload starts */
    onStart?: () => void;
    /** Optional callback when upload completes */
    onComplete?: (result: EncryptedFileUploadResult) => void;
    /** Optional callback when upload fails */
    onError?: (error: Error) => void;
}

/**
 * Encrypt a file and upload it to private OSS bucket
 * 
 * @param file - The file to encrypt and upload
 * @param folder - OSS folder path (e.g., 'orders/contracts', 'orders/invoices')
 * @param options - Optional callbacks for progress tracking
 * @returns Upload result with file metadata
 * 
 * @example
 * ```typescript
 * const handleUpload = async (file: File) => {
 *   try {
 *     const result = await uploadEncryptedFile(file, 'orders/contracts', {
 *       onStart: () => setUploading(true),
 *       onComplete: (result) => {
 *         console.log('Upload complete:', result);
 *         setFormData(prev => ({ ...prev, contractUrl: result }));
 *       },
 *       onError: (error) => showNotification(error.message, 'error')
 *     });
 *   } catch (error) {
 *     console.error('Upload failed:', error);
 *   }
 * };
 * ```
 */
export const uploadEncryptedFile = async (
    file: File,
    folder: string,
    options?: UploadEncryptedFileOptions
): Promise<EncryptedFileUploadResult> => {
    try {
        // Notify start
        options?.onStart?.();

        // Step 1: Encrypt the file
        console.log('[uploadEncryptedFile] Encrypting file:', file.name);
        const encryptedBlob = await encryptFile(file);

        // Step 2: Create encrypted file with .encrypted extension
        const encryptedFile = new File(
            [encryptedBlob],
            `${file.name}.encrypted`,
            { type: 'application/octet-stream' }
        );

        console.log('[uploadEncryptedFile] Uploading encrypted file to folder:', folder);

        // Step 3: Upload to OSS
        const uploadResponse = await api.uploadFile(encryptedFile, folder);

        // Step 4: Prepare result with metadata
        const result: EncryptedFileUploadResult = {
            ...uploadResponse,
            originalFileName: file.name,
            originalFileType: file.type,
            encrypted: true
        };

        console.log('[uploadEncryptedFile] Upload complete:', result);

        // Notify completion
        options?.onComplete?.(result);

        return result;
    } catch (error) {
        console.error('[uploadEncryptedFile] Upload failed:', error);
        const uploadError = error instanceof Error ? error : new Error('Failed to upload encrypted file');
        options?.onError?.(uploadError);
        throw uploadError;
    }
};

/**
 * Upload multiple encrypted files in parallel
 * 
 * @param files - Array of files to encrypt and upload
 * @param folder - OSS folder path
 * @param options - Optional callbacks for progress tracking
 * @returns Array of upload results
 * 
 * @example
 * ```typescript
 * const results = await uploadEncryptedFiles(fileList, 'orders/invoices', {
 *   onProgress: (progress) => setProgress(progress)
 * });
 * ```
 */
export const uploadEncryptedFiles = async (
    files: File[],
    folder: string,
    options?: UploadEncryptedFileOptions
): Promise<EncryptedFileUploadResult[]> => {
    const total = files.length;
    let completed = 0;

    const uploadPromises = files.map(async (file) => {
        const result = await uploadEncryptedFile(file, folder);
        completed++;
        options?.onProgress?.(Math.round((completed / total) * 100));
        return result;
    });

    return Promise.all(uploadPromises);
};
