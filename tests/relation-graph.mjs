import assert from 'node:assert/strict'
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

const size = (name) => ({ w: Math.max(...nameLines(name).map((line) => line.length)) * 8 + 24, h: nameLines(name).length * 16 + 14 })
const star = (count) => Array.from({ length: count }, (_, i) => ({ from: 'Centre', to: `Table${i}` }))

function assertApart(boxes, where) {
  const list = [...boxes]
  list.forEach(([a, p], i) => list.slice(i + 1).forEach(([b, q]) => {
    assert.ok(Math.abs(p.x - q.x) >= (p.w + q.w) / 2 || Math.abs(p.y - q.y) >= (p.h + q.h) / 2, `${a} and ${b} overlap in ${where} (joinTree)`)
  }))
}

/** Points along a drawn line, without its ends. */
function pointsOn(join, boxes) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = joinLine(join, boxes).d.match(/-?[\d.]+/g).map(Number)
  return Array.from({ length: 39 }, (_, i) => {
    const t = (i + 1) / 40, u = 1 - t
    const at = (a, b, c, d) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d
    return { x: at(x0, x1, x2, x3), y: at(y0, y1, y2, y3) }
  })
}

function crossings(joins, boxes) {
  const paths = joins.map((join) => pointsOn(join, boxes))
  const turn = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  const cross = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0
  let count = 0
  paths.forEach((p, i) => paths.slice(i + 1).forEach((q) => {
    if (p.some((a, k) => k && q.some((c, m) => m && cross(p[k - 1], a, q[m - 1], c)))) count++
  }))
  return count
}

for (let count = 1; count <= 60; count++) {
  const { boxes } = joinTree(star(count), 'Centre', size)
  assert.equal(boxes.size, count + 1, 'every table needs a place (joinTree)')
  assertApart(boxes, `a star of ${count}`)
}
for (const flow of flows) {
  for (const stage of flow.stages.filter((s) => s.relations?.length)) {
    const where = `${flow.id}/${stage.id}`
    const joins = joinEdges(stage.relations, none)
    const joinsOf = (name) => joins.filter((join) => join.from === name || join.to === name).length
    const start = joins.flatMap((join) => [join.from, join.to]).sort((a, b) => joinsOf(b) - joinsOf(a))[0]
    const { boxes } = joinTree(joins, start, size, 660)
    assert.deepEqual(new Set(boxes.keys()), new Set(joins.flatMap((join) => [join.from, join.to])), `${where} must show every table (joinTree)`)
    assertApart(boxes, where)
    assert.equal(crossings(joins, boxes), 0, `lines cross in ${where} (joinTree)`)
    for (const join of joins) {
      for (const [name, box] of boxes) {
        const hit = pointsOn(join, boxes).some((p) => Math.abs(p.x - box.x) < box.w / 2 && Math.abs(p.y - box.y) < box.h / 2)
        assert.ok(!hit, `the line ${join.from} to ${join.to} runs under ${name} in ${where} (joinLine)`)
      }
    }
  }
}
for (const name of ['CustTable', 'SalesQuotationTable', 'SubledgerVoucherGeneralJournalEntry', 'DimensionAttributeValueCombination']) {
  assert.equal(nameLines(name).join(''), name, 'a table name is shown in full (nameLines)')
  assert.ok(nameLines(name).every((line) => line.length <= 19), `${name} must fit in two short lines (nameLines)`)
}
console.log('OK relation graph — joins drawn once, direction only with proof, no crossing lines in any step, boxes apart')
