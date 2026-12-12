-- The role an agent uses to read the local database: schema, rows, query plans, and nothing else.
-- compose.yaml runs this when it first creates the Postgres volume; `pnpm dev:reset` then `pnpm dev`
-- recreates it on an older volume. Local only: never create it in production, never give an agent
-- the app role, and never point an agent at production data.
DO $$
BEGIN
	IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'agent_readonly') THEN
		CREATE ROLE agent_readonly LOGIN PASSWORD 'agent_readonly';
	END IF;
END
$$;

-- Reads every table in every schema, including those later migrations add. Writes nothing.
GRANT pg_read_all_data TO agent_readonly;
ALTER ROLE agent_readonly SET default_transaction_read_only = on;
ALTER ROLE agent_readonly SET statement_timeout = '30s';
