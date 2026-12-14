-- Fase C1: fichas clínicas y atenciones (entorno local / prueba; no RDS prod sin autorización).

CREATE TABLE IF NOT EXISTS public.ficha_clinica (
    mascota_id uuid NOT NULL PRIMARY KEY
        REFERENCES public.mascotas (id) ON DELETE CASCADE,
    alergias text,
    antecedentes text,
    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS public.atencion_clinica (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    mascota_id uuid NOT NULL
        REFERENCES public.mascotas (id) ON DELETE CASCADE,
    veterinario_id uuid NOT NULL
        REFERENCES public.usuarios (id),
    cita_id uuid
        REFERENCES public.citas (id) ON DELETE SET NULL,
    atendido_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    motivo character varying(500) NOT NULL,
    sintomas text,
    observaciones text,
    diagnostico text,
    tratamiento text,
    medicamentos text,
    indicaciones text,
    proximo_control date,
    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT atencion_motivo_check CHECK (btrim(motivo) <> '')
);

CREATE INDEX IF NOT EXISTS idx_atencion_clinica_mascota_fecha
    ON public.atencion_clinica (mascota_id, atendido_en DESC);

CREATE INDEX IF NOT EXISTS idx_atencion_clinica_veterinario
    ON public.atencion_clinica (veterinario_id, atendido_en DESC);

CREATE TABLE IF NOT EXISTS public.atencion_clinica_revision (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    atencion_id uuid NOT NULL
        REFERENCES public.atencion_clinica (id) ON DELETE CASCADE,
    editado_por uuid NOT NULL
        REFERENCES public.usuarios (id),
    editado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    datos_anteriores jsonb NOT NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ficha_clinica TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.atencion_clinica TO vet_app;
GRANT SELECT, INSERT ON public.atencion_clinica_revision TO vet_app;