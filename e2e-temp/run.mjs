import { chromium } from "playwright";

const BASE = "http://localhost:3100";
const problems = [];
let failed = 0;
let token;

async function api(path, { method = "GET", body, token: auth, headers = {} } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, data: await response.json().catch(() => null) };
}
async function ok(path, body, method = "POST") {
  const result = await api(path, { method, body, token });
  assert(result.status < 300, `${path}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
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

const browser = await chromium.launch();

/** Cada pantalla anota errores, respuestas rechazadas y todo lo que las cabeceras bloqueen. */
async function openPage(label, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (error) => problems.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error" && !text.startsWith("Failed to load resource")) problems.push(`${label}: ${text.slice(0, 300)}`);
  });
  page.on("response", (response) => {
    const status = response.status();
    if (status >= 400 && response.url().startsWith(BASE)) page.rejected.push(`${status} ${response.url().replace(BASE, "")}`);
  });
  page.rejected = [];
  await page.exposeFunction("reportarBloqueo", (detail) => problems.push(`${label}: BLOQUEADO ${detail}`));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => window.reportarBloqueo(`${event.violatedDirective} ${event.blockedURI} @ ${event.sourceFile}:${event.lineNumber}:${event.columnNumber}`));
  });
  return page;
}

async function signIn(page, email, password) {
  await page.goto(`${BASE}/login`);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/panel");
}
/** Abre una pantalla y espera a que termine de pedir sus datos. */
async function visit(page, path) {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
}

let supplierId;
let productId;
const users = {};
const voucherPng = "iVBORw0KGgoAAAANSUhEUgAAAHgAAADICAIAAACszLLwAAABy0lEQVR4Xu3QQQ3AIADAwDEvGMQJjgki6OvOQJOONffHe//7BJfREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpyAKcmArhs5183AAAAAElFTkSuQmCC";

await step("datos de prueba", async () => {
  token = (await api("/api/auth/login", { method: "POST", body: { email: "admin@kardex.pe", password: "admin123456" } })).data.token;
  await ok("/api/store-admin/settings", { enabled: true, storeName: "Ferretería de prueba", whatsapp: "987654321", yapeNumber: "987654321", plinNumber: "", payeeName: "Ferretería de prueba", bankAccount: "", codEnabled: true, deliveryEnabled: true, deliveryFee: 8, freeDeliveryFrom: 150, deliveryArea: "Santa Anita", pickupAddress: "Av. Ejemplo 123" }, "PATCH");
  supplierId = (await ok("/api/suppliers", { name: "Distribuidora de prueba", ruc: "20123456789" })).id;
  productId = (await ok("/api/products", { sku: "PR-001", name: "Autorroscante drywall 6 x 1 pulgada", category: "Tornillos", unit: "CIENTO", price: 20, minStock: 5, supplierId })).id;
  await ok("/api/purchases", { supplierId, items: [{ productId, quantity: 50, unitCost: 10 }] });
  await ok("/api/sales", { customerName: "José Ñahui", method: "efectivo", items: [{ productId, quantity: 2 }] });
  await ok(`/api/store-admin/listings/${productId}`, { hidden: false, imageUrl: "https://example.com/foto.jpg", description: "" }, "PATCH");
});

const admin = await openPage("admin");
const shop = await openPage("cliente", { width: 390, height: 844 });
const desk = await openPage("cliente-pc", { width: 1440, height: 900 });
const wide = () => document.documentElement.scrollWidth - window.innerWidth;
async function noOverflow(page, name) {
  const extra = await page.evaluate(wide);
  if (extra > 0) problems.push(`${name}: se sale ${extra}px a lo ancho`);
}

await step("cargar el catálogo completo", async () => {
  const loaded = await ok("/api/store-admin/catalog-import", { marginPercent: 30, initialStock: 100 });
  console.log("CATALOGO", JSON.stringify(loaded));
});

await step("tienda en computadora", async () => {
  await visit(desk, "/tienda");
  await desk.waitForTimeout(2200);
  await shot(desk, "a-pc-portada");
  await noOverflow(desk, "portada pc");
  await desk.mouse.wheel(0, 1100);
  await desk.waitForTimeout(600);
  await shot(desk, "b-pc-catalogo");
  await desk.getByRole("button", { name: /^Agregar (?!uno)/ }).first().click();
  await desk.locator(".t-float-button").click();
  await desk.waitForTimeout(500);
  await shot(desk, "c-pc-carrito");
  await desk.getByRole("button", { name: "Cerrar" }).first().click();
  await desk.mouse.wheel(0, 40000);
  await desk.waitForTimeout(700);
  await shot(desk, "d-pc-pie");
  console.log("FUENTE", await desk.evaluate(() => getComputedStyle(document.querySelector("h1")).fontFamily));
});

await step("un cliente en celular pide y adjunta su constancia", async () => {
  await visit(shop, "/tienda");
  await shop.waitForTimeout(2200);
  await shot(shop, "e-cel-portada");
  await noOverflow(shop, "portada celular");
  await shop.getByRole("button", { name: "Agregar Autorroscante drywall 6 x 1 pulgada" }).scrollIntoViewIfNeeded();
  await shop.getByRole("button", { name: "Agregar Autorroscante drywall 6 x 1 pulgada" }).click();
  await shot(shop, "f-cel-catalogo");
  await shop.locator("button.t-bar-button").click();
  await shop.waitForTimeout(400);
  await shot(shop, "g-cel-carrito");
  await shop.locator("button.t-primary:visible", { hasText: "Continuar al pago" }).click();
  await shop.locator('label:visible, button:visible', { hasText: "Yape" }).first().click();
  await shop.locator('input[type="file"]').setInputFiles({ name: "constancia.png", mimeType: "image/png", buffer: Buffer.from(voucherPng, "base64") });
  await shop.getByAltText("Constancia adjunta").waitFor({ timeout: 15_000 });
  await shot(shop, "h-cel-pago");
  for (const [path, name] of [["/tienda/nosotros", "i-cel-nosotros"], ["/tienda/reclamaciones", "j-cel-reclamos"], ["/tienda/mis-pedidos", "k-cel-mis-pedidos"]]) {
    await visit(shop, path);
    await shot(shop, name);
    await noOverflow(shop, name);
  }
});

let orderToken;
await step("pedido, seguimiento y comprobante", async () => {
  const placed = await api("/api/store/orders", { method: "POST", body: { customerName: "Ana Quispe", customerPhone: "912345678", deliveryType: "recojo", paymentMethod: "yape", voucher: `data:image/png;base64,${voucherPng}`, acceptPrivacy: true, items: [{ productId, quantity: 1 }] } });
  assert(placed.status < 300, `pedido: ${placed.status} ${JSON.stringify(placed.data)}`);
  orderToken = placed.data.token;
  await visit(shop, `/tienda/pedido/${orderToken}`);
  await shot(shop, "l-cel-pedido");
  await noOverflow(shop, "pedido");
  const sale = await ok("/api/sales", { customerName: "José Ñahui", method: "efectivo", items: [{ productId, quantity: 2 }] });
  if (sale.receiptToken) {
    await visit(shop, `/tienda/comprobante/${sale.receiptToken}`);
    await shot(shop, "m-cel-comprobante");
    await shop.emulateMedia({ media: "print" });
    await shot(shop, "n-impresion-comprobante");
    await shop.emulateMedia({ media: "screen" });
  } else console.log("SIN COMPROBANTE", Object.keys(sale).join(","));
});

await step("pantalla de ingreso", async () => {
  await visit(admin, "/login");
  await admin.waitForTimeout(800);
  await shot(admin, "o-ingreso");
  await visit(shop, "/login");
  await shot(shop, "p-ingreso-cel");
  await noOverflow(shop, "ingreso celular");
});

await step("el panel completo, pantalla por pantalla", async () => {
  await signIn(admin, "admin@kardex.pe", "admin123456");
  for (const [i, path] of ["/panel", "/pedidos", "/ventas", "/clientes", "/reportes", "/productos", "/compras", "/proveedores", "/devoluciones", "/caja", "/kardex", "/reclamaciones", "/tienda-online", "/usuarios"].entries()) {
    await visit(admin, path);
    await admin.waitForTimeout(500);
    await shot(admin, `q${String(i).padStart(2, "0")}${path.replace("/", "-")}`);
    await noOverflow(admin, path);
  }
  assert(admin.rejected.length === 0, `rechazadas: ${admin.rejected.join(", ")}`);
});

await step("una venta manual con vuelto y el detalle de un pedido", async () => {
  await visit(admin, "/ventas");
  await admin.getByLabel("Buscar producto", { exact: true }).fill("drywall");
  await admin.getByRole("region", { name: "Productos" }).getByRole("button", { name: /Autorroscante/ }).click();
  await admin.locator('input[inputmode="decimal"]').last().fill("200");
  await admin.waitForTimeout(300);
  await shot(admin, "r-venta-con-producto");
  await visit(admin, "/pedidos");
  await admin.getByRole("button", { name: /Ver|Revisar|Abrir/ }).first().click();
  await admin.waitForTimeout(500);
  await shot(admin, "s-detalle-pedido");
});

await step("panel en celular", async () => {
  const phone = await openPage("panel-cel", { width: 390, height: 844 });
  await signIn(phone, "admin@kardex.pe", "admin123456");
  await visit(phone, "/panel");
  await shot(phone, "t-panel-cel");
  await noOverflow(phone, "panel celular");
  await phone.locator("header button").first().click();
  await phone.waitForTimeout(300);
  await shot(phone, "u-menu-cel");
});

await step("descargar PDF sigue funcionando", async () => {
  await visit(admin, "/reportes");
  for (const name of ["Descargar PDF", "Descargar para Excel"]) {
    const [download] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("button", { name }).first().click()]);
    console.log("BAJADO:", download.suggestedFilename());
  }
});

await browser.close();
console.log("PROBLEMAS DE CONSOLA:", problems.length);
for (const problem of problems.slice(0, 30)) console.log("  ", problem);
console.log("PASOS FALLIDOS:", failed);
process.exit(failed ? 1 : 0);
