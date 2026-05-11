/**
 * LLM Gateway API client (tenant-level)
 * Endpoints at /api/llm-gateway/model-capabilities/*
 */

const API_BASE = '/api/llm-gateway';

export interface ModelCapabilities {
  id?: number;
  provider: string;
  model_name: string;
  context_window_tokens?: number | null;
  max_input_tokens?: number | null;
  max_output_tokens?: number | null;
  max_thinking_tokens?: number | null;
  tpm?: number | null;
  rpm?: number | null;
  max_context_turns?: number | null;
  supports_temperature_zero?: boolean | null;
  requires_max_tokens?: boolean | null;
  supports_multiple_system_msgs?: boolean | null;
  model_name_normalization?: string | null;
  supports_tools?: string | null;
  requires_tools_fallback?: boolean | null;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const response = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    ...options,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
    throw new Error(error.message || error.error || `Request failed: ${response.status}`);
  }
  return response.json();
}

export const llmGatewayService = {
  /**
   * List all model capabilities
   */
  async listModelCapabilities(): Promise<{ code: 0; data: ModelCapabilities[] }> {
    return request<{ code: 0; data: ModelCapabilities[] }>('/model-capabilities');
  },

  /**
   * Get model capabilities by provider
   */
  async getModelCapabilitiesByProvider(provider: string): Promise<{ code: 0; data: ModelCapabilities[] }> {
    return request<{ code: 0; data: ModelCapabilities[] }>(`/model-capabilities/${encodeURIComponent(provider)}`);
  },

  /**
   * Get effective capabilities for a specific model
   */
  async getEffectiveCapabilities(provider: string, modelName: string): Promise<{
    code: 0;
    data: { provider: string; modelName: string; capabilities: ModelCapabilities };
  }> {
    return request(`/model-capabilities/effective/${encodeURIComponent(provider)}/${encodeURIComponent(modelName)}`);
  },

  /**
   * Save (create or update) model capabilities
   */
  async saveModelCapabilities(data: Partial<ModelCapabilities>): Promise<{ code: 0; message: string }> {
    return request<{ code: 0; message: string }>('/model-capabilities', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Delete model capabilities
   */
  async deleteModelCapabilities(provider: string, modelName: string): Promise<{ code: 0; message: string }> {
    return request<{ code: 0; message: string }>(
      `/model-capabilities/${encodeURIComponent(provider)}/${encodeURIComponent(modelName)}`,
      { method: 'DELETE' }
    );
  },

  /**
   * Invalidate model capabilities cache
   */
  async invalidateCache(): Promise<{ code: 0; message: string }> {
    return request<{ code: 0; message: string }>('/model-capabilities/invalidate-cache', {
      method: 'POST',
    });
  },
};

export default llmGatewayService;
