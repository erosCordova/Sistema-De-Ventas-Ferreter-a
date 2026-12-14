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

await step("contraseña débil rechazada", async () => {
  const weak = await api("/api/users", { method: "POST", token, body: { name: "Persona Caja", email: "caja@kardex.pe", password: "123456", role: "vendedor" } });
  assert(weak.status === 422, `esperaba 422 y llegó ${weak.status}`);
  for (const [email, role, name] of [["caja@kardex.pe", "vendedor", "Persona Caja"], ["almacen@kardex.pe", "almacenero", "Persona Almacén"]]) {
    users[role] = (await ok("/api/users", { name, email, password: "Tornillo2026", role })).id;
  }
});

await step("cabeceras de seguridad", async () => {
  for (const path of ["/", "/tienda", "/login"]) {
    const response = await fetch(BASE + path);
    const csp = response.headers.get("content-security-policy") ?? "";
    assert(csp.includes("default-src 'self'") && !csp.includes("unsafe-eval"), `CSP en ${path}: ${csp}`);
    assert(response.headers.get("strict-transport-security"), `sin HSTS en ${path}`);
    assert(response.headers.get("x-frame-options") === "DENY", `sin X-Frame-Options en ${path}`);
  }
  const data = await api("/api/products", { token });
  assert(data.headers.get("cache-control") === "no-store", "la API debe salir sin caché");
});

const admin = await openPage("admin");

await step("el administrador recorre todas las pantallas sin bloqueos", async () => {
  await signIn(admin, "admin@kardex.pe", "admin123456");
  for (const path of ["/panel", "/pedidos", "/ventas", "/clientes", "/reportes", "/productos", "/compras", "/proveedores", "/devoluciones", "/caja", "/kardex", "/reclamaciones", "/tienda-online", "/usuarios"]) await visit(admin, path);
  assert(admin.rejected.length === 0, `rechazadas: ${admin.rejected.join(", ")}`);
});

await step("descargar PDF y Excel sigue funcionando", async () => {
  await visit(admin, "/reportes");
  for (const name of ["Descargar PDF", "Descargar para Excel"]) {
    const [download] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("button", { name }).first().click()]);
    console.log("BAJADO:", download.suggestedFilename());
  }
});

const shop = await openPage("cliente", { width: 390, height: 844 });

await step("un cliente pide y adjunta su constancia", async () => {
  await visit(shop, "/tienda");
  await shop.getByRole("button", { name: "Agregar Autorroscante drywall 6 x 1 pulgada" }).click();
  await shop.locator("button.t-bar-button").click();
  await shop.locator("button.t-primary:visible", { hasText: "Continuar al pago" }).click();
  await shop.locator('label:visible, button:visible', { hasText: "Yape" }).first().click();
  await shop.locator('input[type="file"]').setInputFiles({ name: "constancia.png", mimeType: "image/png", buffer: Buffer.from(voucherPng, "base64") });
  try {
    await shop.getByAltText("Constancia adjunta").waitFor({ timeout: 15_000 });
  } catch (error) {
    await shot(shop, "0-fallo-constancia");
    console.log("DETALLE| archivos:", await shop.locator('input[type="file"]').count(), "| avisos:", (await shop.locator('[role="alert"], .t-error').allTextContents()).join(" / "));
    throw error;
  }
  await shot(shop, "1-constancia");
  await visit(shop, "/tienda/nosotros");
  await visit(shop, "/tienda/reclamaciones");
  await visit(shop, "/tienda/mis-pedidos");
});

await step("el personal ve la constancia recibida", async () => {
  const placed = await api("/api/store/orders", { method: "POST", body: { customerName: "Ana Quispe", customerPhone: "912345678", deliveryType: "recojo", paymentMethod: "yape", voucher: `data:image/png;base64,${voucherPng}`, acceptPrivacy: true, items: [{ productId, quantity: 1 }] } });
  assert(placed.status < 300, `pedido: ${placed.status} ${JSON.stringify(placed.data)}`);
  await visit(shop, `/tienda/pedido/${placed.data.token}`);
  await visit(admin, "/pedidos");
  await admin.getByText("Ana Quispe").first().waitFor();
  await admin.getByRole("button", { name: /Ver|Revisar|Abrir/ }).first().click();
  await admin.getByAltText("Constancia enviada por el cliente").waitFor();
  await shot(admin, "2-constancia-personal");
});

const warehouse = await openPage("almacen");
await step("el almacén no ve la caja ni devuelve ventas", async () => {
  await signIn(warehouse, "almacen@kardex.pe", "Tornillo2026");
  for (const path of ["/panel", "/pedidos", "/ventas", "/productos", "/compras", "/proveedores", "/devoluciones", "/kardex", "/tienda-online"]) {
    await visit(warehouse, path);
    console.log("ALMACEN", path, warehouse.rejected.splice(0).join(", ") || "sin rechazos");
  }
  assert((await warehouse.getByRole("link", { name: "Movimientos de caja" }).count()) === 0, "no debe ver Caja en el menú");
  await warehouse.goto(`${BASE}/caja`);
  await warehouse.waitForURL("**/panel");
  await visit(warehouse, "/devoluciones");
  const types = await warehouse.locator("select").first().locator("option").allTextContents();
  assert(types.join() === "Devolución a proveedor", `opciones: ${types.join()}`);
  await shot(warehouse, "3-almacen-devoluciones");
});

const seller = await openPage("caja");
await step("cambiar la contraseña desde Usuarios cierra la sesión abierta de esa persona", async () => {
  await signIn(seller, "caja@kardex.pe", "Tornillo2026");
  await visit(seller, "/caja");
  assert(seller.rejected.length === 0, `rechazadas: ${seller.rejected.join(", ")}`);
  const change = async (email, password) => {
    await visit(admin, "/usuarios");
    await admin.getByRole("row", { name: new RegExp(email) }).getByRole("button").first().click();
    const dialog = admin.getByRole("dialog");
    await dialog.locator('input[type="password"]').fill(password);
    await dialog.getByRole("button", { name: /Guardar|Actualizar/ }).click();
    return dialog;
  };
  let dialog = await change("caja@kardex.pe", "corta1");
  await admin.getByText("Elige otra contraseña").waitFor();
  await shot(admin, "4-contrasena-debil");
  await dialog.locator('input[type="password"]').fill("Martillo2026");
  await dialog.getByRole("button", { name: /Guardar|Actualizar/ }).click();
  await dialog.waitFor({ state: "detached" });
  await seller.goto(`${BASE}/kardex`);
  await seller.waitForURL("**/login");

  dialog = await change("admin@kardex.pe", "Alicate2026");
  await dialog.waitFor({ state: "detached" });
  await visit(admin, "/productos");
  assert(admin.url().endsWith("/productos"), `el administrador debe seguir dentro: ${admin.url()}`);
  await admin.getByText("PR-001").first().waitFor();
});

await step("los topes frenan los envíos automáticos", async () => {
  const claim = { kind: "reclamo", name: "Cliente de prueba", doc: "12345678", address: "Jr. Los Pinos 456", phone: "912345678", email: "cliente@test.pe", itemType: "producto", itemDescription: "Tornillos", detail: "Llegaron menos unidades.", request: "Completar el pedido", acceptPrivacy: true };
  let accepted = 0;
  for (let i = 0; i < 35; i++) {
    const result = await api("/api/store/complaints", { method: "POST", body: claim, headers: { "X-Forwarded-For": `10.0.${i}.1` } });
    if (result.status < 300) accepted++;
  }
  assert(accepted === 20, `se aceptaron ${accepted}`);
  const big = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "a@b.pe", password: "x".repeat(300_000) }) });
  assert(big.status === 413, `envío gigante: ${big.status}`);
});

/** Muestra el trozo de código que provocó cada bloqueo distinto. */
const places = new Set(problems.map((problem) => /@ (http\S+):(\d+):(\d+)/.exec(problem)?.[0]).filter(Boolean));
for (const place of [...places].slice(0, 6)) {
  const [, url, line, column] = /@ (http\S+):(\d+):(\d+)/.exec(place);
  const source = (await (await fetch(url)).text()).split("\n")[Number(line) - 1] ?? "";
  console.log("ORIGEN|", url.split("/").pop(), line, column, "|", source.slice(Math.max(0, Number(column) - 260), Number(column) + 120));
}

await browser.close();
console.log("PROBLEMAS DE CONSOLA:", problems.length);
for (const problem of problems.slice(0, 30)) console.log("  ", problem);
console.log("PASOS FALLIDOS:", failed);
process.exit(failed ? 1 : 0);
