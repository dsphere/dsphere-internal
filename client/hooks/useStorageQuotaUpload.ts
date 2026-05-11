import { useCallback, useState } from 'react';
import { api } from '../services/api';
import {
    batchWouldExceedQuota,
    isStorageQuotaExceededPayload,
    type SubscriptionQuotaPayload,
} from '../utils/storageQuotaUpload';

/**
 * Preflight (GET /api/subscription) + UI gate for storage quota on /api/upload flows.
 */
export function useStorageQuotaUpload() {
    const [quotaDialogOpen, setQuotaDialogOpen] = useState(false);

    const openQuotaDialog = useCallback(() => {
        setQuotaDialogOpen(true);
    }, []);

    /** Returns false if the batch would exceed quota (dialog already opened). */
    const preflightFileSizes = useCallback(async (sizes: number[]) => {
        try {
            const sub = await api.getSubscription();
            const q = sub?.storage?.quota as SubscriptionQuotaPayload | undefined;
            let pending = 0;
            for (const size of sizes) {
                if (batchWouldExceedQuota(q, pending, size)) {
                    setQuotaDialogOpen(true);
                    return false;
                }
                pending += Math.max(0, Math.floor(size));
            }
            return true;
        } catch {
            // Fail-open on subscription fetch errors; server still enforces.
            return true;
        }
    }, []);

    const preflightFiles = useCallback(
        async (files: File[] | FileList) => {
            const list = Array.from(files);
            return preflightFileSizes(list.map((f) => f.size));
        },
        [preflightFileSizes]
    );

    /** Parse JSON body from a failed upload response; opens quota dialog when applicable. Returns true if handled. */
    const handleUploadErrorBody = useCallback(
        (body: unknown) => {
            if (isStorageQuotaExceededPayload(body)) {
                setQuotaDialogOpen(true);
                return true;
            }
            return false;
        },
        []
    );

    const closeQuotaDialog = useCallback(() => setQuotaDialogOpen(false), []);

    return {
        quotaDialogOpen,
        setQuotaDialogOpen,
        openQuotaDialog,
        closeQuotaDialog,
        preflightFiles,
        preflightFileSizes,
        handleUploadErrorBody,
    };
}
