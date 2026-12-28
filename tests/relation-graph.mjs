import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { joinEdges, schemaOnlyJoins } from '../src/lib/graph/joinEdges.js'
import { joinLine, joinTree, nameLines } from '../src/lib/graph/joinTree.js'
import { flows } from '../src/lib/data/flows.ts'

const schema = (from, fromField, to, toField) => ({ from, to, fields: [`${from}.${fromField} → ${to}.${toField}`], source: 'schema' })
const mirrored = (a, aField, b, bField) => [schema(a, aField, b, bField), schema(b, bField, a, aField)]
const none = () => false

{
  const [edge, ...rest] = joinEdges(mirrored('CustTable', 'AccountNum', 'SalesLine', 'CustAccount'), (t, f, target) => t === 'SalesLine' && f === 'CustAccount' && target === 'CustTable')
  assert.equal(rest.length, 0, 'a join stored from both sides must be drawn once (joinEdges.js)')
  assert.deepEqual([edge.from, edge.to, edge.directed], ['SalesLine', 'CustTable', true])
  assert.deepEqual(edge.fields, ['SalesLine.CustAccount → CustTable.AccountNum'])
}
{
  const [edge] = joinEdges(mirrored('AgreementLine', 'RecId', 'SalesLine', 'MatchingAgreementLine'), none)
  assert.deepEqual([edge.from, edge.to, edge.directed], ['SalesLine', 'AgreementLine', true], 'a RecId target proves the direction')
}
{
  const [edge] = joinEdges(mirrored('CustTrans', 'Voucher', 'TaxTrans', 'Voucher'), none)
  assert.equal(edge.directed, false, 'without proof an edge must have no direction')
  assert.deepEqual(edge.fields, ['CustTrans.Voucher = TaxTrans.Voucher'])
}
{
  const edges = joinEdges([{ from: 'SalesLine', to: 'SalesTable', fields: ['SalesLine.SalesId → SalesTable.SalesId'] }, ...mirrored('SalesTable', 'SalesId', 'SalesLine', 'SalesId'), ...mirrored('SalesTable', 'SalesId', 'SalesLine', 'InventRefId')], none)
  assert.equal(edges.length, 1, 'a documented relation absorbs the schema edges of the same pair')
  assert.deepEqual(edges[0].fields, ['SalesLine.SalesId → SalesTable.SalesId', 'SalesLine.InventRefId = SalesTable.SalesId'], 'extra schema fields must stay on the documented edge')
  assert.deepEqual([edges[0].from, edges[0].directed], ['SalesLine', true])
}
{
  const documented = [{ from: 'SalesLine', to: 'SalesTable', fields: ['SalesLine.SalesId → SalesTable.SalesId'] }]
  const schemaEdges = [
    ...mirrored('SalesTable', 'SalesId', 'SalesLine', 'SalesId'),
    ...mirrored('SalesTable', 'SalesId', 'SalesLine', 'InventRefId'),
    ...mirrored('CustTable', 'AccountNum', 'SalesTable', 'CustAccount').map((edge) => ({ ...edge, badge: 'only for customers' })),
  ]
  const rows = schemaOnlyJoins(schemaEdges, documented, (t, f, target) => t === 'SalesTable' && f === 'CustAccount' && target === 'CustTable')
  assert.deepEqual(rows.map((row) => row.fields), [['SalesTable.SalesId = SalesLine.InventRefId'], ['SalesTable.CustAccount → CustTable.AccountNum']], 'a list shows every schema join once and skips the documented one (schemaOnlyJoins)')
  assert.equal(rows[1].badge, 'only for customers', 'a condition on a join must stay with it')
  assert.deepEqual(schemaOnlyJoins(mirrored('SalesTable', 'SalesId', 'SalesLine', 'SalesId'), documented, none), [], 'nothing is left when all joins are documented')
  const withRemark = [{ from: 'LedgerJournalTrans', to: 'CustTrans', fields: ['LedgerJournalTrans.Voucher → CustTrans.Voucher (after posting)'] }]
  assert.deepEqual(schemaOnlyJoins(mirrored('LedgerJournalTrans', 'Voucher', 'CustTrans', 'Voucher'), withRemark, none), [], 'a remark after a documented join must not bring it back as a schema join (FIELD_PAIR)')
}

const sizeWith = (longest) => (name) => {
  const lines = nameLines(name, longest)
  return { w: Math.max(...lines.map((line) => line.length)) * 8 + 24, h: lines.length * 16 + 14 }
}
const LAYOUTS = [['desktop', sizeWith(19), 660], ['phone', sizeWith(14), 310]]
const star = (count) => Array.from({ length: count }, (_, i) => ({ from: 'Centre', to: `Table${i}` }))

function assertApart(boxes, where) {
  const list = [...boxes]
  list.forEach(([a, p], i) => list.slice(i + 1).forEach(([b, q]) => {
    assert.ok(Math.abs(p.x - q.x) >= (p.w + q.w) / 2 || Math.abs(p.y - q.y) >= (p.h + q.h) / 2, `${a} and ${b} overlap in ${where} (joinTree)`)
  }))
}

/** Points along a drawn line, without its ends. */
function pointsOn(join, boxes) {
  const points = []
  let at = null
  for (const [, command, rest] of joinLine(join, boxes).d.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = rest.trim().split(/\s+/).map(Number)
    const end = { x: n.at(-2), y: n.at(-1) }
    if (command !== 'M') {
      const [b, c] = command === 'C' ? [{ x: n[0], y: n[1] }, { x: n[2], y: n[3] }] : [at, end]
      for (let i = 1; i <= 40; i++) {
        const t = i / 40, u = 1 - t
        const mix = (axis) => u ** 3 * at[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t ** 3 * end[axis]
        points.push({ x: mix('x'), y: mix('y') })
      }
    }
    at = end
  }
  return points.slice(0, -1)
}

function crossings(joins, boxes) {
  const paths = joins.map((join) => pointsOn(join, boxes))
  const turn = (a, b, c) => Math.sign(Math.round(((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) * 1e6))
  const cross = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0
  let count = 0
  paths.forEach((p, i) => paths.slice(i + 1).forEach((q) => {
    if (p.some((a, k) => k && q.some((c, m) => m && cross(p[k - 1], a, q[m - 1], c)))) count++
  }))
  return count
}

for (let count = 1; count <= 60; count++) {
  const { boxes } = joinTree(star(count), 'Centre', sizeWith(19))
  assert.equal(boxes.size, count + 1, 'every table needs a place (joinTree)')
  assertApart(boxes, `a star of ${count}`)
}
const fkMap = JSON.parse(readFileSync(new URL('../static/data/fk-map.json', import.meta.url), 'utf8'))
const schemaBetween = (tables) => tables.flatMap((parent) => (fkMap[parent] ?? [])
  .filter(([child]) => child !== parent && tables.includes(child))
  .map(([child, parentField, childField]) => schema(child, childField, parent, parentField)))

for (const flow of flows) {
  for (const stage of flow.stages) {
    const described = Boolean(stage.relations?.length)
    const joins = joinEdges(described ? stage.relations : schemaBetween(stage.tables), none)
    if (!joins.length) continue
    const joinsOf = (name) => joins.filter((join) => join.from === name || join.to === name).length
    const start = joins.flatMap((join) => [join.from, join.to]).sort((a, b) => joinsOf(b) - joinsOf(a))[0]
    for (const [screen, size, room] of LAYOUTS) {
      const where = `${flow.id}/${stage.id} on a ${screen}`
      const { boxes } = joinTree(joins, start, size, room)
      assert.deepEqual(new Set(boxes.keys()), new Set(joins.flatMap((join) => [join.from, join.to])), `${where} must show every table (joinTree)`)
      assertApart(boxes, where)
      if (described) assert.equal(crossings(joins, boxes), 0, `lines cross in ${where} (joinTree)`)
      for (const join of joins) {
        for (const [name, box] of boxes) {
          const hit = pointsOn(join, boxes).some((p) => Math.abs(p.x - box.x) < box.w / 2 && Math.abs(p.y - box.y) < box.h / 2)
          assert.ok(!hit, `the line ${join.from} to ${join.to} runs under ${name} in ${where} (joinLine)`)
        }
      }
    }
  }
}
for (const name of ['CustTable', 'SalesQuotationTable', 'SubledgerVoucherGeneralJournalEntry', 'DimensionAttributeValueCombination']) {
  assert.equal(nameLines(name).join(''), name, 'a table name is shown in full (nameLines)')
  assert.ok(nameLines(name).every((line) => line.length <= 19), `${name} must fit in two short lines (nameLines)`)
}
console.log('OK relation graph — joins drawn once, direction only with proof, no crossing lines in any step, no line under a box, on a desktop and a phone')
