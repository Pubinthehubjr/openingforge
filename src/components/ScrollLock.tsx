import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { ScrollView, ScrollViewProps } from 'react-native';

/**
 * Lets a board stop the page from scrolling while a finger is on it, so dragging a piece moves the
 * piece rather than the page. Touches anywhere else still scroll.
 */
const ScrollLockContext = createContext<(locked: boolean) => void>(() => {});

export function useScrollLock(): (locked: boolean) => void {
  return useContext(ScrollLockContext);
}

/** A ScrollView that a board inside it can hold still. Use it for screens with a movable board. */
export function LockableScrollView({ scrollEnabled = true, ...props }: ScrollViewProps) {
  const [locked, setLocked] = useState(false);
  const lock = useCallback((l: boolean) => setLocked(l), []);
  const value = useMemo(() => lock, [lock]);
  return (
    <ScrollLockContext.Provider value={value}>
      <ScrollView {...props} scrollEnabled={scrollEnabled && !locked} />
    </ScrollLockContext.Provider>
  );
}
