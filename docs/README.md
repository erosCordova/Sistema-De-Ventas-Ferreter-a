# KARDEX · Documentación técnica

Sistema de gestión comercial (ERP ligero) para distribuidoras y ferreterías. Cubre el ciclo
comercial completo —compra, venta, devolución, caja e inventario— sobre PostgreSQL, con API REST
protegida por JWT y roles.

- [1. Arquitectura](#1-arquitectura)
- [2. Instalación local](#2-instalación-local)
- [3. Variables de entorno](#3-variables-de-entorno)
- [4. Roles y permisos](#4-roles-y-permisos)
- [5. Modelo de datos](#5-modelo-de-datos)
- [6. Reglas de negocio](#6-reglas-de-negocio)
- [7. API REST](#7-api-rest)
- [8. Pruebas](#8-pruebas)
- [9. Despliegue: Render + Vercel](#9-despliegue-render--vercel)
- [10. Operación y mantenimiento](#10-operación-y-mantenimiento)
- [11. Solución de problemas](#11-solución-de-problemas)

---

## 1. Arquitectura

```
┌────────────────────────┐        HTTPS + JWT         ┌──────────────────────────┐
│  Frontend (Vercel)     │ ─────────────────────────► │  Backend (Render)        │
│  Next.js 16 · React 19 │   NEXT_PUBLIC_API_URL      │  Route handlers /api/*   │
│  TanStack Query · TW4  │ ◄───────────────────────── │  services · schemas      │
└────────────────────────┘                            └────────────┬─────────────┘
                                                                   │ Drizzle ORM
                                                                   ▼
                                                        ┌──────────────────────────┐
                                                        │ PostgreSQL (Render)      │
                                                        └──────────────────────────┘
```

Capas del backend:

| Capa | Ubicación | Responsabilidad |
| --- | --- | --- |
| API | `src/app/api/**/route.ts` | HTTP, CORS, autenticación, serialización |
| Core | `src/core/*` | entorno, JWT, errores, dinero/IGV, fechas, envoltorio HTTP |
| Schemas | `src/schemas/*` | validación de entrada con Zod |
| Services | `src/services/*` | reglas de negocio y transacciones |
| Datos | `src/db/*` | esquema Drizzle, conexión, bootstrap y semilla |

El frontend no accede a la base de datos: **todas** las operaciones pasan por la API.
Un único build de Next.js sirve frontend y API; en producción el frontend apunta al backend de
Render con `NEXT_PUBLIC_API_URL` (si la variable no existe, usa el `/api` del mismo origen).

## 2. Instalación local

Requisitos: Node.js ≥ 20.9.

```bash
npm install
npm run dev
```

- Si **no** defines `DATABASE_URL`, se usa **PGlite** (PostgreSQL compilado a WASM) en `.data/pglite`.
  No requiere instalar nada más y soporta las mismas consultas, transacciones y bloqueos.
- Si defines `DATABASE_URL`, se conecta a ese PostgreSQL (local, Render, Neon, Supabase…).

En ambos casos, el primer request crea el esquema y carga la semilla si la base está vacía
(controlado por `KARDEX_AUTO_SETUP` y `KARDEX_SEED_DEMO`).

```bash
npm run db:seed     # fuerza la inicialización contra http://127.0.0.1:3000
npm run db:check    # diagnóstico (health + estado de la base)
```

### Cuentas de demostración

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Administrador | `admin@kardex.pe` | `admin123` |
| Vendedor | `ventas@kardex.pe` | `ventas123` |
| Almacenero | `almacen@kardex.pe` | `almacen123` |

## 3. Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `DATABASE_URL` | producción | Cadena de conexión PostgreSQL. Vacía ⇒ PGlite local. |
| `JWT_SECRET` | producción | Secreto HS256 para firmar tokens (`openssl rand -base64 32`). |
| `JWT_TTL` | no | Vigencia del token (por defecto `12h`). |
| `CORS_ORIGIN` | recomendada | Orígenes permitidos, separados por coma. Vacío ⇒ cualquiera. |
| `KARDEX_AUTO_SETUP` | no | `true` (por defecto) aplica el esquema al arrancar. |
| `KARDEX_SEED_DEMO` | no | `true` (por defecto) siembra datos demo si la base está vacía. |
| `NEXT_PUBLIC_API_URL` | en Vercel | URL pública del backend. Se incrusta en el bundle. |
| `PG_POOL_MAX` | no | Tamaño del pool de conexiones (por defecto 5). |
| `PGLITE_DIR` | no | Directorio de PGlite en desarrollo (por defecto `.data/pglite`). |

Plantilla completa en [`.env.example`](../.env.example).

## 4. Roles y permisos

| Módulo / acción | admin | vendedor | almacenero |
| --- | :---: | :---: | :---: |
| Panel, Kardex, Caja (lectura) | ✅ | ✅ | ✅ |
| Registrar venta | ✅ | ✅ | ❌ |
| Registrar compra | ✅ | ❌ | ✅ |
| Productos: crear/editar/ajustar | ✅ | ❌ | ✅ |
| Proveedores: crear/editar | ✅ | ❌ | ✅ |
| Devoluciones | ✅ | ✅ | ✅ |
| Movimiento manual de caja | ✅ | ❌ | ❌ |
| Usuarios | ✅ | ❌ | ❌ |

La autorización se aplica en el servidor (`api(handler, { roles: [...] })`); la interfaz solo
oculta acciones.

## 5. Modelo de datos

| Tabla | Propósito | Campos clave |
| --- | --- | --- |
| `users` | Cuentas y roles | `email` único, `password_hash` (bcrypt), `role` |
| `suppliers` | Proveedores | `ruc` único, contacto, dirección |
| `products` | Catálogo e inventario | `sku` único, `price`, `cost` (promedio), `stock`, `min_stock` |
| `sales` | Comprobantes de venta | `number` (`B001-000001`), `subtotal`, `igv`, `total`, `method`, `status` |
| `sale_items` | Detalle de venta | `quantity`, `unit_price`, `line_subtotal`, `unit_cost` (costo al momento) |
| `purchases` | Comprobantes de compra | `number` (`F001-000001`), `supplier_id`, totales, `status` |
| `purchase_items` | Detalle de compra | `quantity`, `unit_cost`, `line_subtotal` |
| `returns` | Devoluciones | `type` (`venta`/`compra`), `reference_id`, `reason`, `total` |
| `return_items` | Detalle de devolución | `quantity`, `unit_price`, `line_subtotal` |
| `cash_movements` | Caja | `kind` (`ingreso`/`egreso`), `method`, `amount`, `source` |
| `kardex_movements` | Kardex valorizado | `kind`, `quantity`, `balance`, `unit_cost`, `total_value`, `reference_type` |

Enumeraciones PostgreSQL: `user_role`, `sale_status`, `purchase_status`, `return_type`,
`cash_kind`, `cash_method`, `cash_source`, `kardex_kind`, `kardex_ref`.

Índices relevantes: `users(email)`, `suppliers(ruc)`, `products(sku)`, `products(name)`,
`sales(number)`, `sales(created_at)`, `purchases(created_at)`, `cash_movements(created_at)`,
`kardex_movements(product_id, created_at)`, `returns(type, reference_id)`.

## 6. Reglas de negocio

**IGV.** Los precios del catálogo y los costos se registran **sin IGV**. Cada documento calcula:

```
subtotal = Σ redondeo2(cantidad × precio_unitario)
igv      = redondeo2(subtotal × 0,18)
total    = redondeo2(subtotal + igv)
```

**Costo promedio ponderado** (al comprar):

```
nuevo_costo = (stock_actual × costo_actual + cantidad × costo_compra) / (stock_actual + cantidad)
```

**Ventas.** En una transacción: se bloquean las filas de producto (`SELECT … FOR UPDATE`), se valida
stock y estado activo, se insertan cabecera y detalle, se numera (`B001-000001`), se descuenta stock,
se registra un movimiento de Kardex de salida (con el costo promedio vigente) y un ingreso de caja
con el método elegido. Si el stock es insuficiente responde `409` con `available`/`requested`.

**Compras.** Bloquea productos, calcula el nuevo costo promedio, incrementa stock, numera
(`F001-000001`), registra Kardex de entrada valorizado y egreso de caja.

**Devoluciones.** Valida que el documento exista y esté vigente, y que la cantidad no exceda lo
pendiente (`vendido/comprado − ya devuelto`). Devolución de venta: reingresa stock, Kardex de
entrada y egreso de caja (reembolso). Devolución de compra: retira stock (valida disponibilidad),
Kardex de salida e ingreso de caja. Si se devuelve todo el documento, el comprobante pasa a
`anulada`.

**Ajustes de inventario.** Requieren motivo (≥ 4 caracteres) y quedan en el Kardex como
entrada/salida con `reference_type = 'ajuste'`; nunca permiten stock negativo.

**Numeración.** Se genera dentro de la transacción a partir del `id`: `B001-` (ventas),
`F001-` (compras), `D001-` (devoluciones) + 6 dígitos.

**Anulación contable.** Las ventas anuladas no suman al panel ni al ranking, pero sus movimientos
de caja y Kardex permanecen como traza.

## 7. API REST

Base: `https://<backend>/api`. Todas las respuestas son JSON. Autenticación:
`Authorization: Bearer <token>`.

### Autenticación

| Método | Ruta | Notas |
| --- | --- | --- |
| `POST` | `/auth/login` | `{ email, password }` ⇒ `{ token, user }` |
| `GET` | `/auth/me` | Sesión vigente (revalida usuario activo) |
| `GET` | `/health` | Estado del servicio y de la base (público) |

### Catálogo e inventario

| Método | Ruta | Notas |
| --- | --- | --- |
| `GET` | `/products?search=&category=&lowStock=&includeInactive=` | `{ data, categories }` |
| `POST` | `/products` | admin, almacenero |
| `GET` | `/products/{id}` | Detalle |
| `PATCH` | `/products/{id}` | admin, almacenero |
| `POST` | `/products/{id}/adjust` | `{ quantity, reason }` (negativo = salida) |
| `GET` | `/suppliers?search=` | Directorio |
| `POST` · `PATCH` | `/suppliers` · `/suppliers/{id}` | admin, almacenero |
| `GET` | `/kardex?limit=` | Últimos movimientos globales |
| `GET` | `/kardex/{productId}?from=&to=` | Ficha completa + totales |

### Operaciones

| Método | Ruta | Notas |
| --- | --- | --- |
| `GET` | `/sales?from=&to=&status=&search=&limit=` | Historial con detalle |
| `POST` | `/sales` | admin, vendedor |
| `GET` | `/sales/{id}` | Comprobante |
| `GET` | `/purchases?from=&to=&status=&search=` | Historial |
| `POST` | `/purchases` | admin, almacenero |
| `GET` | `/purchases/{id}` | Comprobante |
| `GET` | `/returns?from=&to=&type=` | Historial |
| `POST` | `/returns` | `{ type, referenceId, reason, method, items[] }` |
| `GET` | `/cash?from=&to=&method=&kind=` | Movimientos |
| `POST` | `/cash` | Solo admin: `{ kind, method, amount, concept }` |
| `GET` | `/cash/summary?from=&to=` | Totales por método y neto |
| `GET` | `/dashboard` | Métricas del panel |
| `GET` | `/users` · `POST` `/users` · `PATCH` `/users/{id}` | Solo admin |

### Ejemplos

```bash
# Login
TOKEN=$(curl -s -X POST https://kardex-api.onrender.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@kardex.pe","password":"admin123"}' | jq -r .token)

# Venta de 2 unidades del producto 14
curl -s -X POST https://kardex-api.onrender.com/api/sales \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"customerName":"Obras SAC","customerDoc":"20111222333","method":"yape",
       "items":[{"productId":14,"quantity":2}]}'

# Compra de 10 unidades a costo 5.60
curl -s -X POST https://kardex-api.onrender.com/api/purchases \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"supplierId":2,"documentType":"Factura","method":"transferencia",
       "items":[{"productId":14,"quantity":10,"unitCost":5.6}]}'

# Kardex del producto
curl -s "https://kardex-api.onrender.com/api/kardex/14" -H "Authorization: Bearer $TOKEN"
```

### Formato de error

```json
{ "error": { "message": "Stock insuficiente de Foco LED 9W E27: disponible 3, solicitado 5",
             "code": "conflicto",
             "details": { "productId": 14, "available": 3, "requested": 5 } } }
```

Códigos: `400` solicitud inválida · `401` sin sesión · `403` sin permisos · `404` no encontrado ·
`409` conflicto de negocio · `422` validación · `500` interno · `503` base no disponible.

## 8. Pruebas

```bash
npm test
```

Vitest levanta **Postgres real en memoria (PGlite)**, aplica el esquema y ejecuta la misma capa de
servicios que la API:

- `tests/money.test.ts` — redondeo monetario, IGV y costo promedio ponderado.
- `tests/integration.test.ts` — autenticación, ajuste de stock, compra con recálculo de costo,
  venta con IGV, bloqueo por stock insuficiente, devolución total (anulación + reembolso),
  protección contra sobredevolución, métricas del panel y caja.

Cobertura actual: 18 pruebas en verde.

## 9. Despliegue: Render + Vercel

### 9.1 Base de datos en Neon + backend en Render

La base de datos vive en **Neon** (PostgreSQL administrado, sin caducidad en el plan gratuito).
[`render.yaml`](../render.yaml) define **solo el servicio web**, sin `databases:`:

```yaml
services:
  - type: web
    name: kardex-api
    runtime: node
    plan: free
    buildCommand: npm ci --include=dev && npm run build
    startCommand: npm run start -- --hostname 0.0.0.0 --port $PORT
    healthCheckPath: /api/health
    envVars:
      - key: DATABASE_URL
        sync: false        # se pega la cadena de Neon al crear el Blueprint
      - key: JWT_SECRET
        generateValue: true
```

Pasos:

1. **Neon** → crea el proyecto y la base `kardex` (región AWS us-west-2/Oregon, igual que Render).
   Copia la *connection string* con `?sslmode=require`.
2. **New +** → **Blueprint** en Render, importa el repositorio y usa la rama `main`.
3. Nombra el Blueprint (ej. `kardex`). Render pedirá el valor de `DATABASE_URL` porque tiene
   `sync: false`: pega ahí la cadena de Neon.
4. Render ejecuta `npm ci --include=dev && npm run build`, arranca con `next start` y valida
   `/api/health`. El primer request aplica el esquema y siembra los datos demo
   (`KARDEX_AUTO_SETUP=true`), sobre la base de Neon.
5. Copia la URL pública (`https://kardex-api.onrender.com`) y úsala en `NEXT_PUBLIC_API_URL`.
6. En **Environment** ajusta `CORS_ORIGIN` con el dominio final del frontend.

Notas del plan gratuito:

- El servicio de Render se suspende tras ~15 minutos sin tráfico; el primer request tarda ~30-60 s.
- La instancia tiene 512 MB de RAM: suficiente para este proyecto (build ~20 s).
- Neon gratuito: ~0,5 GB por proyecto y *scale to zero* (despierta en <1 s). No caduca, pero si el
  proyecto queda inactivo conviene revisar el panel de Neon. Exporta un backup con `pg_dump`
  cuando haya datos reales.
- No se crea ninguna base en Render, así que no se consume la única instancia gratuita de Postgres
  de Render (ni sus 30 días de caducidad).

### 9.2 Frontend en Vercel

1. **Add New → Project** e importa el repositorio. Framework detectado: **Next.js**.
2. Variables (Production y Preview):
   - `NEXT_PUBLIC_API_URL` = URL del backend en Render *(sin barra final)*.
   - `JWT_SECRET` = mismo valor de Render.
   - `DATABASE_URL` = cadena de Neon *(opcional; habilita el `/api` propio de Vercel como
     respaldo)*.
3. Deploy. Verifica que el login responda y que el panel cargue métricas.

> `NEXT_PUBLIC_API_URL` se incrusta en el build: al cambiarla hay que **redesplegar**.

### 9.3 Orden recomendado y checklist

1. Crear la base en Neon y desplegar Render apuntando a ella.
2. Obtener la URL y comprobar `GET /api/health` ⇒ `"status": "ok"`.
3. Configurar `NEXT_PUBLIC_API_URL` en Vercel y desplegar.
4. Fijar `CORS_ORIGIN` en Render con el dominio final de Vercel y redesplegar el backend.
5. Probar: login → panel con datos → registrar venta → ver Kardex y Caja.

## 10. Operación y mantenimiento

**Esquema.** `src/db/schema.ts` es la fuente de verdad. Para cambiarlo:

```bash
npm run db:generate   # drizzle-kit genera SQL en ./drizzle y lo embebe en src/db/generated/ddl.ts
git add drizzle src/db/generated/ddl.ts && git commit
```

El bootstrap aplica sentencias de forma idempotente (ignora `already exists`), de modo que el
despliegue no requiere ejecutar migraciones a mano.

**Respaldo.** `pg_dump "$DATABASE_URL" > kardex-$(date +%F).sql`.

**Seguridad.**

- Rota `JWT_SECRET` para invalidar todas las sesiones.
- Usa `CORS_ORIGIN` con dominios explícitos en producción.
- Cambia las contraseñas demo o desactiva `KARDEX_SEED_DEMO` antes de cargar datos reales.
- Las contraseñas se guardan con bcrypt (10 rondas); nunca se devuelven en las respuestas.

## 11. Solución de problemas

| Síntoma | Causa / solución |
| --- | --- |
| `Failed query: CREATE TYPE …` con `ENOENT` | Directorio de PGlite inexistente: se crea automáticamente; verifica permisos de escritura. |
| El frontend muestra “No se pudo conectar con la API” | `NEXT_PUBLIC_API_URL` vacía o incorrecta, o el backend de Render está dormido: abre `/api/health`. |
| Errores CORS en el navegador | Define `CORS_ORIGIN` en Render con el dominio exacto de Vercel (sin barra final). |
| `503` con `"database": { "ready": false }` | `DATABASE_URL` inválida o base suspendida/no creada. Revisa logs del servicio. |
| El panel no muestra ventas | Los comprobantes anulados no cuentan; verifica el estado y la fecha (UTC). |
| Sesión caduca rápido | Ajusta `JWT_TTL` (por defecto `12h`). |
| Build de Render falla por dependencias | Usa `npm ci --include=dev` (ya está en `render.yaml`). |
