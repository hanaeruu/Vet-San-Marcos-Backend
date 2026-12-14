-- Ejecutar desde un usuario autorizado para crear tablas

BEGIN;

CREATE TABLE IF NOT EXISTS public.mensaje_contacto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre varchar(100) NOT NULL,
    correo varchar(254) NOT NULL,
    asunto varchar(150) NOT NULL,
    mensaje text NOT NULL,

    estado varchar(20) DEFAULT 'nuevo' NOT NULL,

    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,

    CONSTRAINT mensaje_contacto_pkey
        PRIMARY KEY (id),

    CONSTRAINT mensaje_contacto_nombre_check
        CHECK (btrim(nombre) <> ''),

    CONSTRAINT mensaje_contacto_correo_check
        CHECK (
            correo = lower(btrim(correo))
            AND btrim(correo) <> ''
        ),

    CONSTRAINT mensaje_contacto_asunto_check
        CHECK (btrim(asunto) <> ''),

    CONSTRAINT mensaje_contacto_mensaje_check
        CHECK (
            char_length(btrim(mensaje)) BETWEEN 1 AND 5000
        ),

    CONSTRAINT mensaje_contacto_estado_check
        CHECK (
            estado IN ('nuevo', 'leido', 'respondido', 'archivado')
        )
);

-- Índice para filtrar por estado y ordenar por fecha.
CREATE INDEX IF NOT EXISTS idx_mensaje_contacto_estado_fecha
    ON public.mensaje_contacto (estado, creado_en DESC);

-- Índice para el listado general más reciente.
CREATE INDEX IF NOT EXISTS idx_mensaje_contacto_fecha
    ON public.mensaje_contacto (creado_en DESC);

-- Permisos mínimos si existe el usuario de aplicación de producción.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles
        WHERE rolname = 'vet_app'
    ) THEN
        EXECUTE
            'GRANT SELECT, INSERT, UPDATE
             ON TABLE public.mensaje_contacto TO vet_app';
    END IF;
END
$$;

COMMIT;

-- ============================================================
-- ROLLBACK DOCUMENTADO
--
-- No se ejecuta automáticamente.
-- En una base local desechable, y después de respaldar los mensajes necesarios, un operador autorizado puede revertir:
--
-- DROP TABLE public.mensaje_contacto;
--
-- No ejecutar este rollback en producción como mecanismo rutinario.
-- Eliminaría permanentemente los mensajes almacenados.
-- ============================================================
