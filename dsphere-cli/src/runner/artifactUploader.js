import fs from 'fs';
import path from 'path';
import { config } from '../config.js';

export class ArtifactUploader {
    constructor(apiClient) {
        this.api = apiClient;
    }

    async uploadLog(runId, logPath) {
        const stats = await fs.promises.stat(logPath);
        let upload;
        try {
            upload = await this.api.uploadFileStreaming(logPath, 'qa-runner-logs');
        } catch (e) {
            if (e && e.code === 'file_too_large') {
                console.warn(
                    `[ArtifactUploader] skipped log upload (max ${config.maxArtifactUploadBytes} bytes): ${logPath}`
                );
                return null;
            }
            throw e;
        }
        return this.api.addRunArtifact(runId, {
            artifactType: 'log',
            fileName: path.basename(logPath),
            filePath: String(upload?.filePath || ''),
            fileUrl: String(upload?.ossUrl || upload?.url || ''),
            sizeBytes: stats.size
        });
    }

    async uploadExecutionArtifacts(runId, artifacts = []) {
        const results = [];
        for (const artifact of artifacts) {
            if (!artifact?.path || !artifact?.type) continue;
            const stats = await fs.promises.stat(artifact.path);
            let upload;
            try {
                upload = await this.api.uploadFileStreaming(artifact.path, 'qa-runner-artifacts');
            } catch (e) {
                if (e && e.code === 'file_too_large') {
                    console.warn(
                        `[ArtifactUploader] skipped artifact upload (max ${config.maxArtifactUploadBytes} bytes): `
                        + `${artifact.path}`
                    );
                    continue;
                }
                throw e;
            }
            const saved = await this.api.addRunArtifact(runId, {
                artifactType: artifact.type,
                fileName: path.basename(artifact.path),
                filePath: String(upload?.filePath || ''),
                fileUrl: String(upload?.ossUrl || upload?.url || ''),
                sizeBytes: stats.size
            });
            results.push(saved);
        }
        return results;
    }
}
