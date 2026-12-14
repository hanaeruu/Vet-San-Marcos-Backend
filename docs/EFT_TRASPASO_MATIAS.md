# Acta de trabajo y traspaso — Matías

> Acta consolidada de M0 a M5. Actualización de cierre de verificaciones: 14 de diciembre de 2026 (`docs/EFT_ACTA_CIERRE_VERIFICACIONES.md`).

## 1. Repositorios oficiales

- Backend: https://github.com/hanaeruu/Vet-San-Marcos-Backend
- Frontend: https://github.com/DC-mati/Vet-San-Marcos-React

## 2. Ramas y estado de integración

- Backend: `mati-eft-base`
- Frontend: `mati-eft-base`
- Rama principal y predeterminada: `main` en ambos repositorios.
- Las ramas `mati-eft-base` están publicadas y sincronizadas con sus respectivas ramas remotas.
- En la última verificación, ambos árboles de trabajo estaban limpios.
- No se ha realizado merge a `main`.
- No se ha desplegado este trabajo a AWS ni se ha modificado RDS.

## 3. Historial de implementación

Todos los commits siguientes fueron creados por Matias Soto.

| Repositorio | Fase | Commit | Fecha registrada por Git |
|---|---|---|---|
| Backend | M1 — Bootstrap seguro de administrador | `c5de5f411a78879acc19c80333986cd059924d44` | 2026-12-08 15:26:21 -03:00 |
| Backend | M2 — API de contacto | `56fc5db574309a580c3d36346a6c1b8fe39b6e1a` | 2026-12-10 03:27:12 -03:00 |
| Frontend | M3 — Formulario de contacto conectado a API | `198d365fe784775cbac75bc46f61949e45dcb695` | 2026-12-10 23:09:14 -03:00 |
| Backend | M4 — Documentación y acta | `598247a8f83b1cf350cf4fb025deb7980342b100` | 2026-12-11 00:00:25 -03:00 |
| Frontend | M4 — README y reglas de Git | `5013cc6bdbb458aa5c08dd3e300640983ebc492b` | 2026-12-11 00:00:25 -03:00 |

Autor registrado en Git: `Matias Soto <mat.sotoz@duocuc.cl>`.

## 4. Resumen de cambios

### M1 — Bootstrap de administrador

- Script: `scripts/crear-admin.js`.
- Comando: `npm run crear-admin`.
- Validaciones de correo, contraseña y entorno.
- Protección frente a conexiones a bases de datos remotas y creación de un segundo administrador.
- Contraseña procesada con bcrypt.
- Pruebas automatizadas incluidas.

### M2 — API de contacto

- Migración: `db/migrations/contacto.sql`.
- Tabla: `mensaje_contacto`.
- `POST /api/v1/contacto`: recepción pública de mensajes.
- `GET /api/v1/contacto`: consulta protegida para administradores.
- `PATCH /api/v1/contacto/{id}/estado`: actualización protegida para administradores.
- Validaciones de datos, filtros, paginación y limitación de solicitudes.
- Persistencia en PostgreSQL.

### M3 — Integración del formulario

- Servicio frontend: `src/services/contactoService.js`.
- Formulario conectado al backend mediante Axios.
- Estados de carga y manejo de errores.
- Validaciones del formulario.
- Se eliminó la persistencia de mensajes de contacto en `localStorage`.

### M4 — Documentación y traspaso

- README del backend actualizado con instalación, configuración, API, Swagger y permisos SQL.
- README del frontend actualizado con rutas, módulos, configuración y comandos.
- `.gitignore` revisados en ambos repositorios.
- Acta centralizada en `backend/docs/EFT_TRASPASO_MATIAS.md`.
- Los enlaces de Drive y video se mantienen pendientes; no se inventaron URLs.

## 5. Validaciones finales de M5

Resultados de las ejecuciones locales realizadas el 10 y 11 de diciembre de 2026.

### Backend

- `npm test`: 41 pruebas aprobadas, 0 fallidas (incluye proxy/limitador y bootstrap `vet_san_marcos_local`).
- `npm run check`: sintaxis correcta en 32 archivos.
- Swagger: 27 operaciones distribuidas en 18 rutas.
- Migración y endpoints de contacto cubiertos por pruebas automatizadas.

### Frontend

- `npm run test:run`: 24 pruebas aprobadas en 14 archivos, 0 fallidas.
- `npm run lint`: 0 errores y 11 advertencias.
- `npm run build`: compilación exitosa.
- Vite informó que el bundle JavaScript principal supera los 500 kB (512,23 kB minificado). Es una advertencia de tamaño, no un fallo de compilación.

### Revisión Git

- `git diff --check`: sin errores en ambos repositorios; Git mostró únicamente avisos de conversión LF/CRLF en Windows.
- Se verificó que el SHA local coincide con el SHA publicado en `origin/mati-eft-base` para ambos repositorios.
- Ambos repositorios quedaron limpios y sincronizados.

### Verificación de base local

- Se comprobó persistencia de mensajes de contacto en PostgreSQL local.
- Se aplicó el esquema local de servicios y citas para resolver la ausencia de esas tablas en el entorno de pruebas.
- No se insertaron citas ficticias.
- Estas verificaciones corresponden al entorno local; no acreditan una migración ni despliegue en producción.

## 6. Pull Requests

La rama destino de ambos Pull Requests debe ser `main`. La rama de origen es `mati-eft-base`.

- Backend: pendiente de crear o confirmar.
  https://github.com/hanaeruu/Vet-San-Marcos-Backend/compare/main...mati-eft-base?expand=1
- Frontend: pendiente de crear o confirmar.
  https://github.com/DC-mati/Vet-San-Marcos-React/compare/main...mati-eft-base?expand=1

Los enlaces anteriores abren la comparación para crear un Pull Request. No constituyen evidencia de que los PR ya existan.

No realizar merge sin revisión y autorización de Hana.

## 7. Dependencias y precauciones de integración

- Revisar los cambios con Hana antes de integrar.
- Comprobar colisiones y orden de migraciones antes de aplicar SQL en otra base.
- Verificar que el rol PostgreSQL `vet_app` exista antes de ejecutar scripts que conceden permisos directamente a ese rol.
- La migración `contacto.sql` concede permisos condicionalmente si `vet_app` existe; si no existe, no concede esos permisos a otro usuario.
- No copiar datos locales de prueba a producción.
- No desplegar en AWS ni modificar RDS desde esta entrega.
- Mantener credenciales, `.env`, certificados, respaldos y tokens fuera de Git.

## 8. Pendientes de cierre del equipo

- **Drive (documentos EFT):** pendiente de Hana. Incorporar URL final y comprobar acceso de lectura.
- **Video MP4 EFT:** pendiente de Hana. Incorporar URL final después de grabar y comprobar acceso de lectura.
- **Documentos finales, capturas y cobertura:** completar y revisar con el equipo.
- **Pull Requests:** crear o confirmar ambos PR, verificando que la rama base sea `main`.
- **Revisión de integración:** esperar revisión de Hana antes de cualquier merge.

## 9. Estado de entrega

M0–M4 completadas y publicadas en `mati-eft-base` en ambos repositorios. Las validaciones técnicas locales de M5 indicadas en esta acta finalizaron correctamente, con las advertencias documentadas.

La entrega queda pendiente de los elementos del equipo indicados en la sección 8 y de la revisión de los Pull Requests. No se ha integrado el trabajo a `main` ni desplegado a producción.
