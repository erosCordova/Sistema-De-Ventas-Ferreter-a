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

const loaded = (page) =>
  page.waitForFunction(() =>
    [...document.images].filter((i) => i.getBoundingClientRect().top < innerHeight).every((i) => i.complete && i.naturalWidth > 0),
  );

await step("ajustes de la tienda desde la API", async () => {
  token = (await api("/api/auth/login", { method: "POST", body: { email: "admin@kardex.pe", password: "admin123456" } })).data.token;
  assert((await api("/api/orders")).status === 401, "los pedidos deben exigir sesión");
  const saved = await api("/api/store-admin/settings", {
    method: "PATCH",
    token,
    body: { enabled: true, storeName: "Ferretería de prueba", whatsapp: "987654321", yapeNumber: "987654321", plinNumber: "", payeeName: "Ferretería de prueba", bankAccount: "", codEnabled: true, deliveryEnabled: true, deliveryFee: 8, freeDeliveryFrom: 150, deliveryArea: "Santa Anita", pickupAddress: "Av. Ejemplo 123" },
  });
  assert(saved.status === 200, `ajustes: ${saved.status} ${JSON.stringify(saved.data)}`);
  assert((await api("/api/store-admin/catalog-import")).status === 401, "la carga debe exigir sesión");
});

const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
watch(desk, "admin");

await step("administrador carga el catálogo con el botón", async () => {
  await desk.goto(`${BASE}/login`, { timeout: 120_000 });
  await desk.locator('input[type="email"]').fill("admin@kardex.pe");
  await desk.locator('input[type="password"]').fill("admin123456");
  await desk.locator('form button[type="submit"]').click();
  await desk.waitForURL("**/panel", { timeout: 120_000 });
  await desk.goto(`${BASE}/tienda-online`, { timeout: 120_000 });
  await desk.getByRole("button", { name: "Catálogo", exact: true }).click();
  await desk.getByLabel("Stock inicial de cada producto").fill("50");
  await shot(desk, "a-cargar");
  await desk.getByRole("button", { name: "Cargar productos" }).click();
  await desk.getByText("242 productos cargados").waitFor({ timeout: 120_000 });
  await desk.getByRole("button", { name: "Cargar productos" }).waitFor({ state: "detached" });
  await shot(desk, "b-listado");
});

await step("catálogo publicado con fotos y precios", async () => {
  const products = (await api("/api/store")).data.products;
  console.log("productos publicados:", products.length);
  assert(products.length === 242, "deben publicarse 242 productos");
  assert(!JSON.stringify(products).includes('"cost"'), "el catálogo no debe traer costos");
  for (const url of new Set(products.map((p) => p.imageUrl))) {
    const response = await fetch(BASE + url);
    assert(response.status === 200 && response.headers.get("content-type")?.startsWith("image/"), `foto rota: ${url}`);
  }
});

const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(phone, "celular");
const card = (title) => phone.locator(".t-card", { has: phone.locator("h3", { hasText: title }) }).first();
const category = (name) => phone.getByRole("button", { name, exact: true }).locator("visible=true").first().click();

await step("cliente ve el catálogo por categorías", async () => {
  await phone.goto(`${BASE}/tienda`, { timeout: 120_000 });
  await phone.locator(".t-card").first().waitFor();
  console.log("fichas:", await phone.locator(".t-card").count());
  await loaded(phone);
  await shot(phone, "1-tienda");
  await category("Pernos y espárragos");
  await card("chipboard").waitFor({ state: "detached" });
  await phone.locator(".t-card").first().scrollIntoViewIfNeeded();
  await loaded(phone);
  await shot(phone, "2-pernos");
  await category("Tarugos y anclajes");
  await phone.locator(".t-card").first().scrollIntoViewIfNeeded();
  await loaded(phone);
  await shot(phone, "3-tarugos");
});

await step("elige medida, llega al precio por caja y compra", async () => {
  await category("Tornillos");
  const chipboard = card("chipboard");
  await chipboard.getByLabel("Medida").selectOption({ index: 0 });
  await chipboard.locator(".t-add").click();
  await chipboard.getByLabel(/^Cantidad de/).fill("16");
  await chipboard.getByLabel(/^Cantidad de/).press("Enter");
  await chipboard.scrollIntoViewIfNeeded();
  await loaded(phone);
  await shot(phone, "4-caja");
  await phone.locator(".t-bar-button").click();
  await phone.getByRole("dialog").getByText("precio por caja").waitFor();
  await shot(phone, "5-carrito");
  await phone.locator(".t-drawer .t-primary").click();
  const form = phone.getByRole("dialog");
  await form.getByLabel("Tu nombre").fill("Cliente de prueba");
  await form.getByLabel("Celular").fill("912 345 678");
  await form.getByLabel("Dirección de entrega").fill("Jr. Los Pinos 456");
  await form.locator(".t-upload input").setInputFiles({ name: "yape.png", mimeType: "image/png", buffer: await phone.screenshot() });
  await form.locator(".t-voucher img").waitFor();
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Confirmar pedido" }).click();
  await phone.waitForURL("**/tienda/pedido/**", { timeout: 120_000 });
  await phone.locator(".t-receipt").waitFor();
  await shot(phone, "6-seguimiento");
});

await step("tienda en computadora", async () => {
  await desk.goto(`${BASE}/tienda`);
  await desk.locator(".t-card").first().waitFor();
  await loaded(desk);
  await shot(desk, "7-tienda-pc");
});

await step("el administrador confirma el pago", async () => {
  await desk.goto(`${BASE}/pedidos`, { timeout: 120_000 });
  await desk.getByRole("button", { name: "Revisar pedido" }).first().click();
  await desk.getByAltText("Constancia enviada por el cliente").waitFor();
  await shot(desk, "7b-pedido");
  await desk.getByRole("button", { name: "Confirmar pago" }).click();
  await desk.getByRole("dialog").waitFor({ state: "detached" });
});

await step("venta en caja con precio por caja y vuelto", async () => {
  await desk.goto(`${BASE}/ventas`, { timeout: 120_000 });
  await desk.getByLabel("Buscar producto").fill("chipboard");
  await desk.getByLabel("Buscar producto").fill("chipboard 3.5 x 16");
  await desk.locator("button:has(span.font-display):not([disabled])", { hasText: "Ø3.5 x 16 mm" }).waitFor();
  await desk.getByLabel("Buscar producto").fill("chipboard");
  await desk.locator("button:has(span.font-display):not([disabled])", { hasText: "Ø3.5 x 16 mm" }).click();
  await desk.getByLabel(/^Cantidad de/).fill("16");
  await desk.getByText("precio por caja").waitFor();
  await desk.getByLabel("Recibido (S/)").fill("200");
  await shot(desk, "8-venta");
  await desk.getByRole("button", { name: "Registrar venta" }).click();
  await desk.getByText("Vuelto a entregar").waitFor();
});

await step("la caja registra los cobros", async () => {
  const movements = (await api("/api/cash", { token })).data;
  console.log("movimientos:", JSON.stringify(movements.map((m) => [m.concept, m.method, m.amount])));
});

let receiptUrl;
await step("la caja ofrece el enlace del comprobante", async () => {
  const dialog = desk.getByRole("dialog");
  const link = dialog.getByRole("link", { name: "Abrir comprobante" });
  receiptUrl = await link.getAttribute("href");
  assert(receiptUrl.includes("/tienda/comprobante/"), receiptUrl);
  await dialog.getByLabel("Enviar al cliente").fill("987 654 321");
  const href = await dialog.getByRole("link", { name: "Enviar por WhatsApp" }).getAttribute("href");
  assert(href.startsWith("https://wa.me/51987654321?text="), href);
  assert(decodeURIComponent(href).includes(receiptUrl), "el mensaje debe llevar el enlace");
  await link.scrollIntoViewIfNeeded();
  await shot(desk, "9-enviar");
});

await step("el cliente abre el comprobante sin sesión", async () => {
  await phone.goto(receiptUrl, { timeout: 120_000 });
  await phone.getByText("no tiene validez ante la SUNAT").waitFor();
  await shot(phone, "10-comprobante");
  const [id, signature] = receiptUrl.split("/").pop().split(".");
  assert((await api(`/api/store/receipts/${Number(id) + 1}.${signature}`)).status === 404, "una firma ajena no debe abrir");
  assert((await api("/api/customers")).status === 401, "clientes exige sesión");
  assert((await api("/api/reports")).status === 401, "reportes exige sesión");
});

await step("clientes reúne caja y pedidos", async () => {
  const [product] = (await api("/api/store")).data.products;
  const sale = await api("/api/sales", { method: "POST", token, body: { customerName: "Rosa Quispe", customerDoc: "45678912", method: "transferencia", items: [{ productId: product.id, quantity: 5 }] } });
  assert(sale.status < 300, `venta: ${sale.status} ${JSON.stringify(sale.data)}`);
  await desk.goto(`${BASE}/clientes`, { timeout: 120_000 });
  await desk.getByText("Rosa Quispe").waitFor();
  await desk.getByText("Cliente de prueba").waitFor();
  await shot(desk, "11-clientes");
  await desk.getByRole("row", { name: /Cliente de prueba/ }).getByRole("button", { name: "Ver" }).click();
  await desk.getByRole("dialog").getByRole("link").first().waitFor();
  await shot(desk, "12-cliente");
});

await step("reportes suma, grafica y descarga", async () => {
  await desk.goto(`${BASE}/reportes`, { timeout: 120_000 });
  await desk.getByText("Vendido, con IGV").waitFor();
  await shot(desk, "13-reportes");
  const download = desk.waitForEvent("download");
  await desk.getByRole("button", { name: "Descargar ventas (CSV)" }).click();
  const csv = readFileSync(await (await download).path(), "utf8");
  assert(csv.includes("Rosa Quispe"), "el CSV debe traer la venta");
  await desk.getByText("Lo que más se vende").scrollIntoViewIfNeeded();
  await shot(desk, "14-reportes-abajo");
});

await step("pantallas nuevas en celular", async () => {
  await desk.setViewportSize({ width: 390, height: 844 });
  for (const [path, text, name] of [["/reportes", "Vendido, con IGV", "15-reportes-cel"], ["/clientes", "Rosa Quispe", "16-clientes-cel"]]) {
    await desk.goto(`${BASE}${path}`, { timeout: 120_000 });
    await desk.getByText(text).first().waitFor();
    await shot(desk, name);
    const width = await desk.evaluate(() => document.documentElement.scrollWidth);
    assert(width <= 391, `${path} se desborda: ${width}px`);
    if (path === "/clientes") {
      const box = await desk.getByRole("button", { name: "Ver" }).first().boundingBox();
      assert(box && box.x + box.width <= 390, `el botón Ver queda fuera: ${JSON.stringify(box)}`);
    }
  }
  await desk.setViewportSize({ width: 1280, height: 800 });
});

await step("buscador de productos en la orden de compra", async () => {
  const supplier = await api("/api/suppliers", { method: "POST", token, body: { name: "Proveedor de prueba", ruc: "20123456789" } });
  assert(supplier.status < 300, `proveedor: ${supplier.status} ${JSON.stringify(supplier.data)}`);
  const second = await api("/api/suppliers", { method: "POST", token, body: { name: "Pernos del Sur", ruc: "20999999999" } });
  assert(second.status < 300, `proveedor 2: ${second.status}`);

  await desk.goto(`${BASE}/compras`, { timeout: 120_000 });
  const search = desk.getByRole("combobox", { name: "Agregar producto" });
  assert(await search.isDisabled(), "sin proveedor no se puede buscar");
  await desk.getByLabel("Proveedor").selectOption({ label: "Proveedor de prueba" });
  await desk.getByText("todavía no tiene productos").waitFor();

  await desk.goto(`${BASE}/proveedores`, { timeout: 120_000 });
  await desk.getByRole("row", { name: /Proveedor de prueba/ }).getByRole("button", { name: /^Productos/ }).click();
  const dialog = desk.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Marcar los \d+ que se ven/ }).click();
  await dialog.getByText("242 marcados").waitFor();
  await shot(desk, "18a-asignar");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await desk.getByRole("button", { name: "Productos (242)" }).waitFor();

  // Un producto pasa al segundo proveedor desde su propia ficha.
  await desk.goto(`${BASE}/productos`, { timeout: 120_000 });
  await desk.getByPlaceholder("SKU o nombre").fill("ARP-012");
  await desk.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  await desk.getByRole("button", { name: "Editar" }).click();
  await desk.getByRole("dialog").getByLabel("Proveedor").selectOption({ label: "Pernos del Sur" });
  await shot(desk, "18b-ficha");
  await desk.getByRole("button", { name: "Guardar cambios" }).click();
  await desk.getByText("Proveedor: Pernos del Sur").waitFor();

  await desk.goto(`${BASE}/compras`, { timeout: 120_000 });
  await desk.getByLabel("Proveedor").selectOption({ label: "Pernos del Sur" });
  await search.click();
  await desk.getByRole("listbox").getByRole("option").first().waitFor();
  assert((await desk.getByRole("listbox").getByRole("option").count()) === 1, "solo debe salir el producto de ese proveedor");
  await shot(desk, "18c-solo-suyos");
  await search.press("Enter");
  await desk.getByLabel("Proveedor").selectOption({ label: "Proveedor de prueba" });
  await desk.getByText("Se quitaron de la orden 1 producto").waitFor();
  await search.click();
  await search.fill("arandela 1/4");
  await desk.getByRole("listbox").getByRole("option").first().waitFor();
  console.log("coincidencias:", await desk.getByRole("listbox").getByRole("option").count());
  await search.scrollIntoViewIfNeeded();
  await shot(desk, "18-buscador");
  await search.press("Enter");
  await desk.getByRole("listbox").waitFor({ state: "detached" });
  await desk.waitForFunction(() => document.activeElement?.id.startsWith("cantidad-"));
  await desk.keyboard.type("500");
  await desk.keyboard.press("Enter");
  assert((await desk.evaluate(() => document.activeElement?.id)) === "buscar-producto", "Enter debe volver al buscador");
  await desk.keyboard.type("chipboard 4x40");
  await desk.getByRole("listbox").getByRole("option").first().waitFor();
  await desk.keyboard.press("ArrowDown");
  await desk.keyboard.press("Enter");
  await desk.waitForFunction(() => document.querySelectorAll("input[id^=cantidad-]").length === 2);
  await search.click();
  await search.fill("zzzz");
  await desk.getByText("Ningún producto coincide").waitFor();
  await search.press("Escape");
  await search.blur();
  await search.click();
  await desk.getByRole("button", { name: "Tarugos y anclajes" }).click();
  await desk.getByRole("listbox").getByRole("option").first().waitFor();
  await shot(desk, "19-categoria");
  await desk.getByRole("listbox").getByRole("option").first().click();
  await desk.waitForFunction(() => document.querySelectorAll("input[id^=cantidad-]").length === 3);
  await desk.getByRole("button", { name: /^Quitar / }).last().click();
  await shot(desk, "20-orden");
  await desk.getByRole("button", { name: "Guardar orden" }).click();
  await desk.getByText(/Orden .* guardada/).waitFor();
});

await step("buscador de productos en el kardex y en celular", async () => {
  await desk.goto(`${BASE}/kardex`, { timeout: 120_000 });
  const search = desk.getByRole("combobox", { name: "Producto" });
  await search.click();
  await search.fill("arandela pesada 1/2");
  await desk.getByRole("listbox").getByRole("option").first().click();
  assert((await search.inputValue()).startsWith("Arandela plana pesada"), await search.inputValue());
  await desk.getByText("Saldo inicial").first().waitFor();
  await shot(desk, "21-kardex");
  await desk.setViewportSize({ width: 390, height: 844 });
  await desk.goto(`${BASE}/compras`, { timeout: 120_000 });
  const add = desk.getByRole("combobox", { name: "Agregar producto" });
  await desk.getByLabel("Proveedor").selectOption({ label: "Proveedor de prueba" });
  await add.scrollIntoViewIfNeeded();
  await add.click();
  await add.fill("arandela");
  await desk.getByRole("listbox").getByRole("option").first().waitFor();
  await shot(desk, "22-buscador-cel");
  const box = await desk.getByRole("listbox").boundingBox();
  assert(box && box.x >= 0 && box.x + box.width <= 390, `la lista se sale de la pantalla: ${JSON.stringify(box)}`);
  await desk.setViewportSize({ width: 1280, height: 800 });
});

await step("el menú entero se ve sin desplazar", async () => {
  await desk.goto(`${BASE}/panel`, { timeout: 120_000 });
  await desk.locator("aside").getByRole("link", { name: "Usuarios" }).waitFor();
  const [content, visible] = await desk.locator("aside nav").evaluate((nav) => [nav.scrollHeight, nav.clientHeight]);
  await shot(desk, "17-menu");
  assert(content <= visible + 1, `el menú no cabe: ${content} > ${visible}`);
});

console.log("ERRORES DE NAVEGADOR:", JSON.stringify([...new Set(problems)].slice(0, 15)));
console.log("PASOS CON FALLA:", failed);
await browser.close();
process.exit(failed ? 1 : 0);
