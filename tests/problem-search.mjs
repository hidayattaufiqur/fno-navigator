// Real questions, each with the stage whose pitfall answers it. It must be in the
// first five results, which is what the sidebar shows.
import { flows } from '../src/lib/data/flows.ts'
import { problemSearch } from '../src/lib/problemSearch.js'

const find = problemSearch(flows.flatMap((flow) => flow.stages.flatMap((stage) =>
  stage.pitfalls.map((text) => ({ text, context: `${stage.title} ${flow.title}`, item: `${flow.id}/${stage.id}` })))))

const QUESTIONS = {
  'no picking work': 'ptp/release',
  'released order has no picking work': 'ptp/release',
  'negative stock': 'inv/onhand',
  'negative inventory': 'inv/onhand',
  'cannot close inventory open orders': 'inv/close',
  'cannot post before closing date': 'inv/close',
  'invoice still open after payment': 'otc/payment',
  'wrong tax on invoice': 'otc/invoice',
  'missing posting profile': 'otc/invoice',
  'supplier invoice does not match': 'p2p/vendor-invoice',
  'wrong price on quote': 'otc/quote',
  'collection letter creates nothing': 'otc/collections',
  'hours missing on project': 'proj/proj-exec',
  'timesheet not posted': 'proj/proj-exec',
  'period not open': 'rtr/journals',
  'journal not balanced': 'rtr/journals',
  "can't receive PO not confirmed": 'p2p/confirm',
  'bank reconciliation blocked': 'rtr/bank-reconciliation',
  'no leave balance': 'hr/leave',
  'vacation balance missing': 'hr/leave',
  'visit missing on dispatch board': 'service/dispatch',
  'no service orders created': 'service/agreement',
  'components missing from picking list': 'ptp/execute',
  'report as finished fails': 'ptp/execute',
  'BOM not approved': 'ptp/bom',
  'fixed price project no revenue': 'proj/proj-contract',
  'transit warehouse': 'inv/movement',
  'exchange rate wrong': 'rtr/fx-revaluation',
  'credit limit blocked': 'otc/quote',
  'duplicate order confirmation': 'otc/confirm',
  'why is my invoice posted to another customer': 'otc/so',
  'serial number not reserved': 'otc/pickpack',
  'no benefits menu': 'hr/benefits',
}

const failures = []
for (const [question, stage] of Object.entries(QUESTIONS)) {
  const top = find(question).slice(0, 5)
  if (!top.some((hit) => hit.item === stage)) {
    failures.push(`"${question}" should find ${stage}, found: ${top.map((hit) => hit.item).join(', ') || 'nothing'}`)
  }
}
for (const query of ['', 'po', 'the', 'not', 'error', 'xyzzy']) {
  if (query !== 'po' && find(query).length) failures.push(`"${query}" says nothing about a problem but finds ${find(query).length}`)
}

if (failures.length) {
  console.error(`FAIL problem search — add a synonym or a clearer pitfall (${failures.length}):\n  - ${failures.join('\n  - ')}`)
  process.exit(1)
}
console.log(`OK problem search — ${Object.keys(QUESTIONS).length} questions find their stage`)
