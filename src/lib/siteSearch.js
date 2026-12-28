import { flows, allTableNames, tableDefs } from './data/flows.ts'
import { problemSearch } from './problemSearch.js'
import { tableHref } from './tablePages.js'

const LIMITS = { stage: 6, table: 8, problem: 5 }

const allStages = flows.flatMap((flow) => flow.stages.map((stage) => ({ flow, stage })))
const stageHref = ({ flow, stage }) => `/flow/${flow.id}/${stage.id}`

const findProblems = problemSearch(
  allStages.flatMap(({ flow, stage }) =>
    stage.pitfalls.map((text, i) => ({ text, title: stage.title, item: { flow, stage, i } }))
  )
)

function findStages(q) {
  const byTitle = allStages.filter(({ stage }) => stage.title.toLowerCase().includes(q))
  const byMenu = allStages.flatMap(({ flow, stage }) => {
    if (stage.title.toLowerCase().includes(q)) return []
    const menuPath = stage.menuPaths.find((path) => path.toLowerCase().includes(q))
    return menuPath ? [{ flow, stage, menuPath }] : []
  })
  return [...byTitle, ...byMenu]
}

function findTables(q) {
  const hits = allTableNames.filter((name) => name.toLowerCase().includes(q))
  const rank = (name) => (name.toLowerCase().startsWith(q) ? 0 : 1)
  return hits.sort((a, b) => rank(a) - rank(b) || a.length - b.length)
}

/**
 * Results in the order they are shown; Enter opens the first one.
 * @param {string} text
 * @returns {{ label: string; more: number; hits: { href: string; title: string; detail: string; module?: string; mono?: boolean }[] }[]}
 */
export function siteSearch(text) {
  const q = text.trim().toLowerCase()
  if (!q) return []

  const processes = flows.filter((flow) => `${flow.title}\n${flow.module}`.toLowerCase().includes(q))
  const stages = findStages(q)
  const tables = findTables(q)
  const problems = findProblems(q)

  return [
    {
      label: 'Processes',
      more: 0,
      hits: processes.map((flow) => ({
        href: `/flow/${flow.id}/${flow.stages[0].id}`,
        title: flow.title,
        detail: flow.module,
        module: flow.module,
      })),
    },
    {
      label: 'Stages',
      more: stages.length - LIMITS.stage,
      hits: stages.slice(0, LIMITS.stage).map((hit) => ({
        href: stageHref(hit),
        title: hit.stage.title,
        detail: hit.menuPath ?? hit.flow.title,
        module: hit.flow.module,
      })),
    },
    {
      label: 'Tables',
      more: tables.length - LIMITS.table,
      hits: tables.slice(0, LIMITS.table).map((name) => ({
        href: tableHref(name),
        title: name,
        detail: tableDefs[name]?.description ?? '',
        mono: true,
      })),
    },
    {
      label: 'Problems',
      more: problems.length - LIMITS.problem,
      hits: problems.slice(0, LIMITS.problem).map(({ text: pitfall, item }) => ({
        href: `${stageHref(item)}#pitfall-${item.i + 1}`,
        title: pitfall,
        detail: `${item.stage.title} · ${item.flow.title}`,
        module: item.flow.module,
      })),
    },
  ].filter((group) => group.hits.length)
}
