// frontend/utils/useBackHandler.ts
// A pushed screen passes the same function its header back button uses; the
// left-edge swipe (App.tsx) then calls it instead of opening the drawer.
import { useEffect, useRef } from 'react';
import type { NavProps } from '../App';

export function useBackHandler(nav: NavProps, handler: () => void) {
  const ref = useRef(handler);
  ref.current = handler;   // always the latest closure (state-dependent targets)
  const { registerBack } = nav;
  useEffect(() => {
    registerBack(() => ref.current());
    return () => registerBack(null);
  }, [registerBack]);
}
