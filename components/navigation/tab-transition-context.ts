import { createContext } from 'react';

export type TabTransitionValues = {
  direction: -1 | 1;
  version: number;
  onSwipeTab: (direction: -1 | 1) => void;
  /** Temporarily prevents the screen-level swipe while a nested control owns a drag. */
  setTabSwipeBlocked: (blocked: boolean) => void;
  isTabSwipeBlocked: () => boolean;
};

export const TabTransitionContext = createContext<TabTransitionValues | null>(null);
