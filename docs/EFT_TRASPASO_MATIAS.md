# Acta de trabajo y traspaso — Matías

> Documento inicial de M4. Completar y validar en M5 antes de entregar a Hana.

## Repositorios oficiales

- Backend: https://github.com/hanaeruu/Vet-San-Marcos-Backend
- Frontend: https://github.com/DC-mati/Vet-San-Marcos-React

## Ramas de trabajo

- Backend: `mati-eft-base`
- Frontend: `mati-eft-base`
- Rama oficial de referencia: `main` en ambos repositorios.

Estas ramas contienen trabajo para revisión. No se ha realizado un merge a `main` ni un despliegue de este trabajo a AWS.

## Commits de implementación registrados

| Repositorio | Fase | Commit |
|---|---|---|
| Backend | M1 — Bootstrap de administrador | `c5de5f4` |
| Backend | M2 — API de contacto | `56fc5db` |
| Frontend | M3 — Formulario de contacto conectado a API | `198d365` |
| Backend | M4 — Documentación | Pendiente |

En M5 se deben registrar los SHAs completos, autores, fechas y estado final de cada repositorio.

## Pull Requests

**Rama destino de ambos PR: main.** La rama mati-eft-base es únicamente la rama de origen para revisión.


- Backend: pendiente de crear o confirmar.
  https://github.com/hanaeruu/Vet-San-Marcos-Backend/compare/main...mati-eft-base?expand=1
- Frontend: pendiente de crear o confirmar.
  https://github.com/DC-mati/Vet-San-Marcos-React/compare/main...mati-eft-base?expand=1

Los enlaces anteriores abren el formulario para proponer un Pull Request; no significan que el PR ya exista.

## Bootstrap de administrador

- Script: `scripts/crear-admin.js`
- Comando: `npm run crear-admin`
- Seguridad: ejecución controlada, contraseña oculta, bcrypt y protección frente a bases remotas.
- Verificación final de pruebas y configuración: pendiente de repetir en M5.

## Contacto

- Migración: `db/migrations/contacto.sql`
- Tabla: `mensaje_contacto`
- API: `POST /api/v1/contacto`, `GET /api/v1/contacto` y `PATCH /api/v1/contacto/{id}/estado`.
- El envío público persiste en PostgreSQL. La consulta y actualización de mensajes requieren rol administrador.
- El formulario React utiliza Axios y no almacena mensajes en `localStorage`.

## Evidencias y validaciones registradas

- Backend: suite de 36 pruebas aprobadas en la validación de M2; repetir en M5.
- Frontend: 24 pruebas aprobadas; lint con cero errores y build exitoso en M3.
- PostgreSQL: persistencia de mensajes de contacto probada en base local aislada.
- Panel local: consultas de servicios y citas verificadas después de aplicar el esquema SQL local.
- Swagger en la rama backend: 27 operaciones distribuidas en 18 rutas, según recuento de M4.

En M5 se deben repetir las pruebas y registrar las salidas finales, los SHAs completos y las evidencias sin datos personales.

## Dependencias y precauciones de integración

- Revisar los cambios con Hana antes de integrar.
- Comprobar colisiones y orden de migraciones antes de aplicar SQL en otra base.
- No copiar datos locales de prueba a producción.
- No desplegar en AWS ni modificar RDS desde esta entrega.
- Mantener credenciales, `.env`, certificados, respaldos y tokens fuera de Git.

## Pendientes de cierre del equipo

- **Drive (documentos EFT):** pendiente de Hana; agregar URL final y comprobar acceso de lectura.
- **Video MP4 EFT:** pendiente de Hana; agregar URL final después de grabar y comprobar acceso de lectura.
- **Documentos finales, capturas y cobertura:** completar y revisar en M5.
