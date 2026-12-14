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
  const names = ["Autorroscante drywall 6 x 1 pulgada", "Perno hexagonal grado 5 rosca ordinaria 1/4 x 1 galvanizado"];
  for (let i = 0; i < names.length; i++) {
    ids.push((await ok("/api/products", { sku: `PR-00${i + 1}`, name: names[i], category: "Tornillos", unit: "CIENTO", price: 20 + i, minStock: 5, supplierId })).id);
  }
  await ok("/api/purchases", { supplierId, items: ids.map((productId) => ({ productId, quantity: 50, unitCost: 10 })) });
});

/** Finge el menú «Compartir» del celular y apunta lo que se le entrega. */
const fakeShare = () => {
  window.__shared = [];
  Object.defineProperty(navigator, "canShare", { configurable: true, value: (data) => Boolean(data?.files?.length) });
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: async (data) => {
      const file = data.files[0];
      window.__shared.push({ name: file.name, type: file.type, head: (await file.text()).slice(0, 5), size: file.size });
    },
  });
};

async function checkShared(page, name) {
  await page.waitForFunction(() => window.__shared.length > 0);
  const [file] = await page.evaluate(() => window.__shared);
  assert(file.name === name && file.type === "application/pdf" && file.head === "%PDF-", `compartido: ${JSON.stringify(file)}`);
}

async function noOverflow(page) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(wide <= 1, `la página se desborda ${wide}px`);
}

const desk = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
watch(desk, "admin");
const dialog = () => desk.getByRole("dialog");

await step("iniciar sesión", async () => {
  await desk.goto(`${BASE}/login`, { timeout: 120_000 });
  await desk.locator('input[type="email"]').fill("admin@kardex.pe");
  await desk.locator('input[type="password"]').fill("admin123456");
  await desk.locator('form button[type="submit"]').click();
  await desk.waitForURL("**/panel", { timeout: 120_000 });
});

await step("vender y descargar la nota de venta en PDF", async () => {
  await desk.goto(`${BASE}/ventas`, { timeout: 120_000 });
  const search = desk.getByPlaceholder("Escanea el código o escribe el producto");
  for (const sku of ["PR-001", "PR-002"]) {
    await search.fill(sku);
    await desk.getByText(sku).first().waitFor();
    await search.press("Enter");
  }
  await desk.getByRole("button", { name: "Registrar venta" }).click();
  await dialog().getByText("Venta V-000001 registrada").waitFor();
  const button = dialog().getByRole("button", { name: "Descargar PDF" });
  await desk.waitForFunction((el) => !el.disabled, await button.elementHandle());
  console.log("«Enviar el PDF» en computadora sin menú de compartir:", await dialog().getByRole("button", { name: "Enviar el PDF" }).count());
  await dialog().getByRole("button", { name: "Copiar enlace" }).click();
  await shot(desk, "1-venta-registrada");
  await pdf(desk, button, "nota");
});

const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
watch(phone, "celular");
await phone.addInitScript(fakeShare);
let sale;

await step("en el celular, enviar el PDF desde una venta anterior", async () => {
  await phone.goto(`${BASE}/login`, { timeout: 120_000 });
  await phone.locator('input[type="email"]').fill("admin@kardex.pe");
  await phone.locator('input[type="password"]').fill("admin123456");
  await phone.locator('form button[type="submit"]').click();
  await phone.waitForURL("**/panel", { timeout: 120_000 });
  await phone.goto(`${BASE}/ventas`, { timeout: 120_000 });
  await phone.getByRole("button", { name: "Ventas anteriores" }).or(phone.getByRole("tab", { name: "Ventas anteriores" })).first().click();
  await phone.getByRole("cell", { name: "V-000001" }).click();
  const button = phone.getByRole("dialog").getByRole("button", { name: "Enviar el PDF" });
  await button.waitFor();
  await phone.waitForFunction((el) => !el.disabled, await button.elementHandle());
  await button.scrollIntoViewIfNeeded();
  await shot(phone, "2-celular-detalle");
  await button.click();
  await checkShared(phone, "nota-de-venta-V-000001.pdf");
  await noOverflow(phone);
  const list = (await get("/api/sales")).data;
  sale = (Array.isArray(list) ? list : list.data)[0];
});

await step("la página del comprobante del cliente", async () => {
  await phone.goto(`${BASE}/tienda/comprobante/${sale.receiptToken}`, { timeout: 120_000 });
  await phone.getByRole("button", { name: "Descargar PDF" }).waitFor();
  await noOverflow(phone);
  await shot(phone, "3-comprobante");
  await pdf(phone, phone.getByRole("button", { name: "Descargar PDF" }), "comprobante", false);
  await phone.getByRole("button", { name: "Enviar el PDF" }).click();
  await checkShared(phone, "nota-de-venta-V-000001.pdf");
});

await step("la página del pedido del cliente", async () => {
  const placed = await api("/api/store/orders", { method: "POST", body: { customerName: "Ana Quispe", customerPhone: "912345678", deliveryType: "delivery", address: "Jr. Los Pinos 456", paymentMethod: "contraentrega", acceptPrivacy: true, items: [{ productId: ids[0], quantity: 2 }] } });
  assert(placed.status < 300, `pedido: ${placed.status} ${JSON.stringify(placed.data)}`);
  await phone.goto(`${BASE}/tienda/pedido/${placed.data.token}`, { timeout: 120_000 });
  await phone.getByRole("button", { name: "Descargar PDF" }).waitFor();
  await noOverflow(phone);
  await phone.getByRole("button", { name: "Descargar PDF" }).scrollIntoViewIfNeeded();
  await shot(phone, "4-pedido");
  await pdf(phone, phone.getByRole("button", { name: "Descargar PDF" }), "pedido", true);
  await phone.getByRole("button", { name: "Enviar el PDF" }).click();
  await checkShared(phone, "pedido-P-000001.pdf");
});

await browser.close();
console.log("PROBLEMAS DE CONSOLA:", problems.length);
for (const problem of problems.slice(0, 20)) console.log("  ", problem);
console.log("PASOS FALLIDOS:", failed);
process.exit(failed ? 1 : 0);
