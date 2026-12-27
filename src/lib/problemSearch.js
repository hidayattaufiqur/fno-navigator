/**
 * Finds stage pitfalls from a problem typed in plain words.
 * Words match the pitfall or its stage in any order, as themselves, as another
 * form of the word, or as a synonym. With three or more words, one may miss.
 */

const FILLER = new Set(
  ('a an the my our your i we you it its is are was were be been am do does did has have had will would should could can ' +
   'to of on in at for from with by and or but if then this that these those there here as into out up when after before ' +
   'why how what where which who get gets got getting still yet just even no not never none without cannot number numbers cant dont doesnt ' +
   'didnt isnt wont arent t s').split(' ')
)

/** Says that something is wrong, not what: ranks a hit, never excludes one. */
const COMPLAINT = new Set('error errors fail fails failed failing failure problem problems issue issues help wrong incorrect stuck happen happens happening nothing missing lost disappeared gone empty'.split(' '))

const SYNONYMS = [
  'stock inventory onhand on-hand',
  'vendor supplier',
  'customer client',
  'employee worker staff',
  'leave vacation absence holiday pto',
  'pick picking picked',
  'block blocked blocks stop stops stopped hold refused prevent',
  'invoice invoices bill bills billing',
  'payment payments pay paid',
  'settle settled settlement settling',
  'receipt receive received receiving grn',
  'tax vat gst',
  'cancel canceled cancelled cancellation reverse reversed reversal undo',
  'approve approved approval workflow',
  'rate rates exchange-rate currency',
  'duplicate double twice',
  'terminate termination terminated fire resign offboarding',
  'timesheet timesheets hours',
  'overdue late dunning delinquent',
  'bom components component materials',
  'create creates created creating generate generated',
  'close closing closed',
  'post posting posted posts',
  'ledger gl',
  'reserve reserved reservation reservations reserving',
  'visit visits appointment',
  'quote quotes quotation quotations',
  'balance balances accrual accruals',
  'balanced unbalanced',
  'price prices pricing',
  'another other different',
].map((line) => line.split(' '))

const SHORTHAND = {
  po: ['purchase', 'order'],
  so: ['sales', 'order'],
  pr: ['requisition'],
  ar: ['customer'],
  ap: ['vendor'],
  fx: ['currency'],
}

const words = (text) => text.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []
const wordsAndParts = (text) => words(text).flatMap((word) => (word.includes('-') ? [word, ...word.split('-')] : [word]))

function stem(word) {
  if (word.length < 5) return word
  return word.replace(/(ations?|ments?|ings?|ed|es|s|e)$/, '')
}

const formsOf = new Map()
for (const group of SYNONYMS) for (const word of group) formsOf.set(word, group)

function matcher(word) {
  const forms = new Set([word, ...(formsOf.get(word) ?? [])])
  const stems = [...forms].map(stem)
  return (tokens) => tokens.some((token) => stems.some((s) => (s.length < 3 ? token === s : token.startsWith(s))))
}

/**
 * @template S
 * @param {{ text: string; context: string; item: S }[]} pitfalls
 * @returns {(query: string) => { text: string; item: S }[]}
 */
export function problemSearch(pitfalls) {
  const entries = pitfalls.map((p) => ({ ...p, own: wordsAndParts(p.text), around: wordsAndParts(p.context) }))

  return function find(query) {
    const typed = words(query).flatMap((word) => SHORTHAND[word] ?? [word]).filter((word) => !FILLER.has(word))
    const subject = typed.filter((word) => !COMPLAINT.has(word))
    if (!subject.some((word) => word.length > 2)) return []
    const needed = subject.map(matcher)
    const extra = typed.filter((word) => COMPLAINT.has(word)).map(matcher)

    const mayMiss = needed.length > 2 ? 1 : 0

    const hits = []
    for (const entry of entries) {
      const inText = needed.filter((matches) => matches(entry.own)).length
      const onlyAround = needed.filter((matches) => !matches(entry.own) && matches(entry.around)).length
      if (!inText || inText + onlyAround < needed.length - mayMiss) continue
      const complaint = extra.filter((matches) => matches(entry.own)).length
      hits.push({ entry, score: inText + onlyAround * 0.6 + complaint * 0.1 })
    }
    return hits.sort((a, b) => b.score - a.score).map(({ entry }) => ({ text: entry.text, item: entry.item }))
  }
}
