-- Fase B3: asignación de técnicos a citas y tareas operativas.
-- Ejecutar en entorno de prueba/RDS solo con respaldo y autorización.

CREATE TABLE IF NOT EXISTS public.cita_tecnico_asignacion (
    cita_id uuid NOT NULL REFERENCES public.citas(id) ON DELETE CASCADE,
    tecnico_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    asignado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (cita_id, tecnico_id)
);

CREATE INDEX IF NOT EXISTS idx_cita_tecnico_tecnico
    ON public.cita_tecnico_asignacion (tecnico_id, cita_id);

CREATE TABLE IF NOT EXISTS public.tecnico_tarea (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    tecnico_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
    cita_id uuid REFERENCES public.citas(id) ON DELETE SET NULL,
    categoria varchar(40) NOT NULL,
    titulo varchar(200) NOT NULL,
    estado varchar(20) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN ('pendiente', 'en_proceso', 'completada')),
    notas text,
    creado_por uuid REFERENCES public.usuarios(id),
    creado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    actualizado_en timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tecnico_tarea_tecnico_estado
    ON public.tecnico_tarea (tecnico_id, estado);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cita_tecnico_asignacion TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tecnico_tarea TO vet_app;