import assert from 'node:assert/strict'
import { joinEdges, schemaOnlyJoins } from '../src/lib/graph/joinEdges.js'
import { nameLines, orbitCost, orbitOrder, orbitPoints } from '../src/lib/graph/orbitOrder.js'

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
{
  const names = ['A', 'B', 'C', 'D', 'E', 'F']
  const pairs = [['A', 'D'], ['B', 'E'], ['C', 'F']]
  const order = orbitOrder(names, pairs)
  assert.deepEqual([...order].sort(), names, 'ordering must keep every table')
  assert.equal(orbitCost(order, pairs), 0, 'three separate pairs can always be drawn without crossings')
}
for (let count = 1; count <= 60; count++) {
  const { points } = orbitPoints(count, 214, 180, 46)
  assert.equal(points.length, count, 'every table needs a place (orbitPoints)')
  const withCentre = [{ x: 0, y: 0 }, ...points]
  withCentre.forEach((p, i) => withCentre.slice(i + 1).forEach((q) => {
    assert.ok(Math.abs(p.x - q.x) >= 180 || Math.abs(p.y - q.y) >= 46, `boxes overlap with ${count} tables (orbitPoints)`)
  }))
}
for (const name of ['CustTable', 'SalesQuotationTable', 'SubledgerVoucherGeneralJournalEntry', 'DimensionAttributeValueCombination']) {
  assert.equal(nameLines(name).join(''), name, 'a table name is shown in full (nameLines)')
  assert.ok(nameLines(name).every((line) => line.length <= 21), `${name} must fit in two short lines (nameLines)`)
}
console.log('OK relation graph — joins drawn once, direction only with proof, order without crossings, boxes apart')
