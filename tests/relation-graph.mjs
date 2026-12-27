import assert from 'node:assert/strict'
import { joinEdges } from '../src/lib/graph/joinEdges.js'
import { orbitCost, orbitOrder, orbitPoints } from '../src/lib/graph/orbitOrder.js'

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
  const names = ['A', 'B', 'C', 'D', 'E', 'F']
  const pairs = [['A', 'D'], ['B', 'E'], ['C', 'F']]
  const order = orbitOrder(names, pairs)
  assert.deepEqual([...order].sort(), names, 'ordering must keep every table')
  assert.equal(orbitCost(order, pairs), 0, 'three separate pairs can always be drawn without crossings')
}
for (let count = 1; count <= 60; count++) {
  const { points } = orbitPoints(count, 290, 134, 32)
  points.forEach((p, i) => points.slice(i + 1).forEach((q) => {
    assert.ok(Math.abs(p.x - q.x) >= 133.9 || Math.abs(p.y - q.y) >= 31.9, `boxes overlap with ${count} tables (orbitPoints)`)
  }))
}
console.log('OK relation graph — joins drawn once, direction only with proof, order without crossings, boxes apart')
