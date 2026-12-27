// A table link must go through tableHref(), which knows the tables that have a page.
import { readdirSync, readFileSync } from 'node:fs'
import { flows, allTableNames } from '../src/lib/data/flows.ts'
import { tableHref } from '../src/lib/tablePages.js'

const failures = []
const HAND_BUILT = /href=["'{`]+\/tables\/[{$]|goto\([`'"]\/tables\/|['"]\/tables\/['"]\s*\+/
for (const file of readdirSync('src', { recursive: true })) {
  if (!/\.(svelte|js)$/.test(file) || file.endsWith('tablePages.js')) continue
  readFileSync(`src/${file}`, 'utf8').split('\n').forEach((line, i) => {
    if (HAND_BUILT.test(line)) failures.push(`src/${file}:${i + 1} builds a table address by hand; use tableHref() from $lib/tablePages`)
  })
}

for (const name of allTableNames) if (tableHref(name) !== `/tables/${name}`) failures.push(`${name} has a page but no address`)
if (tableHref('SalesLine.SalesId') !== '/tables/SalesLine') failures.push('a Table.Field name must open the table')
const related = new Set(flows.flatMap((f) => f.stages.flatMap((s) => (s.relations ?? []).flatMap((r) => [r.from, r.to]))))
const withoutPage = [...related].filter((name) => !allTableNames.includes(name))
for (const name of [...withoutPage, 'NoSuchTable']) if (tableHref(name) !== null) failures.push(`${name} has no page but gets an address`)

if (failures.length) {
  console.error(`FAIL table links (${failures.length}):\n  - ${failures.join('\n  - ')}`)
  process.exit(1)
}
console.log(`OK table links — ${allTableNames.length} tables open, ${withoutPage.length} related tables without a page are plain text`)
