-- Fase D4: enlace vacuna clínica ↔ producto, lote y movimiento.
-- RESTRICT (no SET NULL): preserva trazabilidad; producto/lote/movimiento no se borran si hay aplicación.

ALTER TABLE public.vacuna_aplicacion
    ADD COLUMN IF NOT EXISTS inventario_lote_id uuid,
    ADD COLUMN IF NOT EXISTS inventario_movimiento_id uuid;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vacuna_aplicacion_inventario_lote_fk'
    ) THEN
        ALTER TABLE public.vacuna_aplicacion
            ADD CONSTRAINT vacuna_aplicacion_inventario_lote_fk
            FOREIGN KEY (inventario_lote_id)
            REFERENCES public.inventario_lote (id) ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vacuna_aplicacion_inventario_mov_fk'
    ) THEN
        ALTER TABLE public.vacuna_aplicacion
            ADD CONSTRAINT vacuna_aplicacion_inventario_mov_fk
            FOREIGN KEY (inventario_movimiento_id)
            REFERENCES public.inventario_movimiento (id) ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vacuna_aplicacion_inventario_producto_fk'
    ) THEN
        ALTER TABLE public.vacuna_aplicacion
            ADD CONSTRAINT vacuna_aplicacion_inventario_producto_fk
            FOREIGN KEY (inventario_producto_id)
            REFERENCES public.inventario_producto (id) ON DELETE RESTRICT;
    END IF;
END $$;

ALTER TABLE public.vacuna_aplicacion DROP CONSTRAINT IF EXISTS vacuna_inventario_conjunto_chk;
ALTER TABLE public.vacuna_aplicacion ADD CONSTRAINT vacuna_inventario_conjunto_chk CHECK (
    (
        inventario_producto_id IS NULL
        AND inventario_lote_id IS NULL
        AND inventario_movimiento_id IS NULL
    ) OR (
        inventario_producto_id IS NOT NULL
        AND inventario_lote_id IS NOT NULL
        AND inventario_movimiento_id IS NOT NULL
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS vacuna_aplicacion_movimiento_unico
    ON public.vacuna_aplicacion (inventario_movimiento_id)
    WHERE inventario_movimiento_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.vacuna_aplicacion_validar_inventario()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.inventario_movimiento_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.inventario_movimiento m
        WHERE m.id = NEW.inventario_movimiento_id
          AND m.tipo = 'consumo_vacuna'
          AND m.lote_id = NEW.inventario_lote_id
          AND m.producto_id = NEW.inventario_producto_id
    ) THEN
        RAISE EXCEPTION 'vacuna_aplicacion: movimiento incoherente (tipo, lote o producto)'
            USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.vacuna_aplicacion v
        WHERE v.inventario_movimiento_id = NEW.inventario_movimiento_id
          AND v.id IS DISTINCT FROM NEW.id
    ) THEN
        RAISE EXCEPTION 'vacuna_aplicacion: movimiento de consumo ya vinculado'
            USING ERRCODE = 'unique_violation';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vacuna_aplicacion_validar_inventario ON public.vacuna_aplicacion;
CREATE TRIGGER trg_vacuna_aplicacion_validar_inventario
    BEFORE INSERT OR UPDATE OF inventario_producto_id, inventario_lote_id, inventario_movimiento_id
    ON public.vacuna_aplicacion
    FOR EACH ROW
    EXECUTE FUNCTION public.vacuna_aplicacion_validar_inventario();