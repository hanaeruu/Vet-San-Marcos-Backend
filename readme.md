# Veterinaria San Marcos | Backend

API REST de la Evaluación 3. Express atiende las peticiones y PostgreSQL, en Amazon RDS, guarda usuarios, mascotas, servicios y citas. El proceso de Node se ejecuta en Amazon EC2.

React se conecta por un túnel SSH. En el computador de desarrollo la base de Axios es `http://127.0.0.1:3000/api`.

## Tecnologías

- Node.js y Express
- PostgreSQL (`pg`), con SSL y el certificado CA de RDS
- JWT (HS256, 1 hora) y bcrypt
- Swagger UI / OpenAPI 3
- Amazon EC2 y Amazon RDS
- Git y GitHub

## Arquitectura

```text
React (Vite) --Axios + JWT--> Express en EC2 --pool pg (máx. 2)--> RDS
```

`server.js` comprueba `SELECT 1` antes de abrir el puerto. Si la base no responde, el proceso termina y no acepta tráfico. El pool usa SSL con `rejectUnauthorized: true`, el archivo CA de `DB_CA_FILE` y un máximo de 2 conexiones.

Las rutas viven en `src/routes`. Los controladores validan el cuerpo, el rol y traducen los códigos de PostgreSQL (`23505`, `23503`, `42501`) a respuestas HTTP. La contraseña no sale de la base y no se escribe en los registros.

## Instalación

Se necesita Node.js 20 o superior, el archivo `.env` y el certificado CA de RDS. No hace falta instalar PostgreSQL en el computador.

```bash
npm ci
copy .env.example .env
npm start
```

En desarrollo:

```bash
npm run dev
```

El puerto por defecto es `3000`.

### Variables de entorno

| Variable | Uso |
|---|---|
| `PORT` | Puerto HTTP. Si se omite, es 3000. |
| `FRONTEND_URL` | Orígenes CORS separados por coma. También se acepta Vite en `localhost:5173` y `127.0.0.1:5173`. |
| `JWT_SECRET` | Clave del token. Debe tener al menos 64 caracteres. |
| `DB_HOST` | Host de RDS. |
| `DB_PORT` | Puerto de PostgreSQL. Por defecto 5432. |
| `DB_NAME` | Nombre de la base. |
| `DB_USER` | Usuario de la aplicación, en este proyecto `vet_app`. |
| `DB_PASSWORD` | Contraseña de esa cuenta. |
| `DB_CA_FILE` | Ruta al certificado CA que usa el pool. |

`.env.example` lista los nombres y no contiene secretos. El archivo `.env` no se versiona.

## Documentación de la API

Con el servidor en marcha:

- Swagger UI: `http://127.0.0.1:3000/api/docs`
- OpenAPI JSON: `http://127.0.0.1:3000/api/openapi.json`

La especificación está en `src/openapi/especificacion.js`. Describe parámetros, cuerpos, el esquema Bearer y los códigos HTTP de los endpoints que existen. Hasta que esta rama se despliegue en EC2, Swagger solo está en el código local.

## Roles

| Rol | Qué puede hacer |
|---|---|
| cliente | Ver y editar sus mascotas, pedir y cancelar sus citas, ver servicios activos. |
| recepcion | Confirmar o cancelar citas, crear y editar servicios y mascotas, ver veterinarios activos. |
| veterinario | Ver las citas que tiene asignadas y marcarlas atendidas. No registra mascotas. |
| tecnico | Consultar la agenda. No crea citas ni cambia su estado. |
| admin | Gestión de usuarios, servicios, mascotas y citas. |

Un cliente que pide el listado de mascotas o de citas queda filtrado por `clienteId` del token. Ver la cita de otro dueño responde 403. Un JWT ausente, mal firmado, vencido, de una cuenta desactivada o con un rol distinto al de la base responde 401.

## Citas

Estados en PostgreSQL: `pendiente`, `confirmada`, `atendida` y `cancelada`. No existe una propuesta de horario.

Al crear una cita con veterinario, o al confirmarla, la API abre una transacción, bloquea las reservas de ese veterinario y revisa si el intervalo se cruza con otra cita `pendiente` o `confirmada`. La duración sale de `servicios.duracion_min`. El intervalo es semiabierto: una cita de 30 minutos a las 10:00 deja libre las 10:30. Si hay cruce, la respuesta es 409 y se hace `ROLLBACK`. El índice único de la misma hora exacta sigue como respaldo.

Transiciones:

- `pendiente` a `confirmada`: admin o recepción, con un veterinario activo.
- `confirmada` a `atendida`: el veterinario asignado o un admin.
- `pendiente` o `confirmada` a `cancelada`: el dueño, admin o recepción.
- Una cita atendida o cancelada no cambia de estado.

El precio lo toma el servidor desde el servicio. El cliente no envía `veterinarioId` ni `clienteId`.

## Servicios y mascotas

`GET /api/servicios` y `GET /api/servicios/:id` aceptan una visita sin token y, en ese caso, solo devuelven filas con `activo = true`. El personal autenticado también ve los inactivos. La respuesta no incluye datos de dueños.

Crear y modificar servicios: admin o recepción. Eliminar: solo admin. Si el servicio tiene citas, PostgreSQL responde con conflicto de llave foránea y la API lo traduce a 409.

Registrar mascotas: cliente, admin o recepción. Veterinario y técnico reciben 403. El cliente solo actualiza sus propias mascotas.

## Permisos SQL

`db/02-servicios-citas.sql` crea el catálogo y las citas. `db/03-permisos-manual.sql` reúne los `GRANT` de `vet_app`. Ninguno de los dos lo ejecuta el servidor. Si una operación responde que la base todavía no permite el cambio, hay que revisar ese script y aplicarlo a mano en RDS, con un usuario administrador. No se abre desde esta entrega.

## Comprobaciones

```bash
npm test
npm run check
```

`npm test` usa un pool sustituto. No abre conexiones ni borra datos en RDS. Cubre validaciones, 401, 403, el filtro de mascotas del cliente, el catálogo público, el 409 por horario cruzado y la publicación de Swagger.

La conexión real, el registro, el login, la sesión, las mascotas, el catálogo y el flujo de citas se probaron contra la API desplegada mediante el túnel. Esas pruebas manuales no se repiten aquí para no escribir en RDS.

## Despliegue pendiente

EC2 sigue con la versión que ya está en ejecución. Para publicar Swagger, la comprobación de conexión y el control de horarios hay que actualizar el proceso de esa instancia con esta rama, sin cambiar grupos de seguridad, credenciales ni el esquema desde este equipo.

## Integrantes | Grupo 9

**Hanael Echeverría**
ha.echeverria@duocuc.cl

**Matías Soto**
mat.sotoz@duocuc.cl
