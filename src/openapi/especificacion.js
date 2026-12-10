const error = {
  description: 'Error de la API',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
}

const bearer = [{ bearerAuth: [] }]

const especificacion = {
  openapi: '3.0.3',
  info: {
    title: 'API Veterinaria San Marcos',
    version: '1.0.0',
    description: [
      'API REST de la Evaluación 3. Express corre en EC2 y PostgreSQL en RDS.',
      'El JWT dura 1 hora, usa HS256 y se envía como Authorization: Bearer.',
      'Roles: cliente, admin, recepcion, veterinario y tecnico.',
      'Un cliente solo ve y modifica sus mascotas y sus citas.',
      'El catálogo público devuelve únicamente servicios activos.',
      'No existe el estado de cita "propuesta".',
    ].join(' '),
  },
  servers: [
    {
      url: '/',
      description: 'El mismo origen donde se abre Swagger: túnel SSH o Nginx',
    },
  ],
  tags: [
    { name: 'Saludo' },
    { name: 'Auth' },
    { name: 'Usuarios' },
    { name: 'Servicios' },
    { name: 'Mascotas' },
    { name: 'Citas' },
    { name: 'Contacto' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Emisor vet-san-marcos-api. Audiencia vet-san-marcos. Vigencia 1 hora.',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: { error: { type: 'string' } },
      },
      Usuario: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          clienteId: { type: 'string', format: 'uuid', nullable: true },
          nombre: { type: 'string' },
          correo: { type: 'string', format: 'email' },
          rol: { type: 'string', enum: ['cliente', 'admin', 'recepcion', 'veterinario', 'tecnico'] },
          activo: { type: 'boolean' },
        },
      },
      Servicio: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          nombre: { type: 'string' },
          descripcion: { type: 'string', nullable: true },
          precio: { type: 'number' },
          duracionMin: { type: 'integer', minimum: 5, maximum: 480 },
          activo: { type: 'boolean' },
          creadoEn: { type: 'string', format: 'date-time' },
        },
      },
      ServicioEntrada: {
        type: 'object',
        required: ['nombre', 'precio', 'duracionMin'],
        properties: {
          nombre: { type: 'string', minLength: 2, maxLength: 100 },
          descripcion: { type: 'string', maxLength: 500, nullable: true },
          precio: { type: 'number', minimum: 0, maximum: 100000000 },
          duracionMin: { type: 'integer', minimum: 5, maximum: 480 },
          activo: { type: 'boolean' },
        },
      },
      Mascota: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          clienteId: { type: 'string', format: 'uuid' },
          nombre: { type: 'string' },
          especie: { type: 'string' },
          raza: { type: 'string', nullable: true },
          sexo: { type: 'string', enum: ['Macho', 'Hembra', 'Desconocido'] },
          fechaNacimiento: { type: 'string', format: 'date', nullable: true },
          pesoKg: { type: 'number', nullable: true },
          color: { type: 'string', nullable: true },
          microchip: { type: 'string', nullable: true },
          activo: { type: 'boolean' },
          creadoEn: { type: 'string', format: 'date-time' },
          tutorCorreo: { type: 'string', format: 'email' },
        },
      },
      MascotaEntrada: {
        type: 'object',
        required: ['nombre', 'especie'],
        properties: {
          clienteId: {
            type: 'string',
            format: 'uuid',
            description: 'Obligatorio para admin y recepción. El cliente usa la ficha de su token.',
          },
          nombre: { type: 'string', maxLength: 100 },
          especie: { type: 'string', maxLength: 40 },
          raza: { type: 'string', maxLength: 100 },
        },
      },
      MascotaParcial: {
        type: 'object',
        properties: {
          nombre: { type: 'string', maxLength: 100 },
          especie: { type: 'string', maxLength: 40 },
          raza: { type: 'string', maxLength: 100, nullable: true },
          sexo: { type: 'string', enum: ['Macho', 'Hembra', 'Desconocido'] },
          pesoKg: { type: 'number', exclusiveMinimum: 0, maximum: 9999 },
          activo: { type: 'boolean' },
        },
      },
      Cita: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          clienteId: { type: 'string', format: 'uuid' },
          clienteNombre: { type: 'string' },
          clienteCorreo: { type: 'string', format: 'email' },
          mascotaId: { type: 'string', format: 'uuid' },
          mascotaNombre: { type: 'string' },
          servicioId: { type: 'string', format: 'uuid' },
          servicioNombre: { type: 'string' },
          veterinarioId: { type: 'string', format: 'uuid', nullable: true },
          fechaHora: { type: 'string', format: 'date-time' },
          motivo: { type: 'string', nullable: true, maxLength: 500 },
          precio: { type: 'number' },
          estado: { type: 'string', enum: ['pendiente', 'confirmada', 'atendida', 'cancelada'] },
          creadoEn: { type: 'string', format: 'date-time' },
          actualizadoEn: { type: 'string', format: 'date-time' },
        },
      },
      CitaEntrada: {
        type: 'object',
        required: ['mascotaId', 'servicioId', 'fechaHora'],
        properties: {
          clienteId: {
            type: 'string',
            format: 'uuid',
            description: 'Solo admin o recepción. El cliente se toma del token.',
          },
          mascotaId: { type: 'string', format: 'uuid' },
          servicioId: { type: 'string', format: 'uuid' },
          veterinarioId: {
            type: 'string',
            format: 'uuid',
            description: 'El cliente no puede enviarlo. El personal puede asignarlo al crear.',
          },
          fechaHora: { type: 'string', format: 'date-time' },
          motivo: { type: 'string', maxLength: 500 },
        },
      },
      CambioEstado: {
        type: 'object',
        required: ['estado'],
        properties: {
          estado: { type: 'string', enum: ['confirmada', 'atendida', 'cancelada'] },
          veterinarioId: {
            type: 'string',
            format: 'uuid',
            description: 'Obligatorio al confirmar si la cita todavía no tiene veterinario.',
          },
        },
      },
      ContactoEntrada: {
        type: 'object',
        required: ['nombre', 'correo', 'asunto', 'mensaje'],
        properties: {
          nombre: { type: 'string', minLength: 1, maxLength: 100 },
          correo: { type: 'string', format: 'email', maxLength: 254 },
          asunto: { type: 'string', minLength: 1, maxLength: 150 },
          mensaje: { type: 'string', minLength: 1, maxLength: 5000 },
        },
      },
      Contacto: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          nombre: { type: 'string' },
          correo: { type: 'string', format: 'email' },
          asunto: { type: 'string' },
          mensaje: { type: 'string' },
          estado: {
            type: 'string',
            enum: ['nuevo', 'leido', 'respondido', 'archivado'],
          },
          creadoEn: { type: 'string', format: 'date-time' },
          actualizadoEn: { type: 'string', format: 'date-time' },
        },
      },
      ContactoCambioEstado: {
        type: 'object',
        required: ['estado'],
        properties: {
          estado: {
            type: 'string',
            enum: ['nuevo', 'leido', 'respondido', 'archivado'],
          },
        },
      },
      ContactoCreadoRespuesta: {
        type: 'object',
        properties: {
          mensaje: { type: 'string' },
          contacto: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              estado: { type: 'string' },
              creadoEn: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      ContactoListadoRespuesta: {
        type: 'object',
        properties: {
          mensajes: {
            type: 'array',
            items: { $ref: '#/components/schemas/Contacto' },
          },
          paginacion: {
            type: 'object',
            properties: {
              pagina: { type: 'integer' },
              limite: { type: 'integer' },
              total: { type: 'integer' },
              totalPaginas: { type: 'integer' },
            },
          },
        },
      },
      ContactoActualizadoRespuesta: {
        type: 'object',
        properties: {
          mensaje: { type: 'string' },
          contacto: { $ref: '#/components/schemas/Contacto' },
        },
      },
    },
  },
  paths: {
    '/api/saludo': {
      get: {
        tags: ['Saludo'],
        summary: 'Comprobar que la API responde',
        parameters: [{
          name: 'nombre',
          in: 'query',
          schema: { type: 'string', maxLength: 60 },
        }],
        responses: {
          200: {
            description: 'Saludo',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    mensaje: { type: 'string' },
                    backend: { type: 'string' },
                    lenguaje: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/registro': {
      post: {
        tags: ['Auth'],
        summary: 'Registrar un dueño y su ficha de cliente',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['nombre', 'correo', 'contrasena'],
                properties: {
                  nombre: { type: 'string', maxLength: 100 },
                  correo: { type: 'string', format: 'email' },
                  contrasena: { type: 'string', minLength: 8, maxLength: 72 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Cuenta creada, sin token' },
          400: error,
          409: error,
          500: error,
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Iniciar sesión',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['correo', 'contrasena'],
                properties: {
                  correo: { type: 'string' },
                  contrasena: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'JWT y datos públicos. Una cuenta desactivada responde 401.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    mensaje: { type: 'string' },
                    accessToken: { type: 'string' },
                    tokenType: { type: 'string', example: 'Bearer' },
                    expiresIn: { type: 'integer', example: 3600 },
                    usuario: { $ref: '#/components/schemas/Usuario' },
                  },
                },
              },
            },
          },
          400: error,
          401: error,
          500: error,
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Cuenta del token',
        security: bearer,
        responses: {
          200: {
            description: 'Usuario vigente',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { usuario: { $ref: '#/components/schemas/Usuario' } },
                },
              },
            },
          },
          401: error,
        },
      },
    },
    '/api/usuarios': {
      get: {
        tags: ['Usuarios'],
        summary: 'Listar usuarios',
        description: 'Solo admin. No incluye contraseñas.',
        security: bearer,
        responses: { 200: { description: 'Listado' }, 401: error, 403: error, 500: error },
      },
      post: {
        tags: ['Usuarios'],
        summary: 'Crear usuario con rol',
        description: 'Solo admin. El rol cliente también crea la ficha en clientes.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['nombre', 'correo', 'contrasena', 'rol'],
                properties: {
                  nombre: { type: 'string' },
                  correo: { type: 'string' },
                  contrasena: { type: 'string', minLength: 8 },
                  rol: { type: 'string', enum: ['cliente', 'admin', 'recepcion', 'veterinario', 'tecnico'] },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Creado' }, 400: error, 401: error, 403: error, 409: error, 500: error },
      },
    },
    '/api/usuarios/veterinarios': {
      get: {
        tags: ['Usuarios'],
        summary: 'Veterinarios activos',
        description: 'Admin o recepción. Solo id y nombre.',
        security: bearer,
        responses: { 200: { description: 'Listado corto' }, 401: error, 403: error, 500: error },
      },
    },
    '/api/usuarios/{id}': {
      get: {
        tags: ['Usuarios'],
        summary: 'Ver una cuenta',
        description: 'La propia cuenta o cualquier cuenta si el rol es admin.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Cuenta' }, 400: error, 401: error, 403: error, 404: error, 500: error },
      },
      put: {
        tags: ['Usuarios'],
        summary: 'Cambiar el rol',
        description: 'Solo admin. No puede cambiar su propio rol.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['rol'],
                properties: {
                  rol: { type: 'string', enum: ['cliente', 'admin', 'recepcion', 'veterinario', 'tecnico'] },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Rol actualizado' }, 400: error, 401: error, 403: error, 404: error, 500: error },
      },
      patch: {
        tags: ['Usuarios'],
        summary: 'Cambiar nombre o correo',
        description: 'La propia cuenta o admin. El rol en este cuerpo responde 400.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  nombre: { type: 'string' },
                  correo: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Datos actualizados' }, 400: error, 401: error, 403: error, 404: error, 409: error, 500: error },
      },
    },
    '/api/usuarios/{id}/desactivar': {
      patch: {
        tags: ['Usuarios'],
        summary: 'Desactivar una cuenta',
        description: 'Solo admin. No desactiva administradores ni la propia cuenta.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Cuenta desactivada' }, 400: error, 401: error, 403: error, 404: error, 500: error },
      },
    },
    '/api/usuarios/{id}/activar': {
      patch: {
        tags: ['Usuarios'],
        summary: 'Reactivar una cuenta',
        description: 'Solo admin. Cambia activo a verdadero. No reactiva administradores ni modifica otros datos.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Cuenta reactivada' }, 400: error, 401: error, 403: error, 404: error, 500: error },
      },
    },
    '/api/servicios': {
      get: {
        tags: ['Servicios'],
        summary: 'Listar servicios',
        description: 'Sin token, o con rol cliente, solo activos. El personal ve también los inactivos. No incluye datos de dueños.',
        security: [{}, { bearerAuth: [] }],
        responses: {
          200: {
            description: 'Arreglo de servicios',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Servicio' } },
              },
            },
          },
          401: error,
          500: error,
        },
      },
      post: {
        tags: ['Servicios'],
        summary: 'Crear servicio',
        description: 'Admin o recepción.',
        security: bearer,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ServicioEntrada' } } },
        },
        responses: { 201: { description: 'Creado' }, 400: error, 401: error, 403: error, 409: error, 500: error },
      },
    },
    '/api/servicios/{id}': {
      get: {
        tags: ['Servicios'],
        summary: 'Detalle de un servicio',
        description: 'Misma visibilidad que el listado. Un inactivo oculto responde 404.',
        security: [{}, { bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Servicio' }, 400: error, 401: error, 404: error, 500: error },
      },
      put: {
        tags: ['Servicios'],
        summary: 'Modificar servicio',
        description: 'Admin o recepción.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ServicioEntrada' } } },
        },
        responses: { 200: { description: 'Actualizado' }, 400: error, 401: error, 403: error, 404: error, 409: error, 500: error },
      },
      delete: {
        tags: ['Servicios'],
        summary: 'Eliminar servicio',
        description: 'Solo admin. Si hay citas asociadas responde 409 y conviene desactivarlo.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 204: { description: 'Eliminado' }, 400: error, 401: error, 403: error, 404: error, 409: error, 500: error },
      },
    },
    '/api/mascotas': {
      get: {
        tags: ['Mascotas'],
        summary: 'Listar mascotas activas',
        description: 'El cliente solo recibe las suyas. El personal ve las de la clínica, con el correo del tutor.',
        security: bearer,
        responses: { 200: { description: 'Arreglo de mascotas' }, 401: error, 403: error, 500: error },
      },
      post: {
        tags: ['Mascotas'],
        summary: 'Registrar mascota',
        description: 'Cliente, admin o recepción. Veterinario y técnico reciben 403.',
        security: bearer,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/MascotaEntrada' } } },
        },
        responses: { 201: { description: 'Creada' }, 400: error, 401: error, 403: error, 500: error },
      },
    },
    '/api/mascotas/{id}': {
      patch: {
        tags: ['Mascotas'],
        summary: 'Editar o desactivar una mascota',
        description: 'El cliente solo modifica las suyas. Admin y recepción pueden modificar cualquiera. Requiere GRANT UPDATE en RDS.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/MascotaParcial' } } },
        },
        responses: { 200: { description: 'Actualizada' }, 400: error, 401: error, 403: error, 404: error, 500: error },
      },
    },
    '/api/citas': {
      get: {
        tags: ['Citas'],
        summary: 'Listar citas según el rol',
        description: 'Cliente: las suyas. Veterinario: las asignadas. Admin, recepción y técnico: todas, con un máximo de 200.',
        security: bearer,
        parameters: [{
          name: 'estado',
          in: 'query',
          schema: { type: 'string', enum: ['pendiente', 'confirmada', 'atendida', 'cancelada'] },
        }],
        responses: { 200: { description: 'Arreglo de citas' }, 400: error, 401: error, 403: error, 500: error },
      },
      post: {
        tags: ['Citas'],
        summary: 'Agendar una cita',
        description: 'Cliente, admin o recepción. La fecha debe ser futura. El precio sale del servicio. Si hay veterinario, se rechaza con 409 cuando el intervalo se cruza con otra cita pendiente o confirmada, según la duración de cada servicio.',
        security: bearer,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/CitaEntrada' } } },
        },
        responses: { 201: { description: 'Cita pendiente' }, 400: error, 401: error, 403: error, 409: error, 500: error },
      },
    },
    '/api/citas/{id}': {
      get: {
        tags: ['Citas'],
        summary: 'Detalle de una cita visible para el rol',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Cita' }, 400: error, 401: error, 403: error, 404: error, 500: error },
      },
    },
    '/api/citas/{id}/estado': {
      patch: {
        tags: ['Citas'],
        summary: 'Confirmar, atender o cancelar',
        description: 'Confirmar: admin o recepción, desde pendiente, con veterinario activo. Atender: veterinario asignado o admin, desde confirmada. Cancelar: dueño, admin o recepción, desde pendiente o confirmada. Una transición inválida o un horario ocupado responden 409. La operación usa una transacción.',
        security: bearer,
        parameters: [{
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CambioEstado' },
            },
          },
        },
        responses: {
          200: { description: 'Estado actualizado' },
          400: error,
          401: error,
          403: error,
          404: error,
          409: error,
          500: error,
        },
      },
    },
    '/api/contacto': {
      post: {
        tags: ['Contacto'],
        summary: 'Enviar un mensaje de contacto',
        description: 'Público. Máximo 5 solicitudes por IP cada 15 minutos.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ContactoEntrada' },
            },
          },
        },
        responses: {
          201: {
            description: 'Mensaje recibido',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ContactoCreadoRespuesta' },
              },
            },
          },
          400: error,
          429: error,
          500: error,
        },
      },
      get: {
        tags: ['Contacto'],
        summary: 'Listar mensajes de contacto',
        description: 'Solo administrador. Permite filtrar por estado y paginar los resultados.',
        security: bearer,
        parameters: [
          {
            name: 'pagina',
            in: 'query',
            schema: { type: 'integer', minimum: 1, default: 1 },
          },
          {
            name: 'limite',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
          {
            name: 'estado',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['nuevo', 'leido', 'respondido', 'archivado'],
            },
          },
        ],
        responses: {
          200: {
            description: 'Mensajes y datos de paginación',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ContactoListadoRespuesta' },
              },
            },
          },
          400: error,
          401: error,
          403: error,
          500: error,
        },
      },
    },
    '/api/contacto/{id}/estado': {
      patch: {
        tags: ['Contacto'],
        summary: 'Actualizar estado de un mensaje',
        description: 'Solo administrador.',
        security: bearer,
        parameters: [{
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ContactoCambioEstado' },
            },
          },
        },
        responses: {
          200: {
            description: 'Estado actualizado',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ContactoActualizadoRespuesta' },
              },
            },
          },
          400: error,
          401: error,
          403: error,
          404: error,
          500: error,
        },
      },
    },
  },
}

module.exports = especificacion
