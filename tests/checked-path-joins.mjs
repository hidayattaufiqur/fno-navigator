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

const named = pins.filter((p) => p.joins)
const sides = (text) => text.split(' → ').map((side) => side.split('.'))

const joinsInDataset = new Set(
  Object.entries(read('static/data/fk-map.json')).flatMap(([parent, rows]) =>
    rows.map(([child, parentField, childField]) => `${child}.${childField} → ${parent}.${parentField}`),
  ),
)

for (const pin of named) {
  assert.equal(pin.joins.length, pin.canonical.length - 1, `${pin.id}: one join for each hop`)
  pin.joins.forEach((text, i) => {
    assert.deepEqual(sides(text).map(([name]) => name).sort(), pin.canonical.slice(i, i + 2).sort(), `${pin.id}: "${text}" joins two other tables`)
    assert.ok(joinsInDataset.has(text), `${pin.id}: "${text}" is not in the dataset`)
  })
}

// Every named join, each behind a wrong one in both directions that the search would rather keep.
const smallGraph = {
  nodeSchema: ['name', 'kind', 'group', 'type', 'obsolete', 'custom', 'degree', 'formUse'],
  edgeSchema: ['child', 'childField', 'parent', 'parentField', 'tier', 'flags'],
  nodes: [...new Set(named.flatMap((p) => p.canonical))].map((name) => [name, 0, 'Transaction', 'Regular', 0, 0, 50, 5]),
  edges: [...new Set(named.flatMap((p) => p.joins))].map(sides).flatMap(([[child, field], [parent, parentField]]) => [
    [parent, 'WrongField', child, 'RecId', 'A', 0],
    [child, 'WrongField', parent, 'RecId', 'A', 0],
    [child, field, parent, parentField, 'A', 0],
  ]),
}

globalThis.fetch = async () => ({ ok: true, json: async () => (hasRealGraph ? read(realGraph) : smallGraph) })
await loadGraph()

const search = (pin) =>
  findPaths(pin.source, pin.target, { maxHops: pin.maxHops, canonicalChains: [pin.canonical], canonicalJoins: pin.joins })
const known = hasRealGraph ? pins : named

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
    const compared = [...first.xpp.matchAll(/where (\S+) == ([^\s;]+)/g)].map((m) => m.slice(1).sort())
    assert.deepEqual(compared, first.steps.slice(1).map((s) => s.via.split(' → ').sort()), `${pin.id}: the X++ must compare the fields shown`)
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

const [pin] = named
const unknownJoin = search({ ...pin, joins: pin.joins.map(() => 'Nothing.Here → No.Where') }).results
assert.ok(unknownJoin.every((r) => !r.canonical), 'a named join that does not exist must not become another join')

console.log(`checked path joins: ${known.length} of ${pins.length} paths tested on the ${hasRealGraph ? 'real' : 'small'} graph`)
