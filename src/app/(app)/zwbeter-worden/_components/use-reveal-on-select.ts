"use client";

// Het detailpaneel van de maandkalender staat onder de hele maand. Op een
// telefoon of een laag scherm klapt het dus buiten beeld open en lijkt een
// klik op een blokje niets te doen. Deze hook schuift het paneel in beeld
// zodra er iets geselecteerd wordt, maar alleen als het er nog niet staat.

import { useEffect, useRef } from "react";

export function useRevealOnSelect<T extends HTMLElement>(selectedId: string | null) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const element = ref.current;
    if (!selectedId || !element) return;
    const { top } = element.getBoundingClientRect();
    // Staat de bovenkant van het paneel al ruim in beeld, dan blijft alles staan.
    const inView = top >= 0 && top <= window.innerHeight - 160;
    if (!inView) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
    element.focus({ preventScroll: true });
  }, [selectedId]);

  return ref;
}
