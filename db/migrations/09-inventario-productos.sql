-- Fase D2–D3: inventario persistente con lotes y movimientos auditables.

CREATE TABLE IF NOT EXISTS public.inventario_producto (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    codigo character varying(20) NOT NULL,
    nombre character varying(200) NOT NULL,
    categoria character varying(80) NOT NULL,
    presentacion character varying(200),
    unidad character varying(20) NOT NULL DEFAULT 'unidad',
    especie character varying(120),
    stock_minimo integer NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
    precio_referencia numeric(12, 2) CHECK (precio_referencia IS NULL OR precio_referencia >= 0),
    activo boolean NOT NULL DEFAULT true,
    requiere_lote boolean NOT NULL DEFAULT true,
    requiere_vencimiento boolean NOT NULL DEFAULT true,
    servicio_id uuid REFERENCES public.servicios (id) ON DELETE SET NULL,
    creado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventario_producto_codigo_unico UNIQUE (codigo),
    CONSTRAINT inventario_producto_nombre_check CHECK (btrim(nombre) <> '')
);

CREATE TABLE IF NOT EXISTS public.inventario_lote (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    producto_id uuid NOT NULL
        REFERENCES public.inventario_producto (id) ON DELETE RESTRICT,
    codigo_lote character varying(120) NOT NULL,
    fecha_vencimiento date,
    fecha_ingreso date NOT NULL DEFAULT CURRENT_DATE,
    cantidad_inicial integer NOT NULL CHECK (cantidad_inicial >= 0),
    cantidad_disponible integer NOT NULL CHECK (cantidad_disponible >= 0),
    registrado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventario_lote_producto_codigo_unico UNIQUE (producto_id, codigo_lote),
    CONSTRAINT inventario_lote_disponible_lte_inicial CHECK (cantidad_disponible <= cantidad_inicial)
);

CREATE TABLE IF NOT EXISTS public.inventario_movimiento (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    producto_id uuid NOT NULL
        REFERENCES public.inventario_producto (id) ON DELETE RESTRICT,
    lote_id uuid REFERENCES public.inventario_lote (id) ON DELETE RESTRICT,
    tipo character varying(30) NOT NULL
        CHECK (tipo IN (
            'entrada', 'salida', 'ajuste', 'consumo_vacuna', 'consumo_clinico', 'devolucion'
        )),
    cantidad integer NOT NULL CHECK (cantidad > 0),
    cantidad_antes integer,
    cantidad_despues integer,
    motivo text,
    referencia_tipo character varying(40),
    referencia_id uuid,
    usuario_id uuid NOT NULL REFERENCES public.usuarios (id),
    notas text,
    creado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventario_mov_motivo_ajuste CHECK (
        tipo <> 'ajuste' OR (motivo IS NOT NULL AND btrim(motivo) <> '')
    ),
    CONSTRAINT inventario_mov_lote_obligatorio CHECK (
        tipo NOT IN ('entrada', 'salida', 'ajuste', 'consumo_vacuna', 'consumo_clinico', 'devolucion')
        OR lote_id IS NOT NULL
    ),
    CONSTRAINT inventario_mov_cantidades_coherentes CHECK (
        cantidad_antes IS NULL OR cantidad_despues IS NULL
        OR (
            tipo IN ('salida', 'consumo_vacuna', 'consumo_clinico')
            AND cantidad_despues = cantidad_antes - cantidad
        )
        OR (
            tipo IN ('entrada', 'devolucion')
            AND cantidad_despues = cantidad_antes + cantidad
        )
        OR (tipo = 'ajuste')
    )
);

CREATE INDEX IF NOT EXISTS idx_inventario_mov_producto_fecha
    ON public.inventario_movimiento (producto_id, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_inventario_lote_vence
    ON public.inventario_lote (fecha_vencimiento)
    WHERE cantidad_disponible > 0;

CREATE INDEX IF NOT EXISTS idx_inventario_lote_producto
    ON public.inventario_lote (producto_id, fecha_vencimiento);

CREATE OR REPLACE VIEW public.inventario_stock_resumen AS
SELECT
    p.id AS producto_id,
    p.codigo,
    p.nombre,
    p.stock_minimo,
    COALESCE(SUM(l.cantidad_disponible), 0)::integer AS stock_total
FROM public.inventario_producto p
LEFT JOIN public.inventario_lote l ON l.producto_id = p.id
GROUP BY p.id, p.codigo, p.nombre, p.stock_minimo;

CREATE OR REPLACE FUNCTION public.inventario_movimiento_validar_lote_producto()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.lote_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.inventario_lote l
            WHERE l.id = NEW.lote_id
              AND l.producto_id = NEW.producto_id
        ) THEN
            RAISE EXCEPTION 'inventario_movimiento: el lote no pertenece al producto indicado'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventario_movimiento_validar_lote ON public.inventario_movimiento;
CREATE TRIGGER trg_inventario_movimiento_validar_lote
    BEFORE INSERT OR UPDATE OF producto_id, lote_id
    ON public.inventario_movimiento
    FOR EACH ROW
    EXECUTE FUNCTION public.inventario_movimiento_validar_lote_producto();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventario_producto TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inventario_lote TO vet_app;
GRANT SELECT, INSERT ON public.inventario_movimiento TO vet_app;
GRANT SELECT ON public.inventario_stock_resumen TO vet_app;