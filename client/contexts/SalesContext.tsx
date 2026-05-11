import React, { createContext, useContext, useMemo, useState, ReactNode } from 'react';
import { Customer, Order, Quote } from '../types';
import { api } from '../services/api';

interface SalesContextType {
  customers: Customer[];
  ordersCache: Order[];
  quotesCache: Quote[];
  setCustomersCache: (items: Customer[]) => void;
  setOrdersCache: (items: Order[]) => void;
  setQuotesCache: (items: Quote[]) => void;
  refreshCustomers: () => Promise<Customer[]>;
  refreshOrders: () => Promise<Order[]>;
  refreshQuotes: () => Promise<Quote[]>;
  invalidateAll: () => void;
}

const SalesContext = createContext<SalesContextType | undefined>(undefined);

export const useSalesContext = () => {
  const context = useContext(SalesContext);
  if (!context) {
    throw new Error('useSalesContext must be used inside SalesProvider');
  }
  return context;
};

interface SalesProviderProps {
  children: ReactNode;
  className?: string;
}

export const SalesProvider: React.FC<SalesProviderProps> = ({ children, className }) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [ordersCache, setOrdersCache] = useState<Order[]>([]);
  const [quotesCache, setQuotesCache] = useState<Quote[]>([]);

  const refreshCustomers = async () => {
    const next = await api.getCustomers();
    setCustomers(next);
    return next;
  };

  const refreshOrders = async () => {
    const result = await api.getOrders();
    const next = Array.isArray(result) ? result : result.data;
    setOrdersCache(next);
    return next;
  };

  const refreshQuotes = async () => {
    const result = await api.getQuotes();
    const next = Array.isArray(result) ? result : result.data;
    setQuotesCache(next);
    return next;
  };

  const invalidateAll = () => {
    setOrdersCache([]);
    setQuotesCache([]);
  };

  const value = useMemo<SalesContextType>(() => ({
    customers,
    ordersCache,
    quotesCache,
    setCustomersCache: setCustomers,
    setOrdersCache,
    setQuotesCache,
    refreshCustomers,
    refreshOrders,
    refreshQuotes,
    invalidateAll
  }), [customers, ordersCache, quotesCache]);

  return (
    <SalesContext.Provider value={value} className={className}>
      {children}
    </SalesContext.Provider>
  );
};

