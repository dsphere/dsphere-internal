
import React, { createContext, useState, useCallback, ReactNode } from 'react';
import { X, CheckCircle, AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { resolveLoadFailureMessage } from '../utils/apiErrorLocale';

export type NotificationType = 'success' | 'error' | 'warning' | 'info';

interface Notification {
  id: string;
  type: NotificationType;
  message: string;
}

interface NotificationContextType {
  showNotification: (message: string, type?: NotificationType, duration?: number) => void;
  /** Error toast: 403 / permission → unified 权限不足; otherwise `Error.message` or fallback. */
  showApiError: (error: unknown, fallbackMessage: string, duration?: number) => void;
}

export const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const removeNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const showNotification = useCallback((message: string, type: NotificationType = 'success', duration = 4000) => {
    const id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
    setNotifications((prev) => [...prev, { id, type, message }]);

    setTimeout(() => {
      removeNotification(id);
    }, duration);
  }, [removeNotification]);

  const showApiError = useCallback(
    (error: unknown, fallbackMessage: string, duration = 4000) => {
      showNotification(resolveLoadFailureMessage(error, fallbackMessage), 'error', duration);
    },
    [showNotification]
  );

  // Listen for custom notification events from polling
  React.useEffect(() => {
    const handleNotificationEvent = (event: any) => {
      const { message, type, duration } = event.detail;
      showNotification(message, type, duration);
    };

    window.addEventListener('show-notification', handleNotificationEvent);
    return () => window.removeEventListener('show-notification', handleNotificationEvent);
  }, [showNotification]);

  return (
    <NotificationContext.Provider value={{ showNotification, showApiError }}>
      {children}
      <div className="fixed top-6 right-6 z-[70] flex flex-col gap-3 pointer-events-none">
        {notifications.map((notification) => (
          <div
            key={notification.id}
            className={`
              pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-lg shadow-lg border transition-all animate-slide-in-right min-w-[320px] max-w-md bg-white
              ${notification.type === 'success' ? 'border-l-4 border-l-green-500 border-gray-100' : ''}
              ${notification.type === 'error' ? 'border-l-4 border-l-red-500 border-gray-100' : ''}
              ${notification.type === 'warning' ? 'border-l-4 border-l-amber-500 border-gray-100' : ''}
              ${notification.type === 'info' ? 'border-l-4 border-l-blue-500 border-gray-100' : ''}
            `}
          >
            <div className={`mt-0.5 shrink-0
               ${notification.type === 'success' ? 'text-green-500' : ''}
               ${notification.type === 'error' ? 'text-red-500' : ''}
               ${notification.type === 'warning' ? 'text-amber-500' : ''}
               ${notification.type === 'info' ? 'text-blue-500' : ''}
            `}>
              {notification.type === 'success' && <CheckCircle size={20} />}
              {notification.type === 'error' && <AlertCircle size={20} />}
              {notification.type === 'warning' && <AlertTriangle size={20} />}
              {notification.type === 'info' && <Info size={20} />}
            </div>
            <div className="flex-1 pt-0.5">
              <p className="text-sm font-medium text-gray-800">{notification.message}</p>
            </div>
            <button
              onClick={() => removeNotification(notification.id)}
              className="text-gray-400 hover:text-gray-600 p-1 rounded-md transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
};
