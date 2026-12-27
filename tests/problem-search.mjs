// Real questions, each with the stage whose pitfall answers it.
import { flows } from '../src/lib/data/flows.ts'
import { problemSearch } from '../src/lib/problemSearch.js'

const find = problemSearch(flows.flatMap((flow) => flow.stages.flatMap((stage) =>
  stage.pitfalls.map((text) => ({ text, title: stage.title, item: `${flow.id}/${stage.id}` })))))

const FIRST = {
  'no picking work': 'ptp/release',
  'released order has no picking work': 'ptp/release',
  'negative stock': 'inv/onhand',
  'negative inventory': 'inv/onhand',
  'cannot close inventory open orders': 'inv/close',
  'cannot post before closing date': 'inv/close',
  'invoice still open after payment': 'otc/payment',
  'missing customer posting profile': 'otc/invoice',
  'supplier invoice does not match': 'p2p/vendor-invoice',
  'vendor invoice posting fails due to matching': 'p2p/vendor-invoice',
  'wrong price on quote': 'otc/quote',
  'collection letter creates nothing': 'otc/collections',
  'hours missing on project': 'proj/proj-exec',
  'timesheet not posted': 'proj/proj-exec',
  'journal not balanced': 'rtr/journals',
  "can't receive PO not confirmed": 'p2p/confirm',
  'bank reconciliation blocked': 'rtr/bank-reconciliation',
  'no leave balance': 'hr/leave',
  'vacation balance missing': 'hr/leave',
  'employee leave balance zero': 'hr/leave',
  'visit missing on dispatch board': 'service/dispatch',
  'components missing from picking list': 'ptp/execute',
  'report as finished fails': 'ptp/execute',
  'BOM not approved': 'ptp/bom',
  'fixed price project no revenue': 'proj/proj-contract',
  'transit warehouse': 'inv/movement',
  'exchange rate wrong': 'rtr/fx-revaluation',
  'consolidation creates no entries': 'rtr/consol',
  'month end close stuck': 'rtr/close',
  'why is my invoice posted to another customer': 'otc/so',
  'serial number not reserved': 'otc/pickpack',
  'no benefits menu': 'hr/benefits',
  'payment leaves an open balance': 'otc/payment',
  'invoice remains open after payment': 'otc/payment',
  'please help payment not posted': 'otc/payment',
  'how do I fix negative stock': 'inv/onhand',
  'we need to know why purchase order cannot be confirmed': 'p2p/confirm',
  'can you tell me why vendor invoice posting fails': 'p2p/vendor-invoice',
  'project timesheet hours not showing': 'proj/proj-exec',
  'packing slip not updating inventory': 'otc/pickpack',
  'service order invoice fails sign off': 'service/service-bill',
}
const IN_TOP_THREE = {
  'batch number not reserved on sales order': 'otc/pickpack',
  'no service orders created': 'service/agreement',
  'period not open': 'rtr/journals',
  'wrong tax on invoice': 'otc/invoice',
  'credit limit blocked': 'otc/quote',
  'duplicate order confirmation': 'otc/confirm',
  'cannot post invoice because period is closed': 'rtr/journals',
  'workflow approval stuck': 'p2p/req',
  'counting journal cannot be posted': 'inv/count',
  'vendor payment proposal not posted': 'p2p/vendor-payment',
}
const NOT_COVERED = ['', 'the', 'not', 'error', 'xyzzy', 'depreciation run creates no journal', 'depreciation proposal creates nothing', 'customer refund',
  'customer master missing', 'vendor master missing', 'budget reservation missing', 'vendor balance wrong', 'number sequence missing']

const failures = []
const expect = (questions, places) => {
  for (const [question, stage] of Object.entries(questions)) {
    const top = find(question).slice(0, places).map((hit) => hit.item)
    if (!top.includes(stage)) failures.push(`"${question}" should find ${stage} in the first ${places}, found: ${find(question).slice(0, 4).map((hit) => hit.item).join(', ') || 'nothing'}`)
  }
}
expect(FIRST, 1)
expect(IN_TOP_THREE, 3)
for (const query of NOT_COVERED) {
  if (find(query).length) failures.push(`"${query}" is not covered by any pitfall but finds: ${find(query).slice(0, 3).map((hit) => hit.item).join(', ')}`)
}
if (find('invoice invoice invoice').length !== find('invoice').length) failures.push('repeating a word must not change the result')

if (failures.length) {
  console.error(`FAIL problem search — add a synonym or a clearer pitfall (${failures.length}):\n  - ${failures.join('\n  - ')}`)
  process.exit(1)
}
console.log(`OK problem search — ${Object.keys(FIRST).length + Object.keys(IN_TOP_THREE).length} questions find their stage, ${NOT_COVERED.length} find nothing`)
