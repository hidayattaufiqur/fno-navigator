import { allTableNames } from './data/flows.ts'

const pages = new Set(allTableNames)

/**
 * Address of a table's page, or null when it has none. An `<a>` without an
 * href is plain text, so the result can go straight into the attribute.
 * @param {string} name 'Table' or 'Table.Field'
 */
export function tableHref(name) {
  const table = name.split('.')[0]
  return pages.has(table) ? `/tables/${table}` : null
}
