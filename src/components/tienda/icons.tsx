import type { ReactNode } from "react";

function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const CartIcon = () => (
  <Icon size={22}>
    <path d="M3 4h2l2.5 12h11L21 7H6" />
    <circle cx="9" cy="20" r="1.4" />
    <circle cx="17" cy="20" r="1.4" />
  </Icon>
);

export const SearchIcon = () => (
  <Icon size={18}>
    <circle cx="11" cy="11" r="7" />
    <path d="M16.5 16.5L21 21" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);

export const BookIcon = () => (
  <Icon size={22}>
    <path d="M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5zM12 6v14" />
  </Icon>
);

export const BackIcon = () => (
  <Icon size={22}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon size={16}>
    <path d="M4 12l5 5L20 6" />
  </Icon>
);

const ART: { match: RegExp; art: ReactNode }[] = [
  {
    match: /cement|construc|agregad|ladrill/,
    art: (
      <>
        <path d="M20 12h40l-3 6 4 46-5 6H24l-5-6 4-46z" fill="#C9D2DC" />
        <path d="M22 32h36v20H21z" fill="#FFC400" />
        <path d="M28 40h24M32 46h16" />
      </>
    ),
  },
  {
    match: /gasfit|tub|agua|plomer|sanitar|griferi/,
    art: (
      <>
        <path d="M12 56L56 12l12 12-44 44z" fill="#FFFFFF" />
        <path d="M8 60l12 12 8-8-12-12zM52 16l12 12 8-8L60 8z" fill="#C9D2DC" />
      </>
    ),
  },
  // Antes que "electr": "Herramientas eléctricas" es herramienta, no foco.
  {
    match: /herramient|martill|manual/,
    art: (
      <>
        <path d="M34 30l9 6-24 36-9-6z" fill="#FFC400" />
        <path d="M30 14l8-6 30 20-8 13-9-6-4 5-12-8 3-6-8-3z" fill="#C9D2DC" />
      </>
    ),
  },
  {
    match: /electr|ilumin|foco|cable/,
    art: (
      <>
        <path d="M40 8c-13 0-22 10-22 22 0 9 10 14 11 24h22c1-10 11-15 11-24 0-12-9-22-22-22z" fill="#FFF1B8" />
        <path d="M30 60h20M31 66h18M35 72h10M33 34l7 8 7-8" />
      </>
    ),
  },
  {
    match: /pintur|barniz|acabad/,
    art: (
      <>
        <path d="M18 26h44l-4 44H22z" fill="#C9D2DC" />
        <path d="M20 40h40l-1.5 18h-37z" fill="#FFC400" />
        <path d="M18 26c0-22 44-22 44 0" />
      </>
    ),
  },
];

/** Dibujo de respaldo cuando un producto no tiene foto. */
export function ProductArt({ category }: { category: string }) {
  const key = category.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const found = ART.find((item) => item.match.test(key));
  return (
    <svg viewBox="0 0 80 80" fill="none" stroke="#16324F" strokeWidth="2.5" strokeLinejoin="round" aria-hidden="true" className="t-art">
      {found?.art ?? (
        <>
          <path d="M40 10l26 15v30L40 70 14 55V25z" fill="#C9D2DC" />
          <circle cx="40" cy="40" r="12" fill="#FFC400" />
        </>
      )}
    </svg>
  );
}
