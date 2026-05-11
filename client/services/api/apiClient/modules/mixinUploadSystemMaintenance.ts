 
import {
  AsyncJob
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
import { STORAGE_QUOTA_EXCEEDED_CODE } from '../../../../utils/storageQuotaUpload';
export function mixinUploadSystemMaintenance<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Upload
    async uploadFile(
      file: File,
      folder: string = 'invoices',
      options?: { extractTextAsync?: boolean; storagePath?: string }
    ): Promise<any> {
      const isDemo = localStorage.getItem('dsphere_demo_mode') === 'true';
      if (isDemo || this.useMock) {
        await delay(1000);
        return {
          url: `https://mock-storage.com/${folder}/${file.name}`,
          filePath: `${folder}/${file.name}`,
          ossUrl: `https://mock-storage.com/${folder}/${file.name}`,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type,
          md5: 'mock-md5-hash'
        };
      }

      const formData = new FormData();
      formData.append('folder', folder);
      formData.append('file', file);
      if (options?.storagePath) {
        formData.append('storagePath', options.storagePath);
      }

      const headers = this.getHeaders();
      delete headers['Content-Type'];

      try {
        const query = options?.extractTextAsync ? '?extractTextAsync=true' : '';
        const response = await apiFetch(`${API_BASE_URL}/upload${query}`, {
          method: 'POST',
          headers: headers,
          body: formData,

        });

        const rawText = await response.text();
        let json: any = {};
        try {
          json = rawText ? JSON.parse(rawText) : {};
        } catch {
          json = {};
        }

        if (!response.ok) {
          const errorMessage = json?.details
            ? String(json.details)
            : json?.error
              ? String(json.error)
              : rawText || 'Upload failed';
          const err = new Error(errorMessage) as Error & { code?: string };
          if (json?.code === STORAGE_QUOTA_EXCEEDED_CODE) {
            err.code = STORAGE_QUOTA_EXCEEDED_CODE;
          }
          throw err;
        }
        return json; // Return full response object with filePath, ossUrl, md5, etc.
      } catch (e) {
        console.error('File upload failed', e);
        throw e;
      }
    }

    async getUploadAsyncJobStatus(jobId: string): Promise<AsyncJob<any>> {
      return this.request(`/upload/jobs/${jobId}`);
    }

    async uploadAndParseInvoice(file: File): Promise<{ url: string, parsed?: any, md5?: string }> {
      const isDemo = localStorage.getItem('dsphere_demo_mode') === 'true';
      if (isDemo || this.useMock) {
        await delay(1000);
        return { url: `https://mock-storage.com/invoices/${file.name}` };
      }

      const formData = new FormData();
      formData.append('folder', 'invoices');
      formData.append('file', file);

      const headers = this.getHeaders();
      delete headers['Content-Type'];

      // API endpoint now supports parseInvoice=true
      const response = await apiFetch(`${API_BASE_URL}/upload?parseInvoice=true`, {
        method: 'POST',
        headers,
        body: formData,
      });

      const rawText = await response.text();
      let json: any = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = {};
      }
      if (!response.ok) {
        const msg = json?.error ? String(json.error) : rawText || 'Upload failed';
        const err = new Error(msg) as Error & { code?: string };
        if (json?.code === STORAGE_QUOTA_EXCEEDED_CODE) err.code = STORAGE_QUOTA_EXCEEDED_CODE;
        throw err;
      }
      return json;
    }

    async parseInvoice(fileUrl: string, fileName: string, fileType: string): Promise<any> {
      const isDemo = localStorage.getItem('dsphere_demo_mode') === 'true';
      if (isDemo || this.useMock) {
        await delay(2000);
        return {
          amount: 1234.56,
          date: new Date().toISOString().slice(0, 10),
          seller: 'Demo Seller Inc.',
          invoiceNumber: 'INV-2023-001',
          city: 'Shanghai'
        };
      }

      const normalizedType = String(fileType || '').toLowerCase();
      const normalizedName = String(fileName || '').toLowerCase();
      const isImage = normalizedType.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(normalizedName);
      const endpoint = isImage ? '/parse-invoice-image' : '/parse-invoice-text';

      const response = await apiFetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ fileUrl, fileName, fileType })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to parse invoice');
      }

      return await response.json();
    }

    // System Data Maintenance
    async exportSystemData(email: string, code: string): Promise<void> {
      // Pass authentication params in query
      const response = await apiFetch(`${API_BASE_URL}/settings/export?email=${encodeURIComponent(email)}&code=${encodeURIComponent(code)}`, {
        headers: this.getHeaders()
      });

      if (response.status === 401) {
        throw new Error('Invalid or expired verification code');
      }
      if (!response.ok) throw new Error('Failed to export system data');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dsphere_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    }

    async importSystemData(data: any, email: string, code: string): Promise<any> {
      return this.request(`/settings/import?email=${encodeURIComponent(email)}&code=${encodeURIComponent(code)}`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }
  };
}
