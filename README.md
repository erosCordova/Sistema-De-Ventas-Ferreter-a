# KARDEX · Sistema de Gestión Comercial

ERP ligero para distribuidoras mayoristas y ferreterías: **compras, ventas, devoluciones, caja e
inventario Kardex** sobre **PostgreSQL**, con API REST como única puerta de entrada,
autenticación JWT por roles y operaciones comerciales transaccionales.

> 📖 Documentación completa en [`docs/README.md`](docs/README.md): instalación, endpoints,
> estructura de la base de datos, reglas de negocio, despliegue y solución de problemas.

## Arranque rápido

```bash
npm install
npm run dev          # http://localhost:3000
```

En desarrollo local, el primer request crea el esquema y carga datos de demostración. Si no hay
`DATABASE_URL`, usa **PGlite** (PostgreSQL en WASM) en `.data/`, así que no hace falta instalar
un servidor de base de datos para desarrollar. En producción la semilla de demostración está
desactivada y nunca se crean las cuentas públicas de ejemplo.

Con PostgreSQL propio:

```bash
export DATABASE_URL="postgresql://usuario:clave@host:5432/kardex"
npm run dev          # crea tablas e inserta datos demo (idempotente)
```

**Cuentas de demostración para desarrollo local únicamente** (no se crean en producción):

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Administrador | `admin@kardex.pe` | `admin123` |
| Vendedor | `ventas@kardex.pe` | `ventas123` |
| Almacenero | `almacen@kardex.pe` | `almacen123` |

## Módulos

| Módulo | Ruta | Qué hace |
| --- | --- | --- |
| Panel | `/panel` | Cifras del día, gráfico de 7 días, stock mínimo, ranking |
| Ventas | `/ventas` | Boleta con IGV, validación de stock, caja y Kardex |
| Compras | `/compras` | Entrada de mercadería con costo promedio ponderado |
| Productos | `/productos` | Catálogo, precios, stock mínimo y ajustes con motivo |
| Proveedores | `/proveedores` | Directorio con RUC y contacto |
| Devoluciones | `/devoluciones` | Reversa de ventas y compras con traza |
| Caja | `/caja` | Ingresos/egresos por método, movimientos manuales (admin) |
| Kardex | `/kardex` | Ficha de almacén con saldo y valorización por movimiento |
| Usuarios | `/usuarios` | Cuentas y roles (solo administrador) |

## Stack

- **Frontend:** React 19 + TypeScript, Tailwind CSS v4, TanStack Query, Recharts, Lucide React.
- **API:** route handlers REST con separación `api / services / repositories / schemas / core`.
- **Datos:** PostgreSQL + Drizzle ORM (FK, checks, índices, transacciones con `SELECT … FOR UPDATE`),
  variables de entorno para toda credencial.
- **Pruebas:** Vitest con Postgres real embebido (PGlite) — 18 pruebas de reglas de negocio.

El navegador **nunca** consulta la base de datos: toda operación pasa por `/api/*`.

## Comandos

```bash
npm run dev        # desarrollo
npm run build      # build de producción
npm start          # servir el build
npm test           # pruebas (reglas de negocio + integración)
npm run typecheck  # TypeScript estricto
npm run lint       # ESLint
npm run db:seed    # fuerza la inicialización (esquema + demo) contra la API
npm run db:check   # diagnóstico del backend/base de datos desplegado
npm run db:generate # nueva migración Drizzle + DDL embebido
```

## Despliegue

Arquitectura desplegada: **backend en Render**, **PostgreSQL en Neon** y **frontend en Vercel**,
todo desde este mismo repositorio. El frontend consume la API mediante `NEXT_PUBLIC_API_URL`.

### 0. Base de datos en Neon

1. [neon.tech](https://neon.tech) → crea un proyecto (región **AWS us-west-2 / Oregon**, la misma de
   Render, para minimizar latencia) y una base llamada `kardex`.
2. En **Connect** copia la cadena:
   `postgresql://usuario:clave@ep-xxxx-pooler.us-west-2.aws.neon.tech/kardex?sslmode=require`
   (sirve tanto la *pooled* como la directa; el código ya fuerza TLS para hosts remotos).
3. Esa cadena es el valor de `DATABASE_URL` en el paso siguiente. El esquema y los datos demo se
   crean solos en el primer arranque.

### Inicialización segura del administrador en producción

En Render, configura `INITIAL_ADMIN_EMAIL` y `INITIAL_ADMIN_PASSWORD` como variables privadas
antes del primer arranque. Si la base está vacía, el backend crea únicamente esa cuenta con rol
administrador. Después de confirmar el primer acceso, elimina `INITIAL_ADMIN_PASSWORD` de Render.
La semilla de demostración está deshabilitada en producción.

### 1. Backend en Render (solo el servicio Node)

El archivo [`render.yaml`](render.yaml) define el Blueprint de **un único servicio web** (`kardex-api`);
no crea ninguna base de datos propia:

1. Entra a [dashboard.render.com](https://dashboard.render.com) → **New +** → **Blueprint**.
2. Conecta `erosCordova/Sistema-De-Ventas-Ferreter-a`, rama `main`.
3. Pon un nombre al Blueprint (ej. `kardex`) y, como `DATABASE_URL` está marcada `sync: false`,
   Render te pedirá **pegar la cadena de Neon** antes de desplegar. `JWT_SECRET` se genera solo.
4. Al terminar tendrás una URL tipo `https://kardex-api.onrender.com` y el healthcheck
   `/api/health` debe responder `{"status":"ok"}`.
5. Si cambias de base de datos después: **Environment** → `DATABASE_URL` → guardar (redespliega).

El primer request aplica el esquema y siembra los datos demo (`KARDEX_AUTO_SETUP=true`).

### 2. Frontend en Vercel

1. [vercel.com/new](https://vercel.com/new) → importa el repositorio (framework **Next.js**).
2. Variables de entorno:
   - `NEXT_PUBLIC_API_URL` = URL del backend en Render.
   - `DATABASE_URL` = cadena de conexión de `kardex-db` (opcional: permite usar la API del propio
     dominio de Vercel como respaldo).
   - `JWT_SECRET` = el mismo valor configurado en Render.
3. Deploy. El frontend queda disponible en `https://<proyecto>.vercel.app`.

> **Importante:** `NEXT_PUBLIC_API_URL` se incrusta en el bundle del navegador. Si cambias la URL
> del backend, vuelve a desplegar el frontend.

## Estructura

```
src/
├── app/
│   ├── (dashboard)/     # panel, ventas, compras, productos, proveedores…
│   ├── api/             # endpoints REST (auth, products, sales, purchases…)
│   ├── login/           # inicio de sesión
│   └── layout.tsx       # providers globales
├── components/          # UI (tabla, modal, tarjetas, toasts…)
├── core/                # env, JWT, errores, dinero/IGV, fechas, HTTP
├── db/                  # esquema Drizzle, cliente, bootstrap, seed
├── lib/                 # cliente de API, hooks TanStack Query, tipos, formato
├── schemas/             # validación Zod
└── services/            # reglas de negocio (ventas, compras, caja, kardex…)
```
