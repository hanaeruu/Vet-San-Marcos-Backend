# Informe técnico reutilizable | Evaluación 3

Grupo 9. Hanael Echeverría y Matías Soto.
Sistema: Veterinaria San Marcos.
Este texto resume la solución implementada para apoyar el informe final y la ERS. No reemplaza los enunciados del curso.

## 1. Propósito

La clínica necesita publicar su catálogo, registrar dueños, guardar mascotas y administrar citas. El navegador no es fuente de verdad: React presenta los datos y Express, con PostgreSQL, decide permisos, precios y estados.

## 2. Actores

| Actor | Descripción |
|---|---|
| Visitante | Consulta servicios activos sin cuenta. |
| Cliente (dueño) | Administra sus mascotas y sus citas. |
| Recepción | Confirma o cancela citas y mantiene el catálogo. |
| Veterinario | Atiende las citas que tiene asignadas. |
| Técnico | Consulta la agenda para el apoyo operativo. |
| Administrador | Gestiona cuentas, servicios, mascotas y citas. |

## 3. Requisitos funcionales y evidencia

| Requisito | Endpoint | Respuesta principal |
|---|---|---|
| Registrar dueño | `POST /api/auth/registro` | 201. El correo repetido responde 409. |
| Iniciar sesión | `POST /api/auth/login` | 200 con JWT. Credencial mala o cuenta inactiva: 401. |
| Recuperar sesión | `GET /api/auth/me` | 200 si el token sigue vigente y el usuario está activo. |
| Catálogo público | `GET /api/servicios` | 200. Sin sesión solo vienen servicios activos. |
| Mantener servicios | `POST`, `PUT` y `DELETE /api/servicios` | Admin y recepción escriben. Solo admin elimina. |
| Mascotas del dueño | `GET`, `POST` y `PATCH /api/mascotas` | El cliente queda limitado a su `clienteId`. |
| Pedir cita | `POST /api/citas` | 201 en estado `pendiente`. La fecha debe ser futura. |
| Confirmar cita | `PATCH /api/citas/:id/estado` | Recepción o admin, con veterinario activo. |
| Atender cita | mismo `PATCH` | Veterinario asignado o admin, desde `confirmada`. |
| Cancelar cita | mismo `PATCH` | Dueño, recepción o admin. No hay `DELETE`. |
| Evitar choque de agenda | creación y confirmación | 409 si los intervalos del veterinario se cruzan. |
| Usuarios | `/api/usuarios` | Listar, crear, cambiar rol y desactivar: admin. |

No forman parte de la API, y la interfaz no los presenta como operaciones guardadas:

- Proponer un horario distinto.
- Inventario de medicamentos.
- Blog.
- Reactivar una cuenta desactivada.
- Borrar físicamente una cita.

## 4. Datos

Tablas usadas: `clientes`, `usuarios`, `mascotas`, `servicios` y `citas`.

La cita guarda el precio del servicio en el momento de crearla. El estado permitido es `pendiente`, `confirmada`, `atendida` o `cancelada`. `duracion_min` vive en el servicio y se usa para calcular el intervalo ocupado.

El script `db/schema.sql` describe clientes, mascotas y usuarios. `db/02-servicios-citas.sql` describe servicios y citas. `db/03-permisos-manual.sql` documenta los `GRANT` de `vet_app` y explica por qué el cruce de horarios se resuelve en la transacción y no con un constraint de exclusión.

## 5. Seguridad

- Contraseñas con bcrypt. El hash no se devuelve.
- JWT HS256, emisor `vet-san-marcos-api`, audiencia `vet-san-marcos`, vigencia de 1 hora.
- Cada ruta privada vuelve a leer el usuario. Si está inactivo o el rol cambió, el token deja de servir.
- CORS usa `FRONTEND_URL` y el origen local de Vite.
- El cuerpo JSON acepta hasta 16 KB.
- Un cliente no consulta ni modifica mascotas o citas de otro dueño.
- Veterinario y técnico no registran mascotas.

## 6. Requisitos no funcionales

- La API comprueba RDS con `SELECT 1` antes de escuchar.
- La conexión usa SSL, el certificado CA y un pool de 2 conexiones.
- Los cambios de cita que asignan veterinario corren dentro de una transacción.
- Swagger queda en `/api/docs` para revisar el contrato sin leer el código.
- React separa la respuesta HTTP de su estado mediante DTO.
- En desarrollo Vite usa la base `/`. El build de GitHub Pages conserva `/Vet-San-Marcos-React/` y copia `404.html` para poder recargar una ruta.

## 7. Integración

1. Abrir el túnel SSH hacia el puerto 3000 de EC2.
2. Confirmar `GET http://127.0.0.1:3000/api/saludo`.
3. En React, copiar `.env.example` a `.env` con `VITE_API_BASE_URL=http://127.0.0.1:3000/api`.
4. Ejecutar `npm run dev` y entrar por `http://localhost:5173/`.
5. El navegador guarda el JWT en `localStorage` bajo `vet_sesion` y lo reenvía como Bearer. Al recargar, si no venció, `GET /api/auth/me` confirma la cuenta.

## 8. Manual breve

1. El visitante revisa el catálogo.
2. El dueño se registra e inicia sesión.
3. Registra una mascota y solicita una cita futura.
4. Recepción o administración elige un veterinario activo y confirma.
5. El veterinario ve esa cita en su panel.
6. Administración puede marcarla realizada cuando ya está confirmada. El panel del veterinario queda en consulta.
7. El dueño, recepción o administración pueden cancelarla mientras no esté atendida.

Si dos citas del mismo veterinario se cruzan por la duración del servicio, la pantalla muestra el mensaje 409 de la API.

## 9. Pruebas

Automatizadas, sin RDS:

- Backend: `npm test` y `npm run check`.
- Frontend: `npm run lint`, `npm run test:run` y `npm run build`.

Comprobadas a mano contra la API del túnel, antes de esta auditoría: catálogo público, registro, login, persistencia de sesión, alta y edición de mascotas, solicitud de citas, confirmación por administración y recepción, y consulta del veterinario.

## 10. Pendiente operativo

Esta rama no se desplegó. EC2 y RDS no fueron modificados desde aquí. Para que Swagger, el control de horarios y la espera de conexión queden en producción, hay que actualizar el proceso de EC2 con la rama `hana`. El script SQL solo se aplica a mano si una operación indica que falta un permiso.
