/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_ENCRYPTION_KEY?: string;
    /** Same value as `server/constants/automationApiSecret.js`; embedded in Params.md / Open Cursor curl for copy-paste. */
    readonly VITE_AUTOMATION_API_SECRET?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
