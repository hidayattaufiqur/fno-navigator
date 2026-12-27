import { tableDefs } from '../data/flows'

/** The table pages name this field as a key to `target`. */
export function isDocumentedFk(table, field, target) {
  const def = tableDefs[table]?.fields?.find((f) => f.name.toLowerCase() === field.toLowerCase())
  return def?.fkTarget?.split('.')[0] === target
}
