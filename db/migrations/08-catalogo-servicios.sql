-- Fase D1: catálogo extendido de servicios (local; no RDS prod sin autorización).
-- Codigos LEGACY-* no aparecen en el Excel Forma A (evitan colisión con SV/VA/DE/…).

ALTER TABLE public.servicios
    ADD COLUMN IF NOT EXISTS codigo character varying(20),
    ADD COLUMN IF NOT EXISTS categoria character varying(80),
    ADD COLUMN IF NOT EXISTS especie character varying(120),
    ADD COLUMN IF NOT EXISTS reservable_agenda boolean DEFAULT true NOT NULL,
    ADD COLUMN IF NOT EXISTS tipo_catalogo character varying(20);

CREATE UNIQUE INDEX IF NOT EXISTS servicios_codigo_unico
    ON public.servicios (codigo)
    WHERE codigo IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_servicios_categoria ON public.servicios (categoria);
CREATE INDEX IF NOT EXISTS idx_servicios_reservable ON public.servicios (reservable_agenda) WHERE activo = true;

COMMENT ON COLUMN public.servicios.reservable_agenda IS
    'Si false: procedimiento de catálogo informativo o que requiere coordinación (p. ej. algunos OT).';

COMMENT ON COLUMN public.servicios.codigo IS
    'SV001 alinea con Excel; LEGACY-* reserva citas históricas sin colisionar con el catálogo importado.';

-- Conservar los 4 servicios semilla (ids usados por citas existentes).
UPDATE public.servicios SET
    codigo = COALESCE(codigo, 'SV001'),
    categoria = COALESCE(categoria, 'Consultas'),
    especie = COALESCE(especie, 'Perro / Gato'),
    tipo_catalogo = COALESCE(tipo_catalogo, 'SV')
WHERE lower(btrim(nombre)) = 'consulta general' AND codigo IS NULL;

UPDATE public.servicios SET
    codigo = COALESCE(codigo, 'LEGACY-VAC'),
    categoria = COALESCE(categoria, 'Vacunación'),
    especie = COALESCE(especie, 'Perro / Gato'),
    tipo_catalogo = COALESCE(tipo_catalogo, 'VA'),
    reservable_agenda = true
WHERE lower(btrim(nombre)) = 'vacunación' AND codigo IS NULL;

UPDATE public.servicios SET
    codigo = COALESCE(codigo, 'LEGACY-DES'),
    categoria = COALESCE(categoria, 'Desparasitación'),
    especie = COALESCE(especie, 'Perro / Gato'),
    tipo_catalogo = COALESCE(tipo_catalogo, 'DE')
WHERE lower(btrim(nombre)) = 'desparasitación' AND codigo IS NULL;

UPDATE public.servicios SET
    codigo = COALESCE(codigo, 'LEGACY-PESO'),
    categoria = COALESCE(categoria, 'Consultas'),
    especie = COALESCE(especie, 'Perro / Gato'),
    tipo_catalogo = COALESCE(tipo_catalogo, 'SV')
WHERE lower(btrim(nombre)) = 'control de peso' AND codigo IS NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.servicios TO vet_app;