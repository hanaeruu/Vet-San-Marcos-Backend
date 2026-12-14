# Acta de cierre — verificaciones EFT pendientes

**Fecha:** 14 de diciembre de 2026  
**Rama:** `mati-eft-base` (backend)  
**Autor:** Matías Soto (`mat.sotoz@duocuc.cl`)  
**Commit de referencia previo:** `e26dee7ea25fad309ad2f8938b0b6d09ffe0c9db`

## 1. Alcance de este cierre

Se abordan los tres hallazgos de la auditoría del 13 de diciembre de 2026:

1. Persistencia real del módulo contacto en PostgreSQL local.
2. Limitador de contacto detrás de Nginx / proxy inverso.
3. Bootstrap del primer administrador compatible con `vet_san_marcos_local`.

No se realizó merge a `main`, no se desplegó en AWS y no se modificó RDS.

## 2. Cambios técnicos incorporados

| Área | Archivos principales | Descripción |
|---|---|---|
| Proxy | `src/config/confiarProxy.js`, `src/app.js` | `TRUST_PROXY` (`false` o `loopback`). |
| Limitador | `src/middleware/limitarContacto.js`, `test/limitarContacto.proxy.test.js` | Clave por `req.ip`; pruebas HTTP de no elusión y clientes distintos. |
| Bootstrap | `scripts/bootstrapLocal.js`, `scripts/crear-admin.js` | Lista `BOOTSTRAP_DB_ALLOWLIST` con `vet_san_marcos_local` y `vet_san_marcos_mati_test`. |
| Verificación PG | `scripts/verificar-contacto-persistencia-local.js` | POST/GET/PATCH reales + limpieza de registros de prueba. |
| Documentación | `readme.md`, `.env.example` | Variables `TRUST_PROXY`, `BOOTSTRAP_DB_ALLOWLIST`, procedimiento de verificación. |

## 3. Resultados automáticos ejecutados (14-12-2026)

Comandos en clone temporal de `mati-eft-base`:

```text
npm test       → 41 pruebas, 41 aprobadas, 0 fallidas
npm run check  → Sintaxis correcta en 32 archivos
```

Frontend `DC-mati` @ `5013cc6` (sin cambios de código en este cierre):

```text
npm run test:run → 24/24
npm run lint     → 0 errores (11 advertencias)
npm run build    → OK (bundle JS ≈ 512 kB)
```

## 4. Persistencia real en PostgreSQL local

### Estado en esta sesión: **PENDIENTE de ejecución final**

En `vet_san_marcos_local` @ `127.0.0.1:5432` la tabla `mensaje_contacto` **no existía** (`to_regclass` = null).  
El usuario de aplicación `vet_app` no tiene permiso `CREATE` en el esquema `public`, por lo que la migración no puede aplicarse con las credenciales de la API.

### Procedimiento obligatorio (una vez, superusuario local)

```bash
psql -h 127.0.0.1 -p 5432 -U postgres -d vet_san_marcos_local -v ON_ERROR_STOP=1 -f db/migrations/contacto.sql
```

O definir en `.env` local (solo en la máquina, no versionar):

```env
EFT_MIGRATION_DB_USER=postgres
EFT_MIGRATION_DB_PASSWORD=<clave_superusuario_local>
```

### Verificación automatizada

```bash
npm run verificar-contacto-local
```

Comprueba:

- `POST /api/v1/contacto` → 201 y fila en `mensaje_contacto`.
- `GET /api/v1/contacto` sin token → 401; con cliente → 403; con admin → 200.
- `PATCH /api/v1/contacto/:id/estado` → 200 y estado persistido.
- `POST` inválido → 400.
- `/api/openapi.json` → 200.
- Borrado de registros con correo `eft-verificacion-contacto@example.test`.

Al completar, el script escribe `docs/EFT_VERIFICACION_CONTACTO_LOCAL.json`.

## 5. Variables de entorno (sin secretos)

| Variable | Uso |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Conexión de la API (local: `DB_SSL=false`). |
| `JWT_SECRET` | Mínimo 64 caracteres para pruebas con tokens reales. |
| `FRONTEND_URL` | Requerida por `src/app.js`. |
| `TRUST_PROXY` | `false` en desarrollo directo; `loopback` detrás de Nginx en EC2. |
| `BOOTSTRAP_ADMIN_ALLOWED` | `true` solo durante bootstrap local controlado. |
| `BOOTSTRAP_DB_ALLOWLIST` | Bases locales permitidas para `npm run crear-admin`. |
| `EFT_MIGRATION_DB_USER` / `EFT_MIGRATION_DB_PASSWORD` | Solo para aplicar `contacto.sql` con superusuario local en el script de verificación. |

## 6. Limitaciones conocidas

- El limitador sigue siendo en memoria del proceso Node (no Redis). Reiniciar Express reinicia contadores.
- `TRUST_PROXY=loopback` confía en `X-Forwarded-For` solo cuando la conexión TCP llega desde loopback (Nginx en la misma EC2).
- El bootstrap **no** debe ejecutarse en RDS ni con `NODE_ENV=production`.
- La verificación de persistencia **no** sustituye una migración aplicada en RDS.

## 7. SHA final

Registrar aquí tras el `git push` de este cierre:

- Backend `mati-eft-base`: **`0a9a6735c2ea60aa6717043fff853f0af4f16f30`** (publicado en `origin/mati-eft-base`; commit funcional previo `25dd3d0`).
- Frontend `mati-eft-base`: sin cambios en este cierre; sigue en **`5013cc6bdbb458aa5c08dd3e300640983ebc492b`**.

## 8. Integración posterior (Hana)

Integrar primero este commit en `main` del backend antes de fusionar fases A–D. Conflictos probables en `.env.example`, `.gitignore`, `src/app.js`, `src/config/db.js`, `src/openapi/especificacion.js` y `test/api.test.js` (merge-tree documentado en auditoría del 13-12-2026).