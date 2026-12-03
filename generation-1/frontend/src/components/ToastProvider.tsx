'use client';
import { createContext, useContext, useState, useCallback } from 'react';
import { cn } from '@/lib/utils';

type ToastType = 'info' | 'error' | 'success';

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ message: string; type: ToastType } | null>(null);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div
          className={cn(
            'fixed bottom-20 left-4 right-4 max-w-lg mx-auto p-3 rounded-xl text-center text-white text-sm font-medium z-[100] shadow-lg transition-all animate-in fade-in slide-in-from-bottom-4',
            toast.type === 'error' && 'bg-[#D4776B]',
            toast.type === 'success' && 'bg-[#5B8A6F]',
            toast.type === 'info' && 'bg-foreground',
          )}
        >
          {toast.message}
        </div>
      )}
    </ToastContext.Provider>
  );
}
