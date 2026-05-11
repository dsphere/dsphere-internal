import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';

export type SelectableAgent = 'claude_code' | 'cursor';

export interface SelectableModel {
  id: string;
  provider: string;
  model_name: string;
  is_active: boolean;
  endpoints: Array<{ dialect: string; base_url: string; is_default?: boolean }>;
  compatible: boolean;
  incompatible_reason: string | null;
}

export interface SelectableModelsResponse {
  agent: string;
  required_dialect: string;
  items: SelectableModel[];
}

export const useSelectableModels = (agent: SelectableAgent) =>
  useQuery<SelectableModelsResponse>({
    queryKey: ['agenticorchestrator', 'selectableModels', agent],
    queryFn: () => api.getSelectableAiModels(agent),
    staleTime: 30_000,
    retry: 1,
  });
