import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';

export type ClaudeRunnerCredentialState = 'ok' | 'missing' | 'inactive' | 'no-key';

export interface ClaudeRunnerCredentialStatus {
  state: ClaudeRunnerCredentialState;
  matched?: {
    provider: string;
    modelName: string;
    isActive: boolean;
    hasKey: boolean;
  };
}

const MODULE_KEY = 'dsphere_cli_runner_credential';

/**
 * Whether the CLI runner has a usable Claude credential wired through it.
 *
 * Mirrors the server-side selectClaudeRunnerCredential() lookup: reads the
 * module-assignment system_settings row for 'dsphere_cli_runner_credential'
 * (shape: `provider::modelName`), then cross-references /api/ai-config rows
 * to tell whether that chosen row is active and has an api_key stored.
 *
 * Used by NewTaskDialog (pre-submit gate) and TaskDetailPanel (post-failure
 * hint) so the user sees exactly what to fix — and where — without having
 * to read runner stdout.
 */
export const useClaudeRunnerCredentialStatus = () =>
  useQuery<ClaudeRunnerCredentialStatus>({
    queryKey: ['claudeRunnerCredentialStatus'],
    queryFn: async () => {
      const [assignments, rows] = await Promise.all([
        api.getModuleAssignments(),
        api.getAiConfigs(),
      ]);

      const raw = String(assignments?.assignments?.[MODULE_KEY] ?? '').trim();
      if (!raw) return { state: 'missing' };

      const idx = raw.indexOf('::');
      if (idx < 0) return { state: 'missing' };
      const provider = raw.slice(0, idx).trim().toLowerCase();
      const modelName = raw.slice(idx + 2).trim();
      if (!provider || !modelName) return { state: 'missing' };

      const match = (Array.isArray(rows) ? rows : []).find(
        (r) => String(r?.provider || '').trim().toLowerCase() === provider
          && String(r?.modelName || r?.model_name || '').trim() === modelName,
      );
      if (!match) return { state: 'missing' };

      const matched = {
        provider,
        modelName,
        isActive: Boolean(match.isActive ?? match.is_active),
        hasKey: Boolean(match.hasKey ?? match.has_key),
      };

      if (!matched.isActive) return { state: 'inactive', matched };
      if (!matched.hasKey) return { state: 'no-key', matched };
      return { state: 'ok', matched };
    },
    staleTime: 30_000,
    retry: 1,
  });
