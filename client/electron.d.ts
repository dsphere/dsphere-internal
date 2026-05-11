export {};

declare global {
  interface Window {
    desktopRunner?: {
      start: () => Promise<any>;
      stop: () => Promise<any>;
      status: () => Promise<any>;
      config: () => Promise<any>;
    };
    rdtaskJobs?: {
      listJobs: () => Promise<any>;
      moveJob: (payload: { filePath: string; toBucket: 'queue' | 'claimed' | 'invalid' | 'completed' }) => Promise<any>;
      deleteJob: (payload: { filePath: string }) => Promise<any>;
      createJob: (payload: any) => Promise<any>;
      updateJobFields: (payload: { filePath: string; title?: string; description?: string }) => Promise<any>;
      buildPrompt: (payload: { filePath: string; userId?: string }) => Promise<{ prompt: string; filePath: string; taskId: string | null; taskTitle: string | null }>;
      startInCursor: (payload: {
        filePath: string;
        cursorCommand?: string;
        userId?: string;
        overridePrompt?: string;
        /** Prefer reusing / focusing an existing Cursor window on the workspace (default true). Passed to desktop runner / dsphere-cli. */
        reuseWindow?: boolean;
        focusExisting?: boolean;
      }) => Promise<any>;
      listConversationArchives: (payload: { taskId?: string; title?: string; fileName?: string; filePath?: string }) => Promise<Array<{ id: string; path: string; matchedOn?: string[]; userPrompt?: string; summary?: string }>>;
      readConversationArchive: (payload: { archivePath: string }) => Promise<{ archivePath: string; folderName: string; promptText?: string; summaryText?: string; files: Array<{ relativePath: string; fileName: string; mimeType: string; contentBase64: string }> }>;
      scanProjectRules: (payload: { projectPath: string; projectName?: string; productLine?: string }) => Promise<{
        projectName: string;
        productLine: string;
        projectPath: string;
        generatedAt: string;
        summary: {
          scannedFiles: number;
          scannedSourceFileCount: number;
          scannedRuleFileCount: number;
          detectedUiComponentCount: number;
          synthesizedRuleCount: number;
        };
        generatedRules: Array<{ id: string; title: string; instruction: string; scope: string; severity: string; confidence: number; evidence: string[]; tags: string[]; source: string }>;
        uiComponents: Array<{ id: string; name: string; scope: string; paths: string[]; declarationCount: number; jsxTagHits: number }>;
        evidence: Array<{ path: string; sizeBytes: number; scope: string; kind: string; preview: string }>;
      }>;
    };
    desktopShell?: {
      openPath: (payload: { path: string }) => Promise<{ ok: boolean; message?: string | null }>;
    };
  }
}
