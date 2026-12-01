/**
 * Hook : déclenche un rappel quand on clique en dehors d'un élément.
 */
﻿import type { RefObject } from "react";
import { useEffect } from "react";

export const useOutsideClick = (
  ref: RefObject<HTMLElement | null>,
  callback: (event: MouseEvent | TouchEvent) => void,
) => {
  useEffect(() => {
    const listener = (event: MouseEvent | TouchEvent) => {
      const cible = event.target;
      if (
        !ref.current ||
        !(cible instanceof Node) ||
        ref.current.contains(cible)
      ) {
        return;
      }
      callback(event);
    };

    document.addEventListener("mousedown", listener);
    document.addEventListener("touchstart", listener);

    return () => {
      document.removeEventListener("mousedown", listener);
      document.removeEventListener("touchstart", listener);
    };
  }, [ref, callback]);
};
