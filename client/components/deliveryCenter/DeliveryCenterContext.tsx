import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { ProductLine } from '../../types';

interface DeliveryCenterContextValue {
  selectedProductLineId: string | null;
  setSelectedProductLineId: (id: string | null) => void;
  productLines: ProductLine[];
  loading: boolean;
  defaultProductLineId: string | null;
  setDefaultProductLineId: (id: string | null) => Promise<void>;
}

const DeliveryCenterContext = createContext<DeliveryCenterContextValue | null>(null);

export function DeliveryCenterProvider({ children }: { children: React.ReactNode }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [defaultProductLineId, setDefaultProductLineIdState] = useState<string | null>(null);

  const urlProductLineId = searchParams.get('productLineId');

  // Effective selected ID: URL takes precedence, otherwise fall back to default
  const selectedProductLineId = urlProductLineId || defaultProductLineId;

  // Load product lines on mount
  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const lines = await api.getProductLines();
        if (!ignore) {
          setProductLines(lines || []);
        }
      } catch (e) {
        console.error('Failed to load product lines', e);
        if (!ignore) {
          setProductLines([]);
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    }
    load();
    return () => { ignore = true; };
  }, []);

  // Load default product line from settings (always load for star icon comparison)
  useEffect(() => {
    let ignore = false;
    async function loadDefault() {
      try {
        const settings = await api.getSystemSettings();
        if (!ignore && settings?.default_product_line_id) {
          setDefaultProductLineIdState(settings.default_product_line_id);
        }
      } catch (e) {
        // Silently ignore settings load errors
      }
    }
    loadDefault();
    return () => { ignore = true; };
  }, []);

  const setSelectedProductLineId = useCallback((id: string | null) => {
    if (id) {
      setSearchParams({ productLineId: id });
    } else {
      setSearchParams({});
    }
  }, [setSearchParams]);

  const setDefaultProductLineId = useCallback(async (id: string | null) => {
    try {
      await api.saveSettings({ default_product_line_id: id || '' });
      setDefaultProductLineIdState(id);
    } catch (e) {
      console.error('Failed to save default product line:', e);
      throw e;
    }
  }, []);

  return (
    <DeliveryCenterContext.Provider value={{
      selectedProductLineId,
      setSelectedProductLineId,
      productLines,
      loading,
      defaultProductLineId,
      setDefaultProductLineId,
    }}>
      {children}
    </DeliveryCenterContext.Provider>
  );
}

export function useDeliveryCenter() {
  const ctx = useContext(DeliveryCenterContext);
  if (!ctx) {
    throw new Error('useDeliveryCenter must be used within DeliveryCenterProvider');
  }
  return ctx;
}
