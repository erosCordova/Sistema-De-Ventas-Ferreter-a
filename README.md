# KARDEX · Sistema de Gestión Comercial

ERP ligero para distribuidoras mayoristas y ferreterías: **compras, ventas, devoluciones, caja e
inventario Kardex** sobre **PostgreSQL**, con API REST como única puerta de entrada,
autenticación JWT por roles y operaciones comerciales transaccionales.

> 📖 Documentación completa en [`docs/README.md`](docs/README.md): instalación, endpoints,
> estructura de la base de datos, reglas de negocio, despliegue y solución de problemas.

## Arranque rápido

```bash
npm install
npm run dev          # http://localhost:3000 abre la tienda; el personal entra por /login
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
| Resumen | `/panel` | Cifras del día, pagos por verificar, ventas de 7 días y productos por reponer |
| Pedidos | `/pedidos` | Verificar pago, preparar, repartir y entregar |
| Caja | `/ventas` | Venta en mostrador con vuelto, validación de stock y Kardex |
| Inventario y compras | `/compras` | Órdenes de compra, recepción y costo promedio ponderado |
| Productos | `/productos` | Catálogo, precios, stock mínimo y ajustes con motivo |
| Proveedores | `/proveedores` | Directorio con RUC y contacto |
| Devoluciones | `/devoluciones` | Reversa de ventas y compras con traza |
| Movimientos de caja | `/caja` | Ingresos/egresos por método, movimientos manuales (admin) |
| Kardex | `/kardex` | Ficha de almacén con saldo y valorización por movimiento |
| Reclamaciones | `/reclamaciones` | Libro de Reclamaciones: ver y responder |
| Ajustes de la tienda | `/tienda-online` | Datos de la empresa, cobros, entrega, catálogo y promociones |
| Usuarios | `/usuarios` | Cuentas y roles (solo administrador) |

## Stack

- **Frontend:** React 19 + TypeScript, Tailwind CSS v4, TanStack Query, Lucide React.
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

Arquitectura de producción ya conectada: **frontend Vercel**, **API Render** y **PostgreSQL Neon**.
El frontend consume Render mediante `NEXT_PUBLIC_API_URL`.

### Recursos de producción activos

| Componente | Recurso |
| --- | --- |
| Frontend | [https://kardex-sistema-ventas.vercel.app](https://kardex-sistema-ventas.vercel.app) |
| API | [https://kardex-api-pvg3.onrender.com](https://kardex-api-pvg3.onrender.com) |
| Healthcheck | [https://kardex-api-pvg3.onrender.com/api/health](https://kardex-api-pvg3.onrender.com/api/health) |
| Base de datos | Neon · proyecto **Kardex** · rama **production** · base **neondb** |
| Región Neon | AWS us-east-2 (Ohio) |
| Rama Git desplegada | `main` |

### Neon y Render

El servicio `kardex-api` ya tiene configurada la conexión privada `DATABASE_URL` hacia Neon,
con validación TLS `sslmode=verify-full`. Render mantiene `KARDEX_AUTO_SETUP=true` para
crear el esquema de forma idempotente y `KARDEX_SEED_DEMO=false` para impedir usuarios,
productos, ventas o movimientos ficticios en producción.

La primera inicialización creó únicamente el administrador `admin@kardex.pe`. La contraseña
temporal se entregó al propietario fuera del repositorio y las variables de bootstrap se limpiaron
después de crear la cuenta. No guardes contraseñas reales en este archivo.

### Vercel

El proyecto `kardex-sistema-ventas` está vinculado al mismo repositorio y despliega desde `main`.
La variable `NEXT_PUBLIC_API_URL` debe apuntar a `https://kardex-api-pvg3.onrender.com`.
Como se incrusta en el bundle del navegador, cualquier cambio de backend requiere una nueva
publicación del frontend.

Para replicar el entorno en otra cuenta, configura `DATABASE_URL`, `JWT_SECRET`,
`KARDEX_AUTO_SETUP`, `KARDEX_SEED_DEMO`, `INITIAL_ADMIN_EMAIL`,
`INITIAL_ADMIN_PASSWORD` y `CORS_ORIGIN` en Render. En producción usa una cadena de Neon
con `sslmode=verify-full`, un secreto JWT aleatorio de al menos 32 caracteres y una cuenta
administradora inicial única. Después de confirmar su creación, elimina la contraseña inicial
de las variables de Render.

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

## Tienda en línea

- **Clientes:** `/tienda` (catálogo, carrito, delivery o recojo, Yape, Plin, transferencia o contraentrega) y `/tienda/pedido/<enlace>` para seguir el pedido y guardar la nota de venta. Además: `/tienda/nosotros`, `/tienda/mis-pedidos` y `/tienda/reclamaciones`.
- **Administración:** *Pedidos* (verificar pago, preparar, repartir, entregar) y *Ajustes de la tienda* (empresa, cobros, delivery, catálogo y códigos de promoción).
- La tienda nace **cerrada**: complétala en *Ajustes de la tienda* y marca «Tienda abierta».
- Un pedido abierto reserva stock. La venta, el Kardex y la caja se registran al confirmar un pago adelantado o al entregar una contraentrega.

**Pendiente antes de vender al público:** política de privacidad y emisión electrónica SUNAT (lo que genera el sistema es una nota de venta, no un comprobante de pago).
