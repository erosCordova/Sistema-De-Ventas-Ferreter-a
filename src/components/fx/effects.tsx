"use client";

/** Detalles de movimiento de la tienda: entrada, anillo del cursor y cintas. */
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Pantalla de entrada con contador. Todo es CSS: se quita sola aunque el
 * script tarde, y solo aparece cuando se entra directo al catálogo.
 */
export function Preloader({ word }: { word: string }) {
  const pathname = usePathname();
  const [first] = useState(pathname);
  if (first !== "/tienda") return null;
  return (
    <div className="fx-loader" aria-hidden="true">
      <span className="fx-loader-word">{word}</span>
      <span className="fx-loader-count" />
      <span className="fx-loader-bar" />
    </div>
  );
}

/** Anillo que sigue al puntero en computadora. El cursor normal se mantiene. */
export function CursorRing() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const target = { x: -100, y: -100 };
    const current = { x: -100, y: -100 };
    let frame = 0;

    const follow = () => {
      current.x += (target.x - current.x) * 0.18;
      current.y += (target.y - current.y) * 0.18;
      node.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
      const moving = Math.abs(target.x - current.x) + Math.abs(target.y - current.y) > 0.3;
      frame = moving ? requestAnimationFrame(follow) : 0;
    };
    const move = (event: PointerEvent) => {
      target.x = event.clientX;
      target.y = event.clientY;
      const over = event.target instanceof Element && event.target.closest("a, button, select, input, textarea, label");
      node.dataset.state = over ? "hot" : "on";
      if (frame === 0) frame = requestAnimationFrame(follow);
    };
    const leave = () => {
      node.dataset.state = "";
    };

    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <div ref={ref} className="fx-cursor" aria-hidden="true" />;
}

/** Cinta de texto que se desplaza sin fin; la segunda copia es solo visual. */
export function Marquee({ items, seconds = 40, reverse = false }: { items: string[]; seconds?: number; reverse?: boolean }) {
  if (items.length === 0) return null;
  // Con pocos textos se repiten para que la cinta llene la pantalla.
  const row = Array.from({ length: Math.ceil(8 / items.length) }, () => items).flat();
  return (
    <div className="fx-marquee">
      <div className={reverse ? "fx-track is-reverse" : "fx-track"} style={{ animationDuration: `${seconds}s` }}>
        {[0, 1].map((copy) => (
          <ul key={copy} aria-hidden={copy === 1 ? true : undefined}>
            {row.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}
