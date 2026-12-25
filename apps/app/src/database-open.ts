import { postgresPoolCreate } from "@n8io/baseline-postgres";

// The Postgres pool. Everything in a process shares it, so `max` is every Postgres connection the
// process opens: DATABASE_POOL_MAX, else 10 in the Server and 5 in the Worker. It returns that
// `poolMax` beside the pool, so nothing reads it back out of the driver's own options.
export const databaseOpen = ({
	connectTimeoutMs,
	poolMax,
	role,
	url,
}: {
	connectTimeoutMs?: number | null;
	poolMax?: number | null;
	role: "publisher" | "worker";
	url: string;
}) => {
	const max = poolMax ?? (role === "worker" ? 5 : 10);
	return {
		database:
			url === "memory://"
				? ("memory" as const)
				: postgresPoolCreate({
						connectTimeoutMs: connectTimeoutMs ?? null,
						databaseUrl: url,
						max,
					}),
		poolMax: max,
	};
};
