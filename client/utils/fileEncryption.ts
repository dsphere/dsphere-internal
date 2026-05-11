/**
 * AES-256-GCM file encryption/decryption using the Web Crypto API.
 *
 * Encrypted blob format: [12-byte IV][ciphertext + GCM auth tag]
 * The AES key is fetched once from the server and cached for the session.
 */

let _cachedKeyHex: string | null = null;

async function fetchKeyHex(): Promise<string> {
    if (_cachedKeyHex) return _cachedKeyHex;
    const res = await fetch('/api/config/encryption-key', { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch encryption key');
    const data = await res.json();
    _cachedKeyHex = data.key as string;
    return _cachedKeyHex;
}

function hexToBytes(hex: string): Uint8Array {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    }
    return bytes;
}

async function importKey(keyHex: string): Promise<CryptoKey> {
    const rawKey = hexToBytes(keyHex);
    return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptFile(file: File | Blob): Promise<Blob> {
    const keyHex = await fetchKeyHex();
    const key = await importKey(keyHex);

    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = await (file as Blob).arrayBuffer();

    const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        plaintext
    );

    const result = new Uint8Array(iv.length + ciphertext.byteLength);
    result.set(iv, 0);
    result.set(new Uint8Array(ciphertext), iv.length);

    return new Blob([result], { type: 'application/octet-stream' });
}

export async function decryptFile(encryptedBlob: Blob, mimeType: string = 'application/octet-stream'): Promise<Blob> {
    const keyHex = await fetchKeyHex();
    const key = await importKey(keyHex);

    const buffer = await encryptedBlob.arrayBuffer();
    const data = new Uint8Array(buffer);

    const iv = data.slice(0, 12);
    const ciphertext = data.slice(12);

    const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        ciphertext
    );

    return new Blob([plaintext], { type: mimeType });
}

export function createDecryptedObjectURL(blob: Blob): string {
    return URL.createObjectURL(blob);
}

export function revokeObjectURL(url: string): void {
    URL.revokeObjectURL(url);
}
