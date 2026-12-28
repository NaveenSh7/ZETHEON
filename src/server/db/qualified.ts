import { getTableName, sql, type Column, type Table } from "drizzle-orm";

/**
 * A column with its table's name in front, always. Drizzle leaves the table off when a
 * query reads a single table, and inside a subquery a bare `"id"` would then mean the
 * subquery's own table. Use it for every column a count or exists subquery mentions.
 */
export function qualified(column: Column) {
  return sql.raw(`"${getTableName(column.table)}"."${column.name}"`);
}

/**
 * The order rows were saved in. Times are kept to the second, so this settles ties
 * between two posts or comments saved in the same second.
 */
export function savedOrder(table: Table) {
  return sql.raw(`"${getTableName(table)}".rowid`);
}
