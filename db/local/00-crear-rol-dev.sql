-- Ejecutar como superusuario postgres (solo entorno local).
-- Rol de aplicación aislado; no usar en RDS sin revisión.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vet_app') THEN
    CREATE ROLE vet_app LOGIN PASSWORD 'REEMPLAZAR_PASSWORD_DEV';
  END IF;
END
$$;