/**
 * Finds stage pitfalls from a problem typed in plain words. Words match in any
 * order, as another form of the word or as a synonym. A rare word counts for
 * more than a common one, and most of what was typed has to match.
 */

/** Share of the typed words, by weight, that has to match. A word no pitfall uses is probably the real topic. */
const SHARE_ALL_KNOWN = 0.4
const SHARE_WITH_UNKNOWN = 0.62
const TITLE_WEIGHT = 0.8

const FILLER = new Set(
  ('a an the my our your i we you it its is are was were be been am do does did has have had will would should could can may ' +
   'to of on in at for from with by and or but if then than this that these those there here as into out up when after before ' +
   'why how what where which who get gets got getting still yet just even no not never none without cannot cant dont doesnt ' +
   'didnt isnt wont arent because due since again any all some every only also too very via done t s ' +
   'me us he she they them about please fix solve need needs want see seeing show shows showing shown tell know one remain remains keep keeps says said').split(' ')
)

/** Says that something is wrong, not what: ranks a hit, never excludes one. */
const COMPLAINT = 'error fail failure problem issue help wrong incorrect stuck happen nothing missing lost disappeared gone empty zero'

const SYNONYMS = [
  'stock inventory onhand on-hand',
  'vendor supplier',
  'customer client',
  'employee worker staff',
  'leave vacation absence holiday pto',
  'block stop hold refuse prevent',
  'invoice bill',
  'payment pay paid',
  'receipt receive grn',
  'tax vat gst',
  'cancel reverse reversal undo',
  'approve approval',
  'rate currency',
  'duplicate double twice two again several',
  'entry row record',
  'terminate fire resign offboard',
  'timesheet hours',
  'overdue late delinquent dunning',
  'component material',
  'create generate calculate',
  'ledger gl',
  'reserve reservation',
  'visit appointment',
  'quote quotation',
  'balance accrual',
  'balanced unbalanced',
  'price pricing',
  'another other different',
  'ship deliver delivery',
]

const PHRASES = [
  [/\bmonth[ -]end\b/g, 'period'],
  [/\bpo\b/g, 'purchase order'],
  [/\bso\b/g, 'sales order'],
  [/\bpr\b/g, 'requisition'],
  [/\bar\b/g, 'customer'],
  [/\bap\b/g, 'vendor'],
  [/\bfx\b/g, 'currency'],
]

/** "Leaves the journal open" is not about leave. */
const VERB_LEAVE = /\bleav(?:es|ing)\b/g

const words = (text) => text.toLowerCase().replace(/['’]/g, '').replace(VERB_LEAVE, ' ').match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []

function stem(word) {
  if (word === 'balanced' || word === 'unbalanced') return word
  const cut = (pattern, keep) => (word.replace(pattern, '').length >= keep ? word.replace(pattern, '') : word)
  let root = cut(/(ch|sh|ss|x)es$/, 3) !== word ? word.slice(0, -2) : word.endsWith('ss') ? word : cut(/s$/, 3)
  for (const suffix of [/ation$/, /ment$/, /ing$/, /led$/, /ed$/]) {
    const shorter = root.replace(suffix, suffix.source === 'led$' ? 'l' : '')
    if (shorter !== root && shorter.length >= 4) {
      root = shorter
      break
    }
  }
  return root.length > 3 ? root.replace(/e$/, '') : root
}

const stems = (text) => words(text).flatMap((word) => (word.includes('-') ? [word, ...word.split('-')] : [word])).map(stem)

const groupOf = new Map()
for (const line of SYNONYMS) {
  const group = line.split(' ').map(stem)
  for (const root of group) groupOf.set(root, group)
}
const complaints = new Set(COMPLAINT.split(' ').map(stem))

function matcher(root) {
  const group = groupOf.get(root) ?? [root]
  return (tokens) => tokens.some((token) => group.some((form) => token === form || (form.length > 4 && token.startsWith(form))))
}

/**
 * @template S
 * @param {{ text: string; title: string; item: S }[]} pitfalls
 * @returns {(query: string) => { text: string; item: S }[]}
 */
export function problemSearch(pitfalls) {
  const entries = pitfalls.map((pitfall) => ({ ...pitfall, own: stems(pitfall.text), around: stems(pitfall.title) }))

  function weigh(root) {
    const matches = matcher(root)
    const found = entries.filter((entry) => matches(entry.own) || matches(entry.around)).length
    return { matches, known: found > 0, weight: Math.log((entries.length + 1) / (found + 0.5)) }
  }

  return function find(query) {
    const expanded = PHRASES.reduce((text, [pattern, full]) => text.replace(pattern, full), query.toLowerCase())
    const typed = [...new Set(words(expanded).filter((word) => !FILLER.has(word)).map(stem))]
    const subjects = new Map(typed.filter((root) => !complaints.has(root)).map((root) => [(groupOf.get(root) ?? [root])[0], root]))
    if (![...subjects.values()].some((root) => root.length > 2)) return []

    const terms = [...subjects.values()].map(weigh)
    const extras = typed.filter((root) => complaints.has(root)).map(matcher)
    const total = terms.reduce((sum, term) => sum + term.weight, 0)

    const share = terms.every((term) => term.known) ? SHARE_ALL_KNOWN : SHARE_WITH_UNKNOWN

    const hits = []
    for (const entry of entries) {
      let matched = 0
      let score = 0
      let inText = false
      let count = 0
      for (const { matches, weight } of terms) {
        const own = matches(entry.own)
        const around = matches(entry.around)
        if (own || around) {
          matched += weight
          count++
        }
        if (own) inText = true
        score += weight * (own ? 1 : 0) + weight * (around ? (own ? 0.3 : TITLE_WEIGHT) : 0)
      }
      if (!inText || count < Math.min(terms.length, 2) || matched < total * share) continue
      hits.push({ entry, score: score + extras.filter((matches) => matches(entry.own)).length })
    }
    return hits.sort((a, b) => b.score - a.score).map(({ entry }) => ({ text: entry.text, item: entry.item }))
  }
}
