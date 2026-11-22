-- Permisos y nota de solapamiento para RDS.
-- Este archivo NO lo ejecuta Express.
-- Hay que revisarlo y aplicarlo a mano, con un usuario administrador de la base,
-- solo si una operación responde que la base todavía no permite el cambio.
--
-- El registro, el login y el catálogo ya funcionan en el RDS actual.
-- Repetir un GRANT que ya existe no borra datos.

GRANT USAGE ON SCHEMA public TO vet_app;

GRANT SELECT, INSERT, UPDATE ON public.usuarios TO vet_app;
GRANT SELECT, INSERT, UPDATE ON public.clientes TO vet_app;
GRANT SELECT, INSERT, UPDATE ON public.mascotas TO vet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.servicios TO vet_app;
GRANT SELECT, INSERT, UPDATE ON public.citas TO vet_app;

-- El índice citas_veterinario_hora_unica solo impide dos citas vigentes
-- del mismo veterinario en el mismo instante.
-- El cruce por duración (por ejemplo 10:00 por 60 minutos contra 10:30)
-- lo rechaza la API con HTTP 409, dentro de una transacción.
-- No se agrega un constraint de exclusión para no exigir la extensión btree_gist.
