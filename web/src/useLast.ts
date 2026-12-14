import { useState } from "react";

/** The value, or while it is undefined the last value it had: a step keeps its previous results
 *  on screen, dimmed, while new ones are calculated. */
export function useLast<T>(value: T | undefined): T | undefined {
  const [last, setLast] = useState(value);
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}
