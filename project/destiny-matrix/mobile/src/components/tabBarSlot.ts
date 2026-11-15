import { createContext, type ReactNode } from 'react';

// The top bar of the tab screens. The tab layout puts it here, so pages draw it without importing navigation.
export const TabBarSlot = createContext<ReactNode>(null);
