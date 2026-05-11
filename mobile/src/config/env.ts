import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra || {}) as { apiBaseUrl?: string };

export const API_BASE_URL = String(extra.apiBaseUrl || 'http://localhost:8443/api').replace(/\/+$/, '');
