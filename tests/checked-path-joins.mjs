#!/usr/bin/env node
// A checked path must show the join its explanation is about, and the copied X++ must join the right tables.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { findPaths, loadGraph } from '../src/lib/pathEngine.js'

const root = join(import.meta.dirname, '..')
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const pins = read('static/data/pinned-canonical-paths.json').pairs
const realGraph = 'static/data/graph-compact.json'
const hasRealGraph = existsSync(join(root, realGraph))

const table = (name, degree) => [name, 0, 'Main', 'Regular', 0, 0, degree, 5]
const smallGraph = {
  nodeSchema: ['name', 'kind', 'group', 'type', 'obsolete', 'custom', 'degree', 'formUse'],
  edgeSchema: ['child', 'childField', 'parent', 'parentField', 'tier', 'flags'],
  nodes: [table('MainAccount', 50), table('DimensionAttributeValueCombination', 576), table('LedgerJournalTrans', 90)],
  edges: [
    ['LedgerJournalTrans', 'OffsetLedgerDimension', 'DimensionAttributeValueCombination', 'RecId', 'A', 0],
    ['LedgerJournalTrans', 'LedgerDimension', 'DimensionAttributeValueCombination', 'RecId', 'A', 0],
    ['MainAccount', 'OffsetLedgerDimension', 'DimensionAttributeValueCombination', 'RecId', 'A', 0],
    ['DimensionAttributeValueCombination', 'MainAccount', 'MainAccount', 'RecId', 'A', 0],
  ],
}

for (const pin of pins.filter((p) => p.joins)) {
  assert.equal(pin.joins.length, pin.canonical.length - 1, `${pin.id}: one join for each hop`)
  pin.joins.forEach((text, i) => {
    const tables = text.split(' → ').map((side) => side.split('.')[0]).sort()
    assert.deepEqual(tables, pin.canonical.slice(i, i + 2).sort(), `${pin.id}: "${text}" joins two other tables`)
  })
}

globalThis.fetch = async () => ({ ok: true, json: async () => (hasRealGraph ? read(realGraph) : smallGraph) })
await loadGraph()

const search = (pin) =>
  findPaths(pin.source, pin.target, { maxHops: pin.maxHops, canonicalChains: [pin.canonical], canonicalJoins: pin.joins })
const known = hasRealGraph ? pins : pins.filter((p) => p.canonical.every((t) => smallGraph.nodes.some(([name]) => name === t)))
assert.ok(known.length >= 2)

for (const pin of known) {
  const { results } = search(pin)
  const [first] = results
  const key = pin.canonical.join('>')
  assert.equal(first.key, key, `${pin.id}: the checked path comes first`)
  assert.equal(results.filter((r) => r.key === key).length, 1, `${pin.id}: the checked path is listed once`)
  if (pin.joins) assert.deepEqual(first.steps.slice(1).map((s) => s.via), pin.joins, `${pin.id}: wrong join shown`)
  if (first.xpp) {
    const joined = [...first.xpp.matchAll(/^(?:select| {4}join) (\w+)$/gm)].map((m) => m[1])
    assert.deepEqual(joined, pin.canonical, `${pin.id}: the X++ must name every table once, in order`)
  }
}

const account = search(pins.find((p) => p.source === 'MainAccount' && p.target === 'LedgerJournalTrans')).results[0]
assert.equal(
  account.xpp,
  `select MainAccount
    join DimensionAttributeValueCombination
        where DimensionAttributeValueCombination.MainAccount == MainAccount.RecId
    join LedgerJournalTrans
        where LedgerJournalTrans.LedgerDimension == DimensionAttributeValueCombination.RecId;`,
)
assert.deepEqual(account.bridges, [])

console.log(`checked path joins: ${known.length} of ${pins.length} paths tested on the ${hasRealGraph ? 'real' : 'small'} graph`)
