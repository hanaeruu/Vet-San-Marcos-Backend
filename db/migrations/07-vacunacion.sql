-- Fase C2: historial de vacunación por mascota (local / prueba; no RDS prod sin autorización).

CREATE TABLE IF NOT EXISTS public.vacuna_aplicacion (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    mascota_id uuid NOT NULL
        REFERENCES public.mascotas (id) ON DELETE CASCADE,
    nombre_vacuna character varying(200) NOT NULL,
    fecha_aplicacion date NOT NULL,
    profesional_id uuid NOT NULL
        REFERENCES public.usuarios (id),
    lote character varying(120),
    proxima_dosis date,
    observaciones text,
    atencion_id uuid
        REFERENCES public.atencion_clinica (id) ON DELETE SET NULL,
    cita_id uuid
        REFERENCES public.citas (id) ON DELETE SET NULL,
    registrado_por uuid NOT NULL
        REFERENCES public.usuarios (id),
    inventario_producto_id uuid,
    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT vacuna_nombre_no_vacio CHECK (btrim(nombre_vacuna) <> ''),
    CONSTRAINT vacuna_proxima_post_aplicacion CHECK (
        proxima_dosis IS NULL OR proxima_dosis >= fecha_aplicacion
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS vacuna_aplicacion_sin_duplicado_dia
    ON public.vacuna_aplicacion (
        mascota_id,
        lower(btrim(nombre_vacuna)),
        fecha_aplicacion
    );

CREATE INDEX IF NOT EXISTS idx_vacuna_aplicacion_mascota_fecha
    ON public.vacuna_aplicacion (mascota_id, fecha_aplicacion DESC);

CREATE INDEX IF NOT EXISTS idx_vacuna_aplicacion_proxima
    ON public.vacuna_aplicacion (proxima_dosis)
    WHERE proxima_dosis IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vacuna_aplicacion_profesional
    ON public.vacuna_aplicacion (profesional_id, fecha_aplicacion DESC);

CREATE TABLE IF NOT EXISTS public.vacuna_aplicacion_revision (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    vacuna_id uuid NOT NULL
        REFERENCES public.vacuna_aplicacion (id) ON DELETE CASCADE,
    editado_por uuid NOT NULL
        REFERENCES public.usuarios (id),
    editado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    datos_anteriores jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vacuna_revision_vacuna
    ON public.vacuna_aplicacion_revision (vacuna_id, editado_en DESC);

COMMENT ON COLUMN public.vacuna_aplicacion.inventario_producto_id IS
    'Reservado para fase inventario: producto administrado (sin descontar stock en C2).';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vacuna_aplicacion TO vet_app;
GRANT SELECT, INSERT ON public.vacuna_aplicacion_revision TO vet_app;