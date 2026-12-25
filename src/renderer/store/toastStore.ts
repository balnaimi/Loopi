import { create } from 'zustand';
import { makeId } from '@shared/util';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastEntry {
  id: string;
  messageKey: string;
  params?: Record<string, string | number>;
  tone: ToastTone;
  action?: {
    labelKey: string;
    onClick: () => void;
  };
}

interface ToastState {
  toasts: ToastEntry[];
  push: (
    toast: Omit<ToastEntry, 'id'>,
  ) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => {
    const id = makeId('toast');
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id }],
    }));
    return id;
  },
  dismiss: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
  clear: () => set({ toasts: [] }),
}));
