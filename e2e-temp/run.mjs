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

await step("abrir tienda desde la API", async () => {
  token = (await api("/api/auth/login", { method: "POST", body: { email: "admin@kardex.pe", password: "admin123" } })).data.token;
  assert((await api("/api/orders")).status === 401, "los pedidos deben exigir sesión");
  const saved = await api("/api/store-admin/settings", {
    method: "PATCH",
    token,
    body: { enabled: true, storeName: "El Andamio", whatsapp: "987654321", yapeNumber: "987654321", plinNumber: "", payeeName: "Ferretería de prueba", bankAccount: "", codEnabled: true, deliveryEnabled: true, deliveryFee: 8, freeDeliveryFrom: 150, deliveryArea: "Cercado", pickupAddress: "Av. Ejemplo 123" },
  });
  assert(saved.status === 200, `ajustes: ${saved.status} ${JSON.stringify(saved.data)}`);
  const catalogue = (await api("/api/store")).data;
  console.log("productos publicados:", catalogue.products.length);
  assert(!JSON.stringify(catalogue).includes('"cost"'), "el catálogo no debe traer costos");
});

const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(phone, "celular");

await step("cliente compra desde el celular con Yape y constancia", async () => {
  await phone.goto(`${BASE}/tienda`, { timeout: 120_000 });
  await phone.locator(".t-card").first().waitFor();
  await shot(phone, "1-tienda");
  await phone.locator(".t-add:not([disabled])").first().click();
  await phone.locator(".t-add:not([disabled])").first().click();
  await phone.locator(".t-bar-button").click();
  await phone.locator(".t-drawer .t-primary").click();
  const form = phone.getByRole("dialog");
  await form.getByLabel("Tu nombre").fill("Cliente de prueba");
  await form.getByLabel("Celular").fill("912 345 678");
  await form.getByLabel("Dirección de entrega").fill("Jr. Los Pinos 456");
  await form.locator(".t-upload input").setInputFiles({ name: "yape.png", mimeType: "image/png", buffer: await phone.screenshot() });
  await form.locator(".t-voucher img").waitFor();
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Enviar pedido" }).click();
  await phone.waitForURL("**/tienda/pedido/**", { timeout: 120_000 });
  await phone.locator(".t-receipt").waitFor();
  await shot(phone, "2-seguimiento");
});

await step("la tienda muestra el dibujo correcto", async () => {
  await phone.goto(`${BASE}/tienda`);
  await phone.locator(".t-card").first().waitFor();
  await shot(phone, "9-tienda-iconos");
});

const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
watch(desk, "admin");
const review = () => desk.getByRole("button", { name: "Revisar pedido" }).first().click();
const press = async (name) => {
  await desk.getByRole("button", { name }).click();
  await desk.getByRole("dialog").waitFor({ state: "detached" });
};

await step("administrador inicia sesión", async () => {
  await desk.goto(`${BASE}/login`, { timeout: 120_000 });
  await desk.locator('input[type="email"]').fill("admin@kardex.pe");
  await desk.locator('input[type="password"]').fill("admin123");
  await desk.locator('form button[type="submit"]').click();
  await desk.waitForURL("**/panel", { timeout: 120_000 });
});

await step("confirma el pago y entrega el pedido", async () => {
  await desk.goto(`${BASE}/pedidos`, { timeout: 120_000 });
  await desk.getByRole("button", { name: "Revisar pedido" }).first().waitFor();
  await shot(desk, "3-pedidos");
  await review();
  await desk.getByAltText("Constancia enviada por el cliente").waitFor();
  await shot(desk, "4-detalle");
  await press("Confirmar pago");
  await desk.getByRole("button", { name: "En curso" }).click();
  for (const action of ["Marcar preparado", "Salió a reparto", "Marcar entregado"]) {
    await review();
    await press(action);
  }
});

await step("contraentrega con vuelto", async () => {
  // El producto más barato, para que el pedido sí pague delivery (menos de S/ 150).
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
  await shot(desk, "5-entrega-vuelto");
  await press("Marcar entregado");
});

await step("ajustes, catálogo y promociones", async () => {
  await desk.goto(`${BASE}/tienda-online`, { timeout: 120_000 });
  await desk.getByRole("button", { name: "Guardar ajustes" }).click();
  await desk.getByText("Ajustes guardados").waitFor();
  await shot(desk, "6-ajustes");
  await desk.getByRole("button", { name: "Catálogo" }).click();
  await desk.getByRole("button", { name: "Editar" }).first().click();
  await desk.getByRole("dialog").getByLabel("Descripción corta").fill("Producto de prueba");
  await press("Guardar");
  await desk.getByRole("button", { name: "Promociones" }).click();
  await desk.getByLabel("Código").fill("obra10");
  await desk.getByRole("button", { name: "Crear" }).click();
  await desk.getByText("OBRA10", { exact: true }).waitFor();
});

await step("venta manual con vuelto", async () => {
  await desk.goto(`${BASE}/ventas`, { timeout: 120_000 });
  await desk.locator("button:has(span.font-mono):not([disabled])").first().click();
  await desk.getByLabel("Recibido (S/)").fill("1");
  await desk.getByText("Falta dinero").waitFor();
  assert(await desk.getByRole("button", { name: "Registrar venta" }).isDisabled(), "debe bloquear si falta dinero");
  await desk.getByLabel("Recibido (S/)").fill("5000");
  await shot(desk, "7-venta");
  await desk.getByRole("button", { name: "Registrar venta" }).click();
  await desk.getByText("Vuelto a entregar").waitFor();
  await shot(desk, "8-venta-lista");
});

await step("la caja registra los cobros", async () => {
  const movements = (await api("/api/cash", { token })).data;
  console.log("movimientos:", JSON.stringify(movements.map((m) => [m.concept, m.method, m.amount])));
  assert(movements.filter((m) => m.concept.startsWith("Delivery pedido")).length >= 1, "falta el cobro del delivery");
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
