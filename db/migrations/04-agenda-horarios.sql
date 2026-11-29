-- Configuración de agenda (Fase A). Ejecutar manualmente en RDS tras respaldo y autorización.
-- Sin filas en agenda_jornada_clinica, la API no ofrece horarios ficticios.

CREATE TABLE IF NOT EXISTS public.agenda_jornada_clinica (
    id serial PRIMARY KEY,
    dia_semana smallint NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_apertura time NOT NULL,
    hora_cierre time NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    UNIQUE (dia_semana)
);

CREATE TABLE IF NOT EXISTS public.agenda_pausa_clinica (
    id serial PRIMARY KEY,
    dia_semana smallint NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio time NOT NULL,
    hora_fin time NOT NULL CHECK (hora_fin > hora_inicio)
);

CREATE TABLE IF NOT EXISTS public.agenda_cierre_excepcional (
    id serial PRIMARY KEY,
    fecha date NOT NULL UNIQUE,
    motivo character varying(200)
);

CREATE TABLE IF NOT EXISTS public.agenda_jornada_veterinario (
    veterinario_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    dia_semana smallint NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_apertura time NOT NULL,
    hora_cierre time NOT NULL,
    PRIMARY KEY (veterinario_id, dia_semana)
);

CREATE TABLE IF NOT EXISTS public.agenda_ausencia_veterinario (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    veterinario_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    inicio timestamptz NOT NULL,
    fin timestamptz NOT NULL CHECK (fin > inicio),
    motivo character varying(200)
);

CREATE INDEX IF NOT EXISTS idx_agenda_ausencia_vet_rango
    ON public.agenda_ausencia_veterinario (veterinario_id, inicio, fin);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_jornada_clinica TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_pausa_clinica TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_cierre_excepcional TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_jornada_veterinario TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_ausencia_veterinario TO vet_app;