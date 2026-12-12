import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = "http://localhost:3100";
const problems = [];
let failed = 0;

async function api(path, { method = "GET", body, token } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}

async function step(name, fn) {
  try {
    await fn();
    console.log("PASO OK:", name);
  } catch (error) {
    failed++;
    console.log("PASO FALLA:", name, "->", String(error.message).split("\n").slice(0, 4).join(" | "));
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function shot(page, name) {
  const data = (await page.screenshot({ type: "jpeg", quality: 45 })).toString("base64");
  for (let i = 0, n = 0; i < data.length; i += 3000, n++) console.log(`SHOT|${name}|${n}|${data.slice(i, i + 3000)}`);
}

function watch(page, label) {
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => problems.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`${label}: ${message.text().slice(0, 300)}`);
  });
}

const browser = await chromium.launch();
let token;
const ids = [];
let supplierId;

async function ok(path, body, method = "POST") {
  const result = await api(path, { method, body, token });
  assert(result.status < 300, `${path}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}
const get = async (path) => (await api(path, { token })).data;
const stockOf = async (id) => (await get("/api/products")).data.find((item) => item.id === id).stock;

/** Pulsa el botón de PDF, comprueba que baja un PDF y lo imprime en el registro. */
async function pdf(page, button, name, print = true) {
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const bytes = readFileSync(await download.path());
  assert(bytes.subarray(0, 5).toString() === "%PDF-", `${name} no es un PDF`);
  console.log("PDF bajado:", download.suggestedFilename(), bytes.length, "bytes");
  if (print) {
    const data = bytes.toString("base64");
    for (let i = 0, n = 0; i < data.length; i += 3000, n++) console.log(`FILE|${name}|${n}|${data.slice(i, i + 3000)}`);
  }
}
const pdfButton = (page) => page.getByRole("button", { name: "Descargar PDF" });

await step("datos de prueba", async () => {
  token = (await api("/api/auth/login", { method: "POST", body: { email: "admin@kardex.pe", password: "admin123456" } })).data.token;
  await ok("/api/store-admin/settings", { enabled: true, storeName: "Ferretería de prueba", whatsapp: "987654321", yapeNumber: "987654321", plinNumber: "", payeeName: "Ferretería de prueba", bankAccount: "", codEnabled: true, deliveryEnabled: true, deliveryFee: 8, freeDeliveryFrom: 150, deliveryArea: "Santa Anita", pickupAddress: "Av. Ejemplo 123" }, "PATCH");
  supplierId = (await ok("/api/suppliers", { name: "Distribuidora de prueba", ruc: "20123456789" })).id;
  const names = ["Autorroscante drywall 6 x 1 pulgada", "Perno hexagonal grado 5 rosca ordinaria 1/4 x 1 galvanizado", "Arandela plana 1/4", "Tuerca 1/4", "Espárrago 1/2 x 3", "Tirafón 3/8 x 2", "Stove bolt 1/4 x 2", "Arandela de presión 3/8", "Clavo con cabeza 3 pulgadas", "Alambre recocido N.° 16"];
  for (let i = 0; i < names.length; i++) {
    ids.push((await ok("/api/products", { sku: `PR-${String(i + 1).padStart(3, "0")}`, name: names[i], category: "Tornillos", unit: "CIENTO", price: 20 + i, minStock: 5, supplierId })).id);
  }
});

const desk = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
watch(desk, "admin");

await step("iniciar sesión", async () => {
  await desk.goto(`${BASE}/login`, { timeout: 120_000 });
  await desk.locator('input[type="email"]').fill("admin@kardex.pe");
  await desk.locator('input[type="password"]').fill("admin123456");
  await desk.locator('form button[type="submit"]').click();
  await desk.waitForURL("**/panel", { timeout: 120_000 });
});

await step("crear la orden desde la pantalla", async () => {
  await desk.goto(`${BASE}/compras`, { timeout: 120_000 });
  await desk.getByLabel("Proveedor").selectOption(String(supplierId));
  for (let i = 0; i < 10; i++) {
    await desk.locator("#buscar-producto").fill(`PR-${String(i + 1).padStart(3, "0")}`);
    await desk.getByRole("listbox").getByRole("option").first().click();
    await desk.locator(`#cantidad-${ids[i]}`).fill("10");
    await desk.locator(`#cantidad-${ids[i]}`).locator("xpath=ancestor::li").getByLabel("Costo unitario").fill("12.5");
  }
  await desk.getByRole("button", { name: "Guardar orden" }).click();
  await desk.getByRole("region", { name: "Orden OC-000001" }).waitFor();
  assert((await stockOf(ids[0])) === 0, "guardar la orden no debe sumar stock");
});

const order = () => desk.getByRole("region", { name: "Orden OC-000001" });
const dialog = () => desk.getByRole("dialog");

await step("al recibir nada viene marcado y solo suma lo marcado", async () => {
  await order().getByRole("button", { name: "Recibir", exact: true }).click();
  await dialog().getByText("Aún no marcaste nada").waitFor();
  assert(await dialog().getByRole("button", { name: "Sumar al stock lo que llegó" }).isDisabled(), "sin marcas no se puede sumar");
  assert((await dialog().getByRole("checkbox", { checked: true }).count()) === 0, "no debe venir nada marcado");
  await shot(desk, "1-recibir-vacio");
  await dialog().getByRole("checkbox").nth(0).check();
  await dialog().getByLabel("Cantidad que llegó de Perno hexagonal").fill("4");
  await dialog().getByRole("checkbox").nth(2).check();
  await dialog().getByText("Faltan 76 unidades").waitFor();
  await shot(desk, "2-recibir-marcado");
  await dialog().getByRole("button", { name: "Sumar al stock lo que llegó" }).click();
  await dialog().waitFor({ state: "detached" });
  await order().getByText("Llegó en parte").waitFor();
  assert((await stockOf(ids[0])) === 10, "el primero llegó completo");
  assert((await stockOf(ids[1])) === 4, "del segundo llegaron 4");
  assert((await stockOf(ids[2])) === 10, "el tercero llegó completo");
  assert((await stockOf(ids[3])) === 0, "el cuarto no llegó");
});

await step("la orden se ve como lista con lo que llegó", async () => {
  await order().scrollIntoViewIfNeeded();
  await order().evaluate((node) => node.scrollIntoView({ block: "start" }));
  await shot(desk, "3-orden-en-lista");
  await order().getByRole("button", { name: "Ver los 10 productos" }).click();
  assert((await order().getByRole("row").count()) === 11, "deben verse los 10 productos");
  await pdf(desk, order().getByRole("button", { name: "Descargar PDF" }), "orden");
});

await step("recibir de nuevo y dar por no llegado lo demás", async () => {
  await order().getByRole("button", { name: "Recibir lo que falta" }).click();
  await dialog().getByRole("checkbox").first().waitFor();
  assert((await dialog().getByRole("checkbox").count()) === 8, "solo lo que falta");
  await dialog().getByRole("checkbox").nth(1).check();
  await shot(desk, "4-recibir-lo-que-falta");
  await dialog().getByRole("button", { name: "Sumar al stock lo que llegó" }).click();
  await dialog().waitFor({ state: "detached" });
  assert((await stockOf(ids[3])) === 10, "llegó el cuarto");
  await order().getByRole("button", { name: "Ya no llegará lo demás" }).click();
  await dialog().getByRole("button", { name: "Cerrar orden" }).click();
  await order().getByText("Cerrada con faltantes").waitFor();
  assert((await order().getByRole("button", { name: "Recibir" }).count()) === 0, "cerrada no se recibe");
  await order().evaluate((node) => node.scrollIntoView({ block: "start" }));
  await shot(desk, "5-orden-cerrada");
});

await step("datos para los demás reportes", async () => {
  const sale = await ok("/api/sales", { customerName: "José Ñahui", customerDoc: "12345678", method: "efectivo", items: [{ productId: ids[0], quantity: 3 }] });
  await ok("/api/returns", { type: "venta", referenceId: sale.id, reason: "Se equivocó de medida", method: "efectivo", items: [{ productId: ids[0], quantity: 1 }] });
  await ok("/api/cash", { kind: "egreso", method: "efectivo", amount: 15, concept: "Movilidad para recoger" });
  const placed = await api("/api/store/orders", { method: "POST", body: { customerName: "Ana Quispe", customerPhone: "912345678", deliveryType: "delivery", address: "Jr. Los Pinos 456", paymentMethod: "contraentrega", acceptPrivacy: true, items: [{ productId: ids[0], quantity: 1 }] } });
  assert(placed.status < 300, `pedido: ${placed.status} ${JSON.stringify(placed.data)}`);
  const claim = await api("/api/store/complaints", { method: "POST", body: { kind: "reclamo", name: "Cliente de prueba", doc: "12345678", address: "Jr. Los Pinos 456", phone: "912345678", email: "cliente@test.pe", itemType: "producto", itemDescription: "Tornillos", detail: "Llegaron menos unidades.", request: "Completar el pedido", acceptPrivacy: true } });
  assert(claim.status < 300, `reclamo: ${claim.status}`);
});

const reports = [
  ["reportes", "reporte-ventas", null, true],
  ["kardex", "kardex", null, true],
  ["productos", "inventario", null, true],
  ["caja", "caja", null, true],
  ["ventas", "ventas", "Ventas anteriores", true],
  ["devoluciones", "devoluciones", "Historial", false],
  ["clientes", "clientes", null, false],
  ["pedidos", "pedidos", null, true],
  ["proveedores", "proveedores", null, false],
  ["reclamaciones", "reclamaciones", null, false],
];
for (const [path, name, tab, print] of reports) {
  await step(`PDF de ${path}`, async () => {
    await desk.goto(`${BASE}/${path}`, { timeout: 120_000 });
    if (tab) await desk.getByRole("button", { name: tab }).or(desk.getByRole("tab", { name: tab })).first().click();
    const button = pdfButton(desk).first();
    await button.waitFor();
    await desk.waitForFunction((el) => !el.disabled, await button.elementHandle(), { timeout: 60_000 });
    if (path === "reportes" || path === "ventas") await shot(desk, `6-${path}`);
    await pdf(desk, button, name, print);
  });
}

await step("PDF de compras recibidas y del inventario en compras", async () => {
  await desk.goto(`${BASE}/compras`, { timeout: 120_000 });
  await pdfButton(desk).first().waitFor();
  await pdf(desk, pdfButton(desk).first(), "compras-inventario", false);
  await pdf(desk, pdfButton(desk).nth(1), "ordenes", false);
  await desk.getByRole("button", { name: "Compras recibidas" }).or(desk.getByRole("tab", { name: "Compras recibidas" })).first().click();
  await desk.getByText("Distribuidora de prueba").first().waitFor();
  await pdf(desk, pdfButton(desk).first(), "compras", true);
});

await step("la orden en un celular", async () => {
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, storageState: await desk.context().storageState() });
  watch(phone, "celular");
  await phone.goto(`${BASE}/compras`, { timeout: 120_000 });
  const block = phone.getByRole("region", { name: "Orden OC-000001" });
  await block.waitFor();
  await block.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await shot(phone, "7-celular");
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(wide <= 1, `la página se desborda ${wide}px`);
});

await browser.close();
console.log("PROBLEMAS DE CONSOLA:", problems.length);
for (const problem of problems.slice(0, 20)) console.log("  ", problem);
console.log("PASOS FALLIDOS:", failed);
process.exit(failed ? 1 : 0);
