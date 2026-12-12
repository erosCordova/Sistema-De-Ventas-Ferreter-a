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
    console.log("PASO FALLA:", name, "->", String(error.message).split("\n").slice(0, 6).join(" | "));
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function shot(page, name, keepScroll = false) {
  if (!keepScroll) await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(700);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (wide > 1) console.log("DESBORDA:", name, wide);
  const data = (await page.screenshot({ type: "jpeg", quality: 55 })).toString("base64");
  for (let i = 0, n = 0; i < data.length; i += 3000, n++) console.log(`SHOT|${name}|${n}|${data.slice(i, i + 3000)}`);
}

function watch(page, label) {
  page.setDefaultTimeout(45_000);
  page.on("pageerror", (error) => problems.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`${label}: ${message.text().slice(0, 300)} ${message.location().url}`);
  });
}

const browser = await chromium.launch();
let token;

await step("configurar la tienda", async () => {
  token = (await api("/api/auth/login", { method: "POST", body: { email: "admin@kardex.pe", password: "admin123" } })).data.token;
  assert((await api("/api/orders")).status === 401, "los pedidos deben exigir sesión");
  assert((await api("/api/complaints")).status === 401, "las reclamaciones deben exigir sesión");
  assert((await api("/api/purchase-orders")).status === 401, "las órdenes deben exigir sesión");
  const saved = await api("/api/store-admin/settings", {
    method: "PATCH",
    token,
    body: {
      enabled: true, storeName: "El Andamio", whatsapp: "987654321", yapeNumber: "987654321", plinNumber: "987654322",
      payeeName: "Ferretería de prueba", bankAccount: "BCP 191-0000000-0-00", codEnabled: true, deliveryEnabled: true,
      deliveryFee: 8, freeDeliveryFrom: 150, deliveryArea: "Cercado y alrededores", pickupAddress: "Av. Ejemplo 123",
      about: "Ferretería de barrio con materiales de construcción, gasfitería, electricidad y pinturas.",
      openingHours: "Lunes a sábado, 8:00 a 19:00", businessName: "Ferretería de prueba S.A.C.", ruc: "20123456789",
      businessAddress: "Av. Ejemplo 123, Lima",
    },
  });
  assert(saved.status === 200, `ajustes: ${saved.status} ${JSON.stringify(saved.data)}`);
  const catalogue = (await api("/api/store")).data;
  assert(!JSON.stringify(catalogue).includes('"cost"'), "el catálogo no debe traer costos");
});

const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
const phone = await phoneContext.newPage();
watch(phone, "celular");

await step("la dirección principal abre la tienda, sin accesos del personal", async () => {
  await phone.goto(`${BASE}/`, { timeout: 120_000 });
  await phone.waitForURL("**/tienda");
  await phone.locator(".t-card").first().waitFor();
  assert((await phone.locator('a[href="/login"], a[href="/panel"]').count()) === 0, "la tienda no debe enlazar al panel");
  await shot(phone, "01-movil-catalogo");
});

await step("cliente compra desde el celular con Yape y constancia", async () => {
  await phone.locator(".t-add:not([disabled])").nth(0).click();
  await phone.locator(".t-add:not([disabled])").nth(0).click();
  await phone.locator(".t-bar-button").click();
  await shot(phone, "02-movil-carrito");
  await phone.locator(".t-drawer .t-primary").click();
  const form = phone.getByRole("dialog");
  await form.getByLabel("Tu nombre").fill("Cliente de prueba");
  await form.getByLabel("Celular").fill("912 345 678");
  await form.getByLabel("Dirección de entrega").fill("Jr. Los Pinos 456");
  await form.locator(".t-upload input").setInputFiles({ name: "yape.png", mimeType: "image/png", buffer: await phone.screenshot() });
  await form.locator(".t-voucher img").waitFor();
  await form.getByRole("checkbox").check();
  await shot(phone, "03-movil-pago");
  await form.getByRole("button", { name: "Confirmar pedido" }).click();
  await phone.waitForURL("**/tienda/pedido/**", { timeout: 120_000 });
  await phone.locator(".t-receipt").waitFor();
  await shot(phone, "04-movil-seguimiento");
});

await step("nosotros, mis pedidos y libro de reclamaciones", async () => {
  await phone.goto(`${BASE}/tienda/nosotros`, { timeout: 120_000 });
  await phone.getByText("Visítanos").waitFor();
  await shot(phone, "05-movil-nosotros");
  await phone.goto(`${BASE}/tienda/mis-pedidos`, { timeout: 120_000 });
  await phone.locator(".t-orders li").first().waitFor();
  await phone.getByText("Recibido").waitFor();
  await shot(phone, "06-movil-mis-pedidos");
  await phone.goto(`${BASE}/tienda/reclamaciones`, { timeout: 120_000 });
  await phone.getByLabel("Nombre completo").fill("Cliente de prueba");
  await phone.getByLabel("DNI o carné de extranjería").fill("12345678");
  await phone.getByLabel("Celular").fill("912345678");
  await phone.getByLabel("Correo").fill("cliente@ejemplo.pe");
  await phone.getByLabel("Domicilio").fill("Jr. Los Pinos 456");
  await phone.getByLabel("Descripción").fill("Bolsa de cemento");
  await phone.getByLabel("Detalle").fill("La bolsa llegó rota a la obra.");
  await phone.getByLabel("Qué solución pides").fill("Cambio del producto");
  await shot(phone, "07-movil-reclamo");
  await phone.getByRole("checkbox").check();
  await phone.getByRole("button", { name: "Enviar hoja" }).click();
  await phone.waitForURL("**/tienda/reclamaciones/*", { timeout: 120_000 });
  await phone.getByText("R-000001").waitFor();
  await shot(phone, "08-movil-constancia");
});

await step("el cliente no puede entrar al panel", async () => {
  await phone.goto(`${BASE}/panel`, { timeout: 120_000 });
  await phone.waitForURL("**/login");
  await phone.getByText("Ingreso del personal").waitFor();
  await shot(phone, "09-movil-ingreso");
});

const deskContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const desk = await deskContext.newPage();
watch(desk, "escritorio");

await step("tienda en computadora con carrito", async () => {
  await desk.goto(`${BASE}/tienda`, { timeout: 120_000 });
  await desk.locator(".t-card").first().waitFor();
  await desk.locator(".t-add:not([disabled])").nth(1).click();
  await desk.locator(".t-add:not([disabled])").nth(2).click();
  await shot(desk, "10-pc-tienda");
  await desk.setViewportSize({ width: 1100, height: 800 });
  await shot(desk, "11-laptop-tienda");
  await desk.setViewportSize({ width: 1440, height: 900 });
});

const review = () => desk.getByRole("button", { name: "Revisar pedido" }).first().click();
const press = async (name) => {
  await desk.getByRole("button", { name }).click();
  await desk.getByRole("dialog").waitFor({ state: "detached" });
};

await step("administrador inicia sesión y ve el resumen", async () => {
  await desk.goto(`${BASE}/login`, { timeout: 120_000 });
  await desk.locator('input[type="email"]').fill("admin@kardex.pe");
  await desk.locator('input[type="password"]').fill("admin123");
  await desk.locator('form button[type="submit"]').click();
  await desk.waitForURL("**/panel", { timeout: 120_000 });
  await desk.getByText("Hoy en la tienda").waitFor();
  await desk.getByRole("button", { name: "Ver imagen" }).waitFor();
  await shot(desk, "12-resumen");
  await desk.getByRole("button", { name: "Ver imagen" }).click();
  await desk.getByAltText("Constancia enviada por el cliente").waitFor();
  await desk.keyboard.press("Escape");
  await desk.getByRole("row").filter({ hasText: "Cliente de prueba" }).getByRole("button", { name: "Confirmar" }).click();
  await desk.getByText("No hay pedidos nuevos.").waitFor();
});

await step("prepara y entrega el pedido", async () => {
  await desk.goto(`${BASE}/pedidos?grupo=curso`, { timeout: 120_000 });
  await desk.getByRole("button", { name: "Revisar pedido" }).first().waitFor();
  await shot(desk, "13-pedidos");
  for (const action of ["Marcar preparado", "Salió a reparto", "Marcar entregado"]) {
    await review();
    await press(action);
  }
});

await step("contraentrega con vuelto", async () => {
  const product = (await api("/api/store")).data.products.filter((p) => p.available > 1).sort((a, b) => a.netPrice - b.netPrice)[0];
  const created = await api("/api/store/orders", {
    method: "POST",
    body: { customerName: "Segundo cliente", customerPhone: "923456789", deliveryType: "delivery", address: "Av. Los Álamos 900", paymentMethod: "contraentrega", acceptPrivacy: true, items: [{ productId: product.id, quantity: 1 }] },
  });
  assert(created.status === 200, `pedido: ${created.status} ${JSON.stringify(created.data)}`);
  await desk.goto(`${BASE}/pedidos`);
  await review();
  await press("Aceptar pedido");
  await desk.getByRole("button", { name: "En curso" }).click();
  for (const action of ["Marcar preparado", "Salió a reparto"]) {
    await review();
    await press(action);
  }
  await review();
  await desk.getByRole("dialog").getByLabel("Recibido (S/)").fill("500");
  await desk.getByRole("dialog").getByText("Vuelto", { exact: true }).waitFor();
  await shot(desk, "14-entrega-vuelto");
  await press("Marcar entregado");
});

await step("venta en caja con vuelto", async () => {
  await desk.goto(`${BASE}/ventas`, { timeout: 120_000 });
  const tiles = desk.locator('section[aria-label="Productos"] button:not([disabled])');
  await tiles.nth(0).click();
  await tiles.nth(1).click();
  await tiles.nth(1).click();
  await desk.getByLabel("Efectivo recibido (S/)").fill("1");
  await desk.getByText("Falta", { exact: true }).waitFor();
  assert(await desk.getByRole("button", { name: "Registrar venta" }).isDisabled(), "debe bloquear si falta dinero");
  await desk.getByLabel("Efectivo recibido (S/)").fill("5000");
  await shot(desk, "15-caja");
  await desk.setViewportSize({ width: 1100, height: 800 });
  await shot(desk, "15b-caja-laptop-chica");
  await desk.setViewportSize({ width: 1440, height: 900 });
  await desk.getByRole("button", { name: "Registrar venta" }).click();
  await desk.getByText("Vuelto a entregar").waitFor();
  await shot(desk, "16-caja-venta-lista");
});

await step("orden de compra: guardar y recibir", async () => {
  await desk.goto(`${BASE}/compras`, { timeout: 120_000 });
  const supplier = desk.locator("select").filter({ hasText: "Selecciona un proveedor" });
  await supplier.waitFor();
  await supplier.selectOption({ index: 1 });
  await desk.locator("li select").first().selectOption({ index: 1 });
  await desk.getByLabel("Cantidad").fill("5");
  await shot(desk, "17-compras");
  await desk.getByRole("button", { name: "Guardar orden" }).click();
  await desk.getByText("OC-000001", { exact: true }).waitFor();
  await desk.getByRole("button", { name: "Recibir", exact: true }).click();
  await desk.getByRole("button", { name: "Sumar al stock", exact: true }).click();
  await desk.getByText("Recibida", { exact: true }).waitFor();
  await desk.getByText("OC-000001", { exact: true }).scrollIntoViewIfNeeded();
  await shot(desk, "18-ordenes", true);
  await desk.goto(`${BASE}/compras?reponer=1,2`);
  await desk.locator("li select").nth(1).waitFor();
});

await step("responder una reclamación", async () => {
  await desk.goto(`${BASE}/reclamaciones`, { timeout: 120_000 });
  await desk.getByRole("button", { name: "Abrir" }).click();
  await desk.getByLabel("Respuesta de la tienda").fill("Cambiamos la bolsa mañana por la mañana.");
  await shot(desk, "19-reclamacion");
  await desk.getByRole("button", { name: "Guardar respuesta" }).click();
  await desk.getByRole("link", { name: "Enviar por correo" }).waitFor();
});

await step("ajustes, catálogo y promociones", async () => {
  await desk.goto(`${BASE}/tienda-online`, { timeout: 120_000 });
  await desk.getByRole("button", { name: "Guardar ajustes" }).waitFor();
  await shot(desk, "20-ajustes");
  await desk.getByRole("button", { name: "Guardar ajustes" }).click();
  await desk.getByText("Ajustes guardados").waitFor();
  await desk.getByRole("button", { name: "Catálogo", exact: true }).click();
  await desk.getByRole("button", { name: "Editar" }).first().click();
  await desk.getByRole("dialog").getByLabel("Descripción corta").fill("Producto de prueba");
  await press("Guardar");
  await desk.getByRole("button", { name: "Promociones" }).click();
  await desk.getByLabel("Código").fill("obra10");
  await desk.getByRole("button", { name: "Crear" }).click();
  await desk.getByText("OBRA10", { exact: true }).waitFor();
});

await step("resto de pantallas", async () => {
  for (const [path, name] of [["productos", "21"], ["proveedores", "22"], ["devoluciones", "23"], ["caja", "24"], ["kardex", "25"], ["usuarios", "26"]]) {
    await desk.goto(`${BASE}/${path}`, { timeout: 120_000 });
    await desk.locator("h1").first().waitFor();
    await desk.waitForLoadState("networkidle");
    await shot(desk, `${name}-${path}`);
  }
});

await step("panel desde el celular del personal", async () => {
  await desk.setViewportSize({ width: 390, height: 844 });
  await desk.goto(`${BASE}/panel`, { timeout: 120_000 });
  await desk.getByText("Hoy en la tienda").waitFor();
  await shot(desk, "27-movil-resumen");
  await desk.getByRole("button", { name: "Abrir menú" }).click();
  await shot(desk, "28-movil-menu");
  await desk.goto(`${BASE}/ventas`);
  await desk.locator('section[aria-label="Productos"] button').first().waitFor();
  await shot(desk, "29-movil-caja");
});

await step("la caja registra los cobros", async () => {
  const movements = (await api("/api/cash", { token })).data;
  console.log("movimientos:", JSON.stringify(movements.slice(0, 8).map((m) => [m.concept, m.method, m.amount])));
  assert(movements.some((m) => m.concept.startsWith("Delivery pedido")), "falta el cobro del delivery");
});

await step("bloquea intentos repetidos de contraseña", async () => {
  let last;
  for (let i = 0; i < 10; i++) {
    last = (await api("/api/auth/login", { method: "POST", body: { email: "nadie@kardex.pe", password: "incorrecta" } })).status;
  }
  assert(last === 429, `esperaba 429 y llegó ${last}`);
});

console.log("ERRORES DE NAVEGADOR:", JSON.stringify([...new Set(problems)].slice(0, 15)));
console.log("PASOS CON FALLA:", failed);
await browser.close();
process.exit(failed ? 1 : 0);
