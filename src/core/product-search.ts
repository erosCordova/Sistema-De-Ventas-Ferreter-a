/** Búsqueda de productos en pantalla: la usan los buscadores del panel. */
export type Searchable = { sku: string; name: string };

/** Sin tildes ni comillas, y «4 x 40» igual que «4x40». */
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/["'“”’]/g, "")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d)\s*x\s*(?=[\d#ø])/g, "$1x")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cada palabra debe aparecer, en cualquier orden. El código exacto va primero. */
export function searchProducts<T extends Searchable>(products: T[], query: string): T[] {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (words.length === 0) return products;

  const found: { item: T; rank: number }[] = [];
  for (const item of products) {
    const sku = normalizeSearch(item.sku);
    const name = normalizeSearch(item.name);
    const text = `${name} ${sku}`;
    const matches = words.every(
      // «pernos» también encuentra «perno».
      (word) => text.includes(word) || (word.length > 3 && word.endsWith("s") && text.includes(word.slice(0, -1))),
    );
    if (!matches) continue;
    const rank = sku === words[0] ? 0 : sku.startsWith(words[0]) ? 1 : name.startsWith(words[0]) ? 2 : 3;
    found.push({ item, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).map((entry) => entry.item);
}
