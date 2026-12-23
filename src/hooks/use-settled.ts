import { useEffect, useState } from "react";

/**
 * Returns `value` once it has stayed the same for `ms`. Until then it keeps
 * the last settled value. Used for the screen reader: a reading that wobbles
 * across a band edge changes the screen at once but is announced only once
 * it holds still.
 */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) return;
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, settled, ms]);
  return settled;
}
