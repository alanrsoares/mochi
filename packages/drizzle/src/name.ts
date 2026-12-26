import { getTableUniqueName, type Table } from "drizzle-orm";

/** The name of a table for `Q.table`. It has the schema in front when that is not `public`. */
export const nameOf = (table: Table): string => getTableUniqueName(table).replace(/^public\./, "");
