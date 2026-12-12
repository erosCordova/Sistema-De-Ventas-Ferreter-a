/** Reconoce a un mismo cliente entre ventas de caja y pedidos en línea. */

export type Contact = {
  name: string;
  doc: string | null;
  phone: string | null;
  email: string | null;
};

export const ANONYMOUS_NAME = "cliente varios";

export function normalizeName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Devuelve el número de grupo de cada contacto, o -1 si no identifica a nadie.
 * Se unen por DNI/RUC, celular o correo, pero nunca dos documentos distintos:
 * una familia puede compartir celular y aun así son dos clientes.
 * El nombre solo une cuando no hay ningún otro dato.
 */
export function groupContacts(contacts: Contact[]): number[] {
  const parent: number[] = [];
  const docs: (string | null)[] = [];
  const byKey = new Map<string, number>();
  const result = new Array<number>(contacts.length).fill(-1);

  const root = (group: number): number => (parent[group] === group ? group : (parent[group] = root(parent[group])));

  // Primero quienes traen documento: fijan la identidad a la que se suman los demás.
  const order = contacts.map((_, index) => index).sort((a, b) => Number(!contacts[a].doc) - Number(!contacts[b].doc));

  for (const index of order) {
    const { name, doc, phone, email } = contacts[index];
    const keys: string[] = [];
    if (doc) keys.push(`d:${doc}`);
    if (phone) keys.push(`t:${phone}`);
    if (email) keys.push(`e:${email.trim().toLowerCase()}`);
    const plain = normalizeName(name);
    if (keys.length === 0 && plain && plain !== ANONYMOUS_NAME) keys.push(`n:${plain}`);
    if (keys.length === 0) continue;

    const candidates = [...new Set(keys.flatMap((key) => (byKey.has(key) ? [root(byKey.get(key)!)] : [])))];
    const compatible = (group: number, other: string | null) => !docs[group] || !other || docs[group] === other;
    let target = candidates.find((group) => compatible(group, doc));
    if (target === undefined) {
      target = parent.length;
      parent.push(target);
      docs.push(doc);
    }
    docs[target] ??= doc;
    for (const group of candidates) {
      if (group === target || !compatible(group, docs[target])) continue;
      parent[group] = target;
      docs[target] ??= docs[group];
    }
    for (const key of keys) if (!byKey.has(key)) byKey.set(key, target);
    result[index] = target;
  }

  return result.map((group) => (group === -1 ? -1 : root(group)));
}
