/**
 * The public FK dataset stores most joins twice, once from each table, so a
 * schema edge does not say which table holds the key. Draw every join once, and
 * give it a direction only when something proves it.
 */

const FIELD_PAIR = /^([^.]+)\.(\S+) → ([^.]+)\.(\S+)$/

const isRecId = (field) => field.toLowerCase() === 'recid'

/**
 * @param {{ from: string; to: string; fields?: string[]; source?: string }[]} relations
 * @param {(table: string, field: string, target: string) => boolean} isDocumentedFk
 */
export function joinEdges(relations, isDocumentedFk) {
  const documented = new Map()
  const schema = new Map()
  const documentedPairs = new Set()
  const pairKey = (rel) => [rel.from, rel.to].sort().join('|')

  for (const rel of relations) {
    if (rel.from === rel.to || rel.source === 'schema') continue
    documentedPairs.add(pairKey(rel))
    const key = `${rel.from}|${rel.to}`
    const known = documented.get(key)
    if (known) known.fields = [...new Set([...known.fields, ...(rel.fields ?? [])])]
    else documented.set(key, { ...rel, fields: [...(rel.fields ?? [])], directed: true })
  }

  for (const rel of relations) {
    if (rel.from === rel.to || rel.source !== 'schema' || documentedPairs.has(pairKey(rel))) continue
    const key = pairKey(rel)
    if (!schema.has(key)) schema.set(key, { rel, joins: new Map(), holders: new Set() })
    const { joins, holders } = schema.get(key)
    for (const text of rel.fields ?? []) {
      const [, a, aField, b, bField] = text.match(FIELD_PAIR) ?? []
      if (!a) continue
      const same = [`${a}.${aField}`, `${b}.${bField}`].sort().join('=').toLowerCase()
      if (!joins.has(same)) joins.set(same, [a, aField, b, bField])
      if (isDocumentedFk(a, aField, b) || (isRecId(bField) && !isRecId(aField))) holders.add(a)
      if (isDocumentedFk(b, bField, a) || (isRecId(aField) && !isRecId(bField))) holders.add(b)
    }
  }

  const joined = [...schema.values()].map(({ rel, joins, holders }) => {
    const directed = holders.size === 1
    const from = directed ? [...holders][0] : rel.from
    const to = from === rel.from ? rel.to : rel.from
    const fields = [...joins.values()].map(([a, aField, b, bField]) => {
      const [left, right] = a === from ? [`${a}.${aField}`, `${b}.${bField}`] : [`${b}.${bField}`, `${a}.${aField}`]
      return `${left} ${directed ? '→' : '='} ${right}`
    })
    return { ...rel, from, to, fields, directed }
  })

  return [...documented.values(), ...joined]
}
