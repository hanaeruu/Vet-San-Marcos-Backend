# Veterinaria San Marcos | Backend

**Repositorio oficial backend:** https://github.com/hanaeruu/Vet-San-Marcos-Backend
**Repositorio oficial frontend:** https://github.com/DC-mati/Vet-San-Marcos-React

La rama principal y predeterminada es `main`. La rama `mati-eft-base` es una rama de trabajo de origen para Pull Requests cuyo destino debe ser `main`; no reemplaza la rama principal.

API REST de la Evaluación 3. Express atiende las peticiones y PostgreSQL, en Amazon RDS, guarda usuarios, mascotas, servicios y citas. El proceso de Node se ejecuta en Amazon EC2. Nginx publica React y reenvía `/api` a Express. systemd inicia Express cuando Ubuntu arranca.

La aplicación pública está en `http://IP_PUBLICA_EC2/`. AWS Academy asigna esa IP y puede cambiarla al reiniciar el laboratorio. El laboratorio tiene que estar encendido para que el sitio responda. La publicación usa HTTP solo durante la evaluación: no cifra contraseñas ni el JWT. En la demostración se usan cuentas de prueba, no datos sensibles.

En el computador de desarrollo, Windows llega a la API por el túnel `http://127.0.0.1:3001/api/v1`. El puerto 3000 de ese computador no se usa. Dentro de Ubuntu, Express escucha solo en `127.0.0.1:3000`.

## Tecnologías

- Node.js y Express
- PostgreSQL (`pg`), con SSL y el certificado CA de RDS
- JWT (HS256, 1 hora) y bcrypt
- Swagger UI / OpenAPI 3
- Amazon EC2, Nginx y systemd
- Amazon RDS
- Git y GitHub

## Arquitectura

```text
Navegador --> Nginx :80 --> archivos de React
Navegador --> Nginx /api --> Express 127.0.0.1:3000 --pool pg (máx. 2)--> RDS
```

`server.js` comprueba `SELECT 1` antes de abrir el puerto. Si la base no responde, el proceso termina y no acepta tráfico. El pool usa SSL con `rejectUnauthorized: true`, el archivo CA de `DB_CA_FILE` y un máximo de 2 conexiones.

Las rutas viven en `src/routes`. Los controladores validan el cuerpo, el rol y traducen los códigos de PostgreSQL (`23505`, `23503`, `42501`) a respuestas HTTP. La contraseña no sale de la base y no se escribe en los registros.

## Instalación

Se necesita Node.js 20 o superior, el archivo `.env` y el certificado CA de RDS. No hace falta instalar PostgreSQL en el computador.

```bash
git clone https://github.com/hanaeruu/Vet-San-Marcos-Backend.git
cd Vet-San-Marcos-Backend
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
| `HOST` | Interfaz de Express. Si se omite, es `127.0.0.1`. `0.0.0.0` vuelve a exponer el puerto. |
| `FRONTEND_URL` | Orígenes CORS separados por coma. También se acepta Vite en `localhost:5173` y `127.0.0.1:5173`. |
| `JWT_SECRET` | Clave del token. Debe tener al menos 64 caracteres. |
| `DB_HOST` | Host de RDS. |
| `DB_PORT` | Puerto de PostgreSQL. Por defecto 5432. |
| `DB_NAME` | Nombre de la base. |
| `DB_USER` | Usuario de la aplicación, en este proyecto `vet_app`. |
| `DB_PASSWORD` | Contraseña de esa cuenta. |
| `DB_CA_FILE` | Ruta al certificado CA que usa el pool. |
| `DB_SSL` | Habilita SSL (`true`) o lo deshabilita exclusivamente para PostgreSQL local (`false`). |
| `BOOTSTRAP_ADMIN_ALLOWED` | Autorización explícita del bootstrap inicial; mantener `false` normalmente. |
| `BOOTSTRAP_DB_ALLOWLIST` | Bases PostgreSQL locales permitidas para `npm run crear-admin` (lista separada por comas). |
| `TRUST_PROXY` | `false` en desarrollo directo; `loopback` detrás de Nginx en la misma EC2 para que el limitador de contacto use la IP real del cliente. |

`.env.example` lista los nombres y no contiene secretos. El archivo `.env` no se versiona.

## Documentación de la API

Con la instancia encendida:

- Aplicación: `http://IP_PUBLICA_EC2/`
- API: `http://IP_PUBLICA_EC2/api`
- Swagger: `http://IP_PUBLICA_EC2/api/docs/`
- OpenAPI: `http://IP_PUBLICA_EC2/api/openapi.json`

Para obtener la dirección vigente, inicia el laboratorio de AWS Academy, abre la consola EC2, selecciona la instancia correspondiente y consulta el campo **Public IPv4 address**. `IP_PUBLICA_EC2` representa esa dirección y puede cambiar al reiniciar el laboratorio. Swagger declara el servidor como `/`, así que acompaña la IP con la que se abre la página. No queda escrita una IP fija en el código.

La especificación está en `src/openapi/especificacion.js`. En esta rama contiene 27 operaciones distribuidas en 18 rutas. Se genera dinámicamente desde el código y no se mantiene una copia estática de `openapi.json`. Describe parámetros, cuerpos, el esquema Bearer y los códigos HTTP de los endpoints que existen. En el computador de desarrollo, el mismo Swagger se abre por el túnel en `http://127.0.0.1:3001/api/docs/`.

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

## Contacto

El módulo de contacto persiste mensajes en PostgreSQL, en la tabla `mensaje_contacto`, creada mediante `db/migrations/contacto.sql`.

| Método | Ruta | Acceso | Función |
|---|---|---|---|
| POST | `/api/v1/contacto` | Público | Crear una consulta. Responde HTTP 201. |
| GET | `/api/v1/contacto` | Administrador | Consultar mensajes con filtros y paginación. |
| PATCH | `/api/v1/contacto/{id}/estado` | Administrador | Actualizar el estado de un mensaje. |

Los campos recibidos son `nombre`, `correo`, `asunto` y `mensaje`. El correo se normaliza y los datos se validan antes de almacenarse.

El endpoint público limita a cinco solicitudes por IP cada quince minutos. El contador está en memoria del proceso; para varias instancias se necesita un mecanismo de almacenamiento compartido.

La consulta y actualización requieren Bearer JWT y rol `admin`. Sin sesión se responde 401; sin permiso, 403.

Los estados admitidos son `nuevo`, `leido`, `respondido` y `archivado`. El teléfono del formulario React se incorpora al texto del mensaje; no es una columna independiente.

## Permisos SQL

Los scripts SQL no se ejecutan automáticamente al iniciar Express. Deben revisarse y aplicarse en el orden correspondiente por un operador autorizado.

### Servicios y citas

`db/02-servicios-citas.sql` crea las tablas `servicios` y `citas`, sus índices y los cuatro servicios iniciales. También contiene permisos `GRANT` directos para `vet_app`. Ese rol debe existir antes de ejecutar el archivo completo.

### Permisos generales

`db/03-permisos-manual.sql` concede a `vet_app`:

- Uso del esquema `public`.
- Lectura, inserción y actualización en `usuarios`, `clientes` y `mascotas`.
- Lectura, inserción, actualización y eliminación en `servicios`.
- Lectura, inserción y actualización en `citas`.

Este archivo no modifica ni concede permisos sobre `mensaje_contacto`. No lo ejecuta Express: debe revisarlo y aplicarlo manualmente un administrador de PostgreSQL cuando corresponda.

### Contacto

`db/migrations/contacto.sql` crea `mensaje_contacto`, sus restricciones e índices dentro de una transacción.

Al final comprueba si existe el rol `vet_app`. Solo si existe, le concede `SELECT`, `INSERT` y `UPDATE` sobre `mensaje_contacto`.

Si el rol no existe, la migración puede completar su ejecución, pero no concede esos permisos a otro usuario. El operador debe verificar que la cuenta utilizada por Express tenga los permisos necesarios.

### Precauciones

- `db/schema.sql` es el esquema base de `clientes`, `mascotas` y `usuarios`; no debe ejecutarse sobre una base ya poblada.
- `db/02-servicios-citas.sql` y `db/03-permisos-manual.sql` utilizan el rol `vet_app`; verificar que exista antes de aplicarlos.
- Revisar los permisos efectivos después de aplicar cada script.
- No ejecutar migraciones de desarrollo directamente en RDS sin autorización y respaldo.
- El rollback documentado en `contacto.sql` utiliza `DROP TABLE public.mensaje_contacto`; solo debe considerarse en una base desechable, después de respaldar los mensajes necesarios. No es un procedimiento rutinario de producción.
- Los datos de prueba de PostgreSQL local no deben copiarse a producción.

## Comprobaciones

```bash
npm test
npm run check
```

`npm test` usa un pool sustituto. No abre conexiones ni borra datos en RDS. Cubre validaciones, 401, 403, el filtro de mascotas del cliente, el catálogo público, el 409 por horario cruzado y la publicación de Swagger.

La conexión real, el registro, el login, la sesión, las mascotas, el catálogo y el flujo de citas se probaron contra la API desplegada mediante el túnel. Esas pruebas manuales no se repiten aquí para no escribir en RDS.

## Modelo

```mermaid
erDiagram
    CLIENTES ||--o{ MASCOTAS : tiene
    CLIENTES ||--o| USUARIOS : "puede iniciar sesion"
    CLIENTES ||--o{ CITAS : solicita
    MASCOTAS ||--o{ CITAS : recibe
    SERVICIOS ||--o{ CITAS : define
    USUARIOS ||--o{ CITAS : atiende
```

`clientes` guarda la ficha del dueño. `usuarios` guarda la cuenta y el hash. `mascotas` pertenece a un cliente. `servicios` es el catálogo. `citas` relaciona cliente, mascota, servicio y, cuando ya está confirmada, un veterinario.

## Secuencia de una cita

```mermaid
sequenceDiagram
    participant React
    participant Axios
    participant Express
    participant RDS
    React->>Axios: fecha, mascota y servicio
    Axios->>Express: POST /api/citas con Bearer
    Express->>RDS: transaccion y tstzrange
    alt horario libre
        RDS-->>Express: cita pendiente
        Express-->>React: HTTP 201
    else horario ocupado
        RDS-->>Express: solape
        Express-->>React: HTTP 409
    end
```

## Despliegue

Nginx sirve el build de React desde `/var/www/vet-san-marcos` y envía `/api` a Express. Express escucha solo en `127.0.0.1:3000`. El servicio `vet-san-marcos` de systemd lo inicia al arrancar Ubuntu y lo vuelve a levantar si el proceso falla. PostgreSQL permanece en RDS, privado, con SSL.

El puerto público es el 80. Los puertos 3000 y 5432 no se abren a internet. La configuración de Nginx usa `server_name _`, así que acepta la IP nueva del laboratorio sin editar archivos. Los archivos de ese despliegue están en `despliegue/`.

HTTP no cifra la comunicación. Sirve para la evaluación con cuentas de prueba. No se usa con contraseñas reales ni con datos sensibles. Si AWS Academy está apagado, la página y la API dejan de responder hasta que el laboratorio vuelva a encenderse.

## Creación segura del primer administrador

El backend incorpora un procedimiento CLI para crear la primera cuenta administradora de forma controlada.

### Requisitos

- Node.js instalado.
- PostgreSQL disponible.
- Variables de conexión configuradas en `.env`.
- Acceso autorizado al entorno local de desarrollo.

### Seguridad

El procedimiento:

- Solicita nombre y correo electrónico.
- Solicita la contraseña sin mostrarla en pantalla.
- Genera un hash utilizando bcrypt con 12 rondas.
- Utiliza transacciones PostgreSQL.
- Comprueba que no exista otro administrador.
- Rechaza correos previamente registrados.
- No permite conexiones a servidores PostgreSQL remotos.
- No habilita ningún endpoint público para crear administradores.

### Ejecución en entorno local

El bootstrap solo corre contra PostgreSQL **local** (`127.0.0.1`, `localhost` o `::1`), con `DB_SSL=false`, `NODE_ENV` distinto de `production` y `BOOTSTRAP_ADMIN_ALLOWED=true`.

La base debe figurar en `BOOTSTRAP_DB_ALLOWLIST`. Por defecto se permiten:

- `vet_san_marcos_local` (integración local del equipo, puerto habitual `5432`, usuario `vet_app`)
- `vet_san_marcos_mati_test` (base aislada de pruebas EFT, puerto habitual `5433`)

Ejemplo para `vet_san_marcos_local`:

| Variable | Valor |
|---|---|
| DB_HOST | 127.0.0.1 |
| DB_PORT | 5432 |
| DB_NAME | vet_san_marcos_local |
| DB_USER | vet_app |
| DB_SSL | false |
| BOOTSTRAP_ADMIN_ALLOWED | true |
| BOOTSTRAP_DB_ALLOWLIST | vet_san_marcos_local,vet_san_marcos_mati_test |

La contraseña de PostgreSQL y `JWT_SECRET` viven solo en `.env` (no versionado).

Para crear la primera cuenta:

```bash
npm run crear-admin
```

El comando verifica `current_database()` y `current_user`, solicita los datos y confirma la contraseña de forma oculta. Solo permite el **primer** administrador.

Cuando termines:

```env
BOOTSTRAP_ADMIN_ALLOWED=false
```

### Limitador de contacto detrás de Nginx

En la EC2 del backend, con Express escuchando en `127.0.0.1` y Nginx como proxy inverso, configura:

```env
TRUST_PROXY=loopback
```

Así `req.ip` refleja la IP que Nginx envía en `X-Forwarded-For` **solo** desde `127.0.0.1`. Con `TRUST_PROXY=false`, un cliente no puede eludir el límite falsificando ese encabezado en una conexión directa.

### Verificación manual de contacto en PostgreSQL local

Tras aplicar `db/migrations/contacto.sql` en una base local autorizada:

```bash
node --env-file=.env scripts/verificar-contacto-persistencia-local.js
```

El script comprueba `POST`, `GET` y `PATCH` contra la API real, valida filas en `mensaje_contacto` y elimina únicamente los registros de prueba creados por el script.

### Pruebas

Ejecutar:

```bash
npm run check
npm test
```

La autenticación se verifica mediante:

- POST /api/v1/auth/login
- GET /api/v1/auth/me

La creación inicial se probó en PostgreSQL local, sin modificar Amazon RDS.

## Integrantes | Grupo 9

**Hanael Echeverría**
ha.echeverria@duocuc.cl

**Matías Soto**
mat.sotoz@duocuc.cl

## Documentación y traspaso EFT

El acta de trabajo de Matías se encuentra en `docs/EFT_TRASPASO_MATIAS.md`.

Los enlaces definitivos de Drive y del video MP4 se agregarán cuando el equipo termine la integración, prepare los documentos y grabe la presentación. No se publican enlaces provisionales.
