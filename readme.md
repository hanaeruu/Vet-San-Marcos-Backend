# Veterinaria San Marcos | Backend

API REST desarrollada con Node.js, Express y PostgreSQL para la gestión de datos de Veterinaria San Marcos.

El proyecto utiliza Amazon EC2 para ejecutar el servidor y Amazon RDS para almacenar la información.

## Tecnologías utilizadas

- Node.js
- Express
- PostgreSQL
- Amazon EC2
- Amazon RDS
- JSON Web Token (JWT)
- BCrypt
- Git y GitHub

## Funcionalidades

| Operación | Estado | Descripción |
|---|---|---|
| Tabla de usuarios | Listo | Tabla creada en PostgreSQL con correo único, roles y contraseña protegida mediante hash. |
| Registro de usuarios | Listo | Permite registrar un cliente y su cuenta mediante una solicitud POST. |
| Inicio de sesión | Listo | Comprueba las credenciales y entrega un JWT válido. |
| Listar usuarios | En avance | Ruta GET implementada con autenticación y control de administrador. |
| Modificar usuarios | En avance | Ruta PUT iniciada para modificar roles. Pendiente de pruebas y permisos SQL. |
| Desactivar usuarios | En avance | Ruta PATCH iniciada para desactivar cuentas sin eliminarlas. Pendiente de pruebas y permisos SQL. |

## Estructura del proyecto

```text
src/
  app.js
  config/
    db.js
  controllers/
    auth.controller.js
    usuarios.controller.js
    mascotas.controller.js
    saludo.controller.js
  middleware/
    verificarToken.js
  routes/
    auth.routes.js
    usuarios.routes.js
    mascotas.routes.js
    saludo.routes.js
server.js
package.json
```

## Endpoints

| Método | Ruta | Función |
|---|---|---|
| POST | `/api/auth/registro` | Registrar un dueño |
| POST | `/api/auth/login` | Iniciar sesión y obtener JWT |
| GET | `/api/auth/me` | Consultar la cuenta autenticada |
| GET | `/api/usuarios` | Listar usuarios (administrador) |
| GET | `/api/usuarios/veterinarios` | Veterinarios activos (admin o recepción) |
| POST | `/api/usuarios` | Crear usuario con rol (administrador) |
| GET | `/api/usuarios/:id` | Ver la propia cuenta o cualquiera si es admin |
| PUT | `/api/usuarios/:id` | Modificar rol (administrador) |
| PATCH | `/api/usuarios/:id` | Modificar nombre y correo |
| PATCH | `/api/usuarios/:id/desactivar` | Desactivar cuenta (administrador) |
| GET | `/api/servicios` | Catálogo. Público: solo activos. Personal: también inactivos |
| GET | `/api/servicios/:id` | Detalle con la misma regla de visibilidad |
| POST | `/api/servicios` | Crear servicio (admin o recepción) |
| PUT | `/api/servicios/:id` | Modificar servicio (admin o recepción) |
| DELETE | `/api/servicios/:id` | Eliminar servicio (solo admin) |
| GET | `/api/mascotas` | Mascotas propias o todas, según el rol |
| POST | `/api/mascotas` | Registrar mascota |
| PATCH | `/api/mascotas/:id` | Editar o desactivar mascota |
| GET | `/api/citas` | Citas según rol |
| POST | `/api/citas` | Agendar cita |
| GET | `/api/citas/:id` | Detalle de una cita visible para el rol |
| PATCH | `/api/citas/:id/estado` | Confirmar, atender o cancelar |

Las rutas privadas requieren un JWT válido. Las operaciones de administración también comprueban el rol del usuario.

`GET /api/servicios` y `GET /api/servicios/:id` aceptan una visita sin token. En ese caso la respuesta solo incluye servicios con `activo = true`. Un visitante no recibe los inactivos.

Para editar mascotas, la cuenta `vet_app` en RDS necesita `GRANT UPDATE ON public.mascotas`. Ese permiso está anotado en `db/02-servicios-citas.sql` y debe aplicarse en la base antes de probar el formulario. No forma parte del arranque automático del servidor.

El navegador de React (`http://localhost:5173`) debe estar permitido por CORS. `FRONTEND_URL` puede listar varios orígenes separados por coma. El código también acepta el Vite local.

Los estados de cita que entiende PostgreSQL son `pendiente`, `confirmada`, `atendida` y `cancelada`. No existe un estado de propuesta de horario.

## Instalación

Se necesita Node.js compatible con la opción `--env-file`, acceso a PostgreSQL y las variables de configuración correspondientes.

1. Clonar el repositorio.
2. Instalar dependencias con `npm ci`.
3. Crear un archivo `.env` con las variables privadas necesarias.
4. Ejecutar `npm start`.

El servidor utiliza el puerto `3000` por defecto.

### Variables de entorno

- `DB_HOST`
- `DB_NAME`
- `DB_USER`
- `DB_PASSWORD`
- `DB_PORT`
- `JWT_SECRET`
- `PORT` (opcional)

Las credenciales se mantienen fuera del repositorio.

La base de datos utilizada se encuentra en Amazon RDS y contiene las tablas `clientes`, `mascotas` y `usuarios`.

## Comprobaciones realizadas

| Comprobación | Resultado |
|---|---|
| Registro de usuario | HTTP 201 |
| Inicio de sesión correcto | HTTP 200 |
| Contraseña incorrecta | HTTP 401 |
| Ruta privada sin JWT | HTTP 401 |
| Ruta privada con JWT falso | HTTP 401 |
| Ruta privada con JWT válido | HTTP 200 |
| Listado solicitado por un cliente | HTTP 403 |

El registro de usuarios fue probado correctamente desde Postman, con respuesta HTTP 201. También se verificó que la cuenta quedó guardada en Amazon RDS y relacionada con su ficha de cliente.

El inicio de sesión con JWT y las rutas protegidas fueron comprobados mediante solicitudes HTTP. Las operaciones administrativas de listar, modificar y desactivar usuarios permanecen en avance.

## Próximos pasos

- Completar y probar la gestión de usuarios.
- Configurar los permisos SQL necesarios.
- Documentar la estructura de la base de datos.
- Incorporar Swagger.
- Integrar la autenticación con el frontend React.

## Integrantes | Grupo 9

**Hanael Echeverría**
ha.echeverria@duocuc.cl

**Matías Soto**
mat.sotoz@duocuc.cl