import { integrationDatabaseCreate } from "./integration-database.ts";
import {
	type ProductionServer,
	productionServerStart,
} from "./production-server.ts";

/** Boots the production build on its own database; `stop` stops the Server, then drops the database. */
export const integrationServerStart = async (): Promise<ProductionServer> => {
	const database = await integrationDatabaseCreate();
	const server = await productionServerStart({
		databaseUrl: database.databaseUrl,
	});
	return {
		...server,
		stop: async () => {
			const code = await server.stop();
			await database.drop();
			return code;
		},
	};
};
