/**
 * The public FK dataset stores most joins twice, once from each table, so a
 * schema edge does not say which table holds the key. Draw every join once, and
 * give it a direction only when something proves it.
 */

// a documented pair may end in a remark: `A.X → B.Y (after posting)`
const FIELD_PAIR = /^([^.]+)\.(\S+) [→=] ([^.]+)\.(\S+)(?: \(.*\))?$/

const isRecId = (field) => field.toLowerCase() === 'recid'

const pairKey = (rel) => [rel.from, rel.to].sort().join('|')

const parseJoin = (text) => text.match(FIELD_PAIR)?.slice(1)

const joinKey = ([a, aField, b, bField]) => [`${a}.${aField}`, `${b}.${bField}`].sort().join('=').toLowerCase()

function joinLabel([a, aField, b, bField], from, arrow) {
  return a === from ? `${a}.${aField} ${arrow} ${b}.${bField}` : `${b}.${bField} ${arrow} ${a}.${aField}`
}

/**
 * @param {{ from: string; to: string; fields?: string[]; source?: string }[]} relations
 * @param {(table: string, field: string, target: string) => boolean} isDocumentedFk
 */
export function joinEdges(relations, isDocumentedFk) {
  const drawable = relations.filter((rel) => rel.from !== rel.to)
  const documented = new Map()
  const schema = new Map()

  for (const rel of drawable.filter((r) => r.source !== 'schema')) {
    const key = `${rel.from}|${rel.to}`
    const known = documented.get(key)
    if (known) known.fields = [...new Set([...known.fields, ...(rel.fields ?? [])])]
    else documented.set(key, { ...rel, fields: [...(rel.fields ?? [])], directed: true })
  }

  for (const rel of drawable.filter((r) => r.source === 'schema')) {
    const key = pairKey(rel)
    if (!schema.has(key)) schema.set(key, { rel, joins: new Map(), badges: new Set() })
    if (rel.badge) schema.get(key).badges.add(rel.badge)
    for (const join of (rel.fields ?? []).map(parseJoin)) {
      if (join && !schema.get(key).joins.has(joinKey(join))) schema.get(key).joins.set(joinKey(join), join)
    }
  }

  for (const edge of documented.values()) {
    const extra = schema.get(pairKey(edge))
    if (!extra) continue
    const known = new Set(edge.fields.map(parseJoin).filter(Boolean).map(joinKey))
    for (const [key, join] of extra.joins) {
      if (!known.has(key)) edge.fields.push(joinLabel(join, edge.from, '='))
    }
    schema.delete(pairKey(edge))
  }

  const joined = [...schema.values()].map(({ rel, joins, badges }) => {
    const holders = new Set()
    for (const [a, aField, b, bField] of joins.values()) {
      if (isDocumentedFk(a, aField, b) || (isRecId(bField) && !isRecId(aField))) holders.add(a)
      if (isDocumentedFk(b, bField, a) || (isRecId(aField) && !isRecId(bField))) holders.add(b)
    }
    const directed = holders.size === 1
    const from = directed ? [...holders][0] : rel.from
    const to = from === rel.from ? rel.to : rel.from
    return { ...rel, badge: [...badges].join('; '), from, to, fields: [...joins.values()].map((join) => joinLabel(join, from, directed ? '→' : '=')), directed }
  })

  return [...documented.values(), ...joined]
}

/**
 * The joins that only the FK dataset knows, each listed once. A field pair that a documented relation
 * already has is left out.
 */
export function schemaOnlyJoins(schemaEdges, documented, isDocumentedFk) {
  const known = new Set(documented.flatMap((rel) => rel.fields ?? []).map(parseJoin).filter(Boolean).map(joinKey))
  return joinEdges(schemaEdges, isDocumentedFk)
    .map((edge) => ({ ...edge, fields: edge.fields.filter((text) => !known.has(joinKey(parseJoin(text)))) }))
    .filter((edge) => edge.fields.length)
}
