# Veterinaria San Marcos | Backend

API REST de la Evaluación 3. Express atiende las peticiones y PostgreSQL, en Amazon RDS, guarda usuarios, mascotas, servicios y citas. El proceso de Node se ejecuta en Amazon EC2. Nginx publica React y reenvía `/api` a Express. systemd inicia Express cuando Ubuntu arranca.

La aplicación pública está en `http://IP_PUBLICA_EC2/`. AWS Academy asigna esa IP y puede cambiarla al reiniciar el laboratorio. El laboratorio tiene que estar encendido para que el sitio responda. La publicación usa HTTP solo durante la evaluación: no cifra contraseñas ni el JWT. En la demostración se usan cuentas de prueba, no datos sensibles.

En el computador de desarrollo, Windows llega a la API por el túnel `http://127.0.0.1:3001/api`. El puerto 3000 de ese computador no se usa. Dentro de Ubuntu, Express escucha solo en `127.0.0.1:3000`.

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
git clone -b hana https://github.com/hanaeruu/Vet-San-Marcos-Backend.git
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

`.env.example` lista los nombres y no contiene secretos. El archivo `.env` no se versiona.

## Documentación de la API

Con la instancia encendida:

- Aplicación: `http://IP_PUBLICA_EC2/`
- API: `http://IP_PUBLICA_EC2/api`
- Swagger: `http://IP_PUBLICA_EC2/api/docs/`
- OpenAPI: `http://IP_PUBLICA_EC2/api/openapi.json`

`IP_PUBLICA_EC2` es la dirección que muestra AWS Academy en ese momento. Swagger declara el servidor como `/`, así que acompaña la IP con la que se abre la página. No queda escrita una IP fija en el código.

La especificación está en `src/openapi/especificacion.js`. Describe parámetros, cuerpos, el esquema Bearer y los códigos HTTP de los endpoints que existen. En el computador de desarrollo, el mismo Swagger se abre por el túnel en `http://127.0.0.1:3001/api/docs/`.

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

Para las pruebas EFT de Matías se utiliza una instancia PostgreSQL aislada mediante Docker.

Configuración local:

| Variable | Valor |
|---|---|
| DB_HOST | 127.0.0.1 |
| DB_PORT | 5433 |
| DB_NAME | vet_san_marcos_mati_test |
| DB_USER | vet_mati |
| DB_SSL | false |
| BOOTSTRAP_ADMIN_ALLOWED | true |

La contraseña de PostgreSQL y JWT_SECRET se mantienen exclusivamente en el archivo `.env`, que no se versiona.

Para crear la primera cuenta:

```bash
npm run crear-admin
```

El comando solicita los datos de la cuenta y confirma la contraseña de forma oculta.

El procedimiento solamente permite crear el primer administrador. Si ya existe uno, rechaza la operación y no modifica las cuentas existentes.

Una vez finalizado el bootstrap, se debe deshabilitar la autorización temporal estableciendo:

```env
BOOTSTRAP_ADMIN_ALLOWED=false
```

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
