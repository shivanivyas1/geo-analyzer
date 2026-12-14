import { useState } from "react";

/** The value, or while it is undefined the last value it had: a step keeps its previous results
 *  on screen, dimmed, while new ones are calculated. `key` names what the value is of, so a
 *  value rebuilt on each render is kept once, not on every render. */
export function useLast<T>(value: T | undefined, key: string): T | undefined {
  const [last, setLast] = useState<{ key: string; value: T }>();
  if (value !== undefined && last?.key !== key) setLast({ key, value });
  return value ?? last?.value;
}
