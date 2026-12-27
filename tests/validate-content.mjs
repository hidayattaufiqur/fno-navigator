// Content integrity: mistakes that render as wrong or empty content without failing the build.
//
//   node tests/validate-content.mjs
//
// It proves internal consistency only. Whether a table or field exists in the product is
// checked against the standard model, which cannot live in this public repo.
import { readFileSync } from 'node:fs'
import { flows, tableDefs } from '../src/lib/data/flows.ts'

const failures = []
const fail = (msg) => failures.push(msg)

const stages = flows.flatMap((flow) => flow.stages.map((stage) => ({ flow, stage })))
const defs = Object.values(tableDefs)

for (const { flow, stage } of stages) {
  for (const [key, value] of Object.entries(stage)) {
    if (!Array.isArray(value)) continue
    for (let i = 0; i < value.length; i++) {
      if (value[i] === undefined || value[i] === '') {
        fail(`${flow.id}/${stage.id}: ${key}[${i}] is empty — a stray comma renders as a blank bullet`)
      }
    }
  }
}

for (const { flow, stage } of stages) {
  for (const path of stage.menuPaths) {
    const parts = path.split(' > ')
    const isObjectName = /^[A-Za-z]+[a-z][A-Z]\w*$|_/.test(parts.at(-1))
    if (parts.length < 3 && parts[0] !== 'Consolidations') {
      fail(`${flow.id}/${stage.id}: menu path '${path}' stops at a folder — end it at the page a user opens`)
    }
    if (isObjectName || /[;()]/.test(path)) {
      fail(`${flow.id}/${stage.id}: menu path '${path}' is not what the menu shows — one path per entry, screen labels only`)
    }
  }
}

for (const { flow, stage } of stages) {
  if (stage.optional && !flow.edges.some((e) => e.to === stage.id && flow.stages.some((s) => s.id === e.from))) {
    fail(`${flow.id}/${stage.id}: optional, but no edge leads to it — add one to edges, the page names the stage it follows`)
  }
}

for (const { flow, stage } of stages) {
  for (const table of stage.tables) {
    if (!tableDefs[table]) fail(`${flow.id}/${stage.id}: ${table} has no page — add it to tableDefs`)
  }
}

const fieldTypes = new Set(['String', 'Int', 'Int64', 'Real', 'Enum', 'Date', 'Time', 'UtcDateTime', 'Guid', 'Container'])
for (const def of defs) {
  const seen = new Set()
  for (const field of def.fields) {
    if (seen.has(field.name)) {
      fail(`${def.name}.${field.name}: listed twice — keep one row per field`)
    }
    seen.add(field.name)
    if (!fieldTypes.has(field.type)) {
      fail(`${def.name}.${field.name}: type '${field.type}' is not an X++ base type — use the FieldType list in flows.ts`)
    }
  }
}

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
const fmt = (n) => n.toLocaleString('en-US')
const fields = defs.flatMap((def) => def.fields)
const count = (list, test) => list.filter(test).length

const claims = [
  `${stages.length} documented stages.`,
  `${count(stages, ({ stage }) => stage.relations?.length)} of ${stages.length} also carry table-to-table relations`,
  `${count(stages, ({ stage }) => stage.approvals?.length)} carry approval steps`,
  `${count(stages, ({ stage }) => stage.impact)} carry a posting impact`,
  `${defs.length} documented tables (\`tableDefs\`)`,
  `${fmt(fields.length)} field entries`,
  `${count(fields, (field) => field.fkTarget)} explicit foreign-key references`,
  `${count(defs, (def) => def.docsUrl)} Microsoft Learn doc links`,
  `${defs.length} tables are documented against`,
]
for (const claim of claims) {
  if (!readme.includes(claim)) fail(`README.md is out of date — it should say: "${claim}"`)
}

if (failures.length) {
  console.error(`FAIL content validation (${failures.length} problem(s)):`)
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}

console.log(`OK content valid — ${stages.length} stages, ${defs.length} tables, ${fields.length} fields`)
