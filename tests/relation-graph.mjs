import assert from 'node:assert/strict'
import { joinEdges } from '../src/lib/graph/joinEdges.js'
import { orbitCost, orbitOrder } from '../src/lib/graph/orbitOrder.js'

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
  const edges = joinEdges([{ from: 'SalesLine', to: 'SalesTable', fields: ['SalesId'] }, ...mirrored('SalesTable', 'SalesId', 'SalesLine', 'SalesId')], none)
  assert.equal(edges.length, 1, 'a documented relation replaces the schema edges of the same pair')
  assert.deepEqual([edges[0].from, edges[0].directed], ['SalesLine', true])
}
{
  const names = ['A', 'B', 'C', 'D', 'E', 'F']
  const pairs = [['A', 'D'], ['B', 'E'], ['C', 'F']]
  const order = orbitOrder(names, pairs)
  assert.deepEqual([...order].sort(), names, 'ordering must keep every table')
  assert.equal(orbitCost(order, pairs), 0, 'three separate pairs can always be drawn without crossings')
}
console.log('OK relation graph — joins drawn once, direction only with proof, order without crossings')
