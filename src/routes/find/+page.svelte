<script>
  import { onMount, tick } from 'svelte'
  import { page } from '$app/stores'
  import { tableDefs, flows } from '$lib/data/flows'
  import { canonicalModule, missingTableIssueUrl } from '$lib/utils'
  import { tableHref } from '$lib/tablePages'
  import { findState } from '$lib/stores/findState'
  import { fkLoadState, fkLoadError, loadFkMap, getAllFkTableNames } from '$lib/stores/fkMap'
  import { specificityLoadState, specificityLoadError, loadSpecificity } from '$lib/stores/specificity'
  import { findPaths as findPathsLegacy } from '$lib/pathfinder'
  import { loadGraph, findPaths as findPathsTiered, setFlowCohorts, setFlowStages, graphLoadState } from '$lib/pathEngine'
  import { TOOLTIP_COPY, LEGEND_GROUPS } from '$lib/findLegendCopy'
  import { afterNavigate, goto } from '$app/navigation'
  // ── M2 graph pane (TDD §4.1) ─────────────────────────────────────────────
  import ForceGraph3D from '$lib/components/ForceGraph3D.svelte'
  import CodeName from '$lib/components/CodeName.svelte'
  import ScrollTop from '$lib/components/ScrollTop.svelte'
  import { selectSlice, mergeStructuredEdges } from '$lib/graph/selectSlice'
  import { getForwardMap, getReverseMap } from '$lib/stores/fkMap'
  import { getSpecificityMap } from '$lib/stores/specificity'
  import {
    graphState,
    CANONICAL_MODULES,
    requestExpand,
    NODE_CAP,
    resetGraph,
    setShowPlumbing,
    toggleModule,
    setAllModules,
    hydrateFromParams,
    toGraphParams,
  } from '$lib/stores/graphState'

  // ── Bind store fields to local vars for template convenience ───────────────

  const DEFAULT_HOPS = 3
  let sourceInput = $findState.sourceInput
  let targetInput = $findState.targetInput
  let sourceTable = $findState.sourceTable
  let targetTable = $findState.targetTable
  let maxHops = $findState.maxHops
  let sortMode = $findState.sortMode

  // Tiered engine state. graphStatus decides which engine answers: 'ready' means
  // the generated verification graph is present; anything else means this build
  // has only the public seed map and must use the legacy scorer.
  let graphStatus = 'idle'
  // A search started earlier would be answered by the legacy scorer.
  let engineReady = Promise.resolve()
  // Default minimum join is B, not A. A-only hid too many real relations: 54% of
  // the 719 header→line hops are tier C or D, so a strict A default deleted
  // genuine answers and left detours. D brought back the cartesian bait
  // (Currency, CashDisc). B keeps declared FKs and drops convention-only hops.
  //
  // The tier CONTROL is gone from the toolbar (2026-11-19): with a derived
  // header→line class and 74 canonical pins, a four-button tier filter was
  // crowding the UI without changing the answer. The tier still gates the search
  // and still decides whether Copy X++ is offered; it is now communicated as a
  // single tag on the rows that need it instead of four chips per row.
  let tierFilter = 'B'
  let rankBy = 'canonical'
  let copiedKey = ''
  $: graphAvailable = graphStatus === 'ready'

  // Flagship scope: the six flows an analyst actually traces. Paths outside it
  // still resolve (endpoints are always allowed) but are labelled best-effort,
  // because only in-scope ranking has been verified.
  let engineScope = null
  // source|target -> arbitrated canonical chain. Loaded from the fixture file so
  // the pins are data, not code.
  let canonicalMap = new Map()
  let canonicalJoins = new Map()
  let canonicalWhy = new Map()
  let canonicalReady = false

  /**
   * Tooltips for the RETIRED seed-engine branch only.
   *
   * The copy deck is about the AOT page, so the gate compares TOOLTIP_COPY
   * against that table and these keys cannot live there. They were deleted in
   * the 2026-11-19 rewrite, which left four lookups resolving to undefined and
   * rendering empty `title` attributes on a public clone (no AOT artifact, so the
   * seed branch is the one that renders). Kept local and small.
   */
  const SEED_TOOLTIP_COPY = {
    'cleanest-path': 'The #1 row under class, score, and hop ranking.',
    'business-flow': 'Follows a document flow with continuous document IDs.',
    curated: 'Verified by the app team, pinned from the dataset, not algorithm-ranked.',
    'reason-chips': "Each chip names evidence behind this path's rank.",
  }

  const TIER_MEANING = {
    A: 'A — foreign key with an index: enforced by the database, safe to paste into X++',
    B: 'B — foreign key declared, no index: a real relation, a query may need to scan',
    C: 'C — conditional relation: the join also constrains a discriminator field',
    D: 'D — convention only: no foreign key declared for this relation',
  }

  /**
   * flows.ts encodes the documented business story: each stage lists its tables,
   * so two tables in one stage are a documented adjacency. That is the only
   * curated signal the tiered engine accepts, and it is safe there because the
   * search is exact — a bonus changes costs, it cannot evict an ungenerated path.
   * @returns {Map<string, number>}
   */
  function buildFlowScope() {
    const cohorts = new Map()
    const stages = new Map()
    const scope = new Set()
    let stage = 0
    for (const flow of flows ?? []) {
      if (!FLAGSHIP_FLOWS.has(flow.id)) continue
      for (const st of flow.stages ?? []) {
        const id = stage++
        for (const t of st.tables ?? []) {
          scope.add(t)
          if (!cohorts.has(t)) cohorts.set(t, id)
          if (!stages.has(t)) stages.set(t, { flow: flow.id, stage: id })
        }
      }
    }
    return { cohorts, stages, scope }
  }

  // The six flows whose ranking has been measured. hr and service are excluded
  // deliberately: their defs are the least verified, and pretending otherwise
  // would be the same class of error as the fabricated tableDefs.
  const FLAGSHIP_FLOWS = new Set(['otc', 'p2p', 'ptp', 'inv', 'proj', 'rtr'])

  /** Arbitrated canonical chains: source|target -> chain. */
  async function loadCanonical() {
    if (canonicalReady) return
    try {
      const res = await fetch('/data/pinned-canonical-paths.json')
      if (!res.ok) return
      const data = await res.json()
      const m = new Map()
      const w = new Map()
      const j = new Map()
      for (const p of data.pairs ?? []) {
        m.set(p.source + '|' + p.target, p.canonical)
        w.set(p.source + '|' + p.target, p.why ?? '')
        if (p.joins) j.set(p.source + '|' + p.target, p.joins)
        // A canonical relation is the same fact in both directions. Developers
        // trace line→header as often as header→line, and a relation that only
        // pins top-down is invisible to half the queries that need it. Measured
        // 2026-11-19: all 37 fixtures were one-directional, so `SalesLine ->
        // SalesTable` returned no pin at all while `SalesTable -> SalesLine` did.
        const reversed = [...p.canonical].reverse()
        const revKey = p.target + '|' + p.source
        if (!m.has(revKey)) {
          m.set(revKey, reversed)
          w.set(revKey, p.why ?? '')
          if (p.joins) j.set(revKey, [...p.joins].reverse())
        }
      }
      canonicalMap = m
      canonicalWhy = w
      canonicalJoins = j
      canonicalReady = true
    } catch {
      // Absent fixture file is not an error: the site still works, just without
      // pinned canonical paths.
    }
  }

  /**
   * Copy a fully joinable chain as X++ and confirm in place. Clipboard API with a
   * textarea fallback so it still works outside a secure context.
   * @param {{ xpp: string, key: string }} result
   */
  async function copyXpp(result) {
    if (!result.xpp) return
    try {
      await navigator.clipboard.writeText(result.xpp)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = result.xpp
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      try {
        document.execCommand('copy')
      } finally {
        ta.remove()
      }
    }
    copiedKey = result.key
    setTimeout(() => {
      if (copiedKey === result.key) copiedKey = ''
    }, 2000)
  }
  let pathResults = []
  let searchState = 'idle'
  let searchError = ''
  let truncated = false
  let shortestHops = null
  let missing = []
  // The pair the shown results belong to; the inputs may already say something else
  let searched = { from: '', to: '' }
  const FIRST_PATHS = 10
  let showAll = false

  $: findState.set({ sourceInput, targetInput, sourceTable, targetTable, maxHops, sortMode })

  // ── Which search to show ───────────────────────────────────────────────────

  // Tables in the address come first (?from=X&to=Y). Without them, coming from
  // another page brings the last search back, and opening /find from /find clears it.
  afterNavigate(({ from: cameFrom }) => {
    const sp = new URLSearchParams(location.search)
    searchRun++
    clearTimeout(autoRerunTimer)
    pathResults = []
    searchState = 'idle'
    searchError = ''
    popTable = null
    showAll = false
    // ?graph=1 wins over the stored preference and becomes it; without it the preference counts
    if (sp.has('graph')) {
      try { localStorage.setItem('graphEnabled', sp.get('graph') === '1' ? '1' : '0') } catch {}
    }
    graphOn = resolveGraphFlag()
    replayQueue = hydrateFromParams(sp)
    const tablesGiven = sp.has('from') || sp.has('to')
    if (tablesGiven || cameFrom?.route.id === '/find') {
      selectSource(sp.get('from') ?? '')
      selectTarget(sp.get('to') ?? '')
      if (!tablesGiven) maxHops = DEFAULT_HOPS
    }
    if (sourceTable && targetTable) handleFind()
  })

  onMount(() => {
    // Cohorts first (so the story profile has its stage adjacency), then the
    // artifact. A 404 is a normal state for a public clone, not an error.
    const { cohorts, stages, scope } = buildFlowScope()
    setFlowCohorts(cohorts)
    setFlowStages(stages)
    engineScope = scope
    engineReady = Promise.all([loadCanonical(), loadGraph()]).then(() => {
      graphStatus = graphLoadState.status
    })
    return () => {
      left = true
      clearTimeout(autoRerunTimer)
    }
  })

  // ── Graph pane state (M2) ─────────────────────────────────────────────────

  let sigmaApi = null
  let graphOn = false
  let popTable = null
  let popPos = { x: 0, y: 0 }
  let liveNodes = new Set()
  let replayQueue = []
  let replaying = false

  function resolveGraphFlag() {
    const sp = new URLSearchParams(location.search)
    if (sp.has('graph')) return sp.get('graph') === '1'
    try { return localStorage.getItem('graphEnabled') === '1' } catch { return false }
  }

  // Initial slice + seed metadata for the trace view (rarest-first, Q4).
  // The graph pane (selectSlice) predates the tiered engine and reads the legacy
  // result shape: qualityClass, and edges with from/to/fromField/toField. The
  // tiered engine reports tierFloor and edges in DECLARED direction (child/parent)
  // plus a traversal flag, so convert at the boundary in one place rather than
  // teaching two modules each other's vocabulary.
  /**
   * @param {any[]} results
   * @returns {any[]}
   */
  function toLegacyShape(results) {
    if (!graphAvailable) return results
    const TIER_TO_CLASS = { A: 3, B: 2, C: 1, D: 0 }
    return results.map((r) => ({
      ...r,
      qualityClass: TIER_TO_CLASS[r.tierFloor] ?? 0,
      breakdown: { plumbing: 0, generic: 0 },
      score: 0,
      steps: r.steps.map((st) => {
        if (!st.edge) return st
        const e = st.edge
        // Re-orient in traversal direction so `from` is where the path arrives from.
        return {
          ...st,
          edge: {
            from: st.table === e.child ? e.child : e.parent,
            to: st.table === e.child ? e.parent : e.child,
            fromField: st.table === e.child ? e.childField : e.parentField,
            toField: st.table === e.child ? e.parentField : e.childField,
          },
        }
      }),
    }))
  }

  $: visiblePaths = showAll ? pathResults : pathResults.slice(0, FIRST_PATHS)

  $: slice =
    searchState === 'done' && pathResults.length > 0
      ? selectSlice(toLegacyShape(visiblePaths), { cap: 40, specMap: getSpecificityMap() })
      : null
  $: if (slice) startGraph(slice)
  function startGraph({ nodes }) {
    liveNodes = new Set(nodes)
    resetGraph()
  }

  $: metaMap = buildMeta(pathResults)
  function buildMeta(results) {
    const m = {}
    results.forEach((r, pi) => r.steps.forEach((s, si) => { if (!(s.table in m)) m[s.table] = { hop: si, pathIdx: pi } }))
    return m
  }

  $: graphStateSnap = $graphState
  $: modCounts = countModules(slice?.nodes ?? [])
  function countModules(tables) {
    const counts = {}
    for (const t of tables) {
      const m = canonicalModule(tableDefs[t]?.module)
      counts[m ?? 'Unknown'] = (counts[m ?? 'Unknown'] ?? 0) + 1
    }
    return counts
  }

  // ── URL loop: replaceState only, never pushState (Q12). Pager stays out. ──
  function syncGraphUrl() {
    const sp = new URLSearchParams(location.search)
    if (!graphOn) {
      ;['graph', 'expand', 'modules'].forEach((k) => sp.delete(k))
      history.replaceState(history.state, '', `${location.pathname}?${sp.toString()}`)
      return
    }
    sp.set('graph', '1')
    // NOTE: read $graphState directly, NOT the $: derived graphStateSnap —
    // deriveds flush AFTER the sync click handler, so reading them here would
    // serialize the PRE-toggle visibleModules/expandedBatches (2e6abc5 family).
    const snap = $graphState
    const ex = [...new Set(snap.expandedBatches.map((b) => b.table))]
    ex.length ? sp.set('expand', ex.join(',')) : sp.delete('expand')
    const mods = snap.visibleModules
    mods.length && mods.length < CANONICAL_MODULES.length ? sp.set('modules', mods.join(',')) : sp.delete('modules')
    history.replaceState(history.state, '', `${location.pathname}?${sp.toString()}`)
  }

  /** Keep the address in step with the form, so a search can be shared or reloaded. */
  function syncPairUrl(from, to) {
    const sp = new URLSearchParams(location.search)
    from ? sp.set('from', from) : sp.delete('from')
    to ? sp.set('to', to) : sp.delete('to')
    sp.delete('expand')
    history.replaceState(history.state, '', `${location.pathname}?${sp.toString()}`)
  }

  function showAllPaths() {
    showAll = true
    syncPairUrl(searched.from, searched.to)
  }

  function enableGraph() {
    try { localStorage.setItem('graphEnabled', '1') } catch {}
    graphOn = true
    syncGraphUrl()
  }
  function disableGraph() {
    graphOn = false
    popTable = null
    try { localStorage.setItem('graphEnabled', '0') } catch {}
    syncGraphUrl()
  }
  function toggleMod(m) {
    toggleModule(m)
    syncGraphUrl()
  }
  function setPlumbing(e) {
    setShowPlumbing(e.currentTarget.checked) // deliberately NOT in URL (Q11/Q12 lock)
  }

  // ── Node pop: Goto / Expand(+N) ───────────────────────────────────────────
  function openPop(table) {
    popTable = table
    popPos = sigmaApi?.nodeDisplayPos(table) ?? { x: 40, y: 40 }
  }
  function closePop() {
    popTable = null
  }
  function gotoTable(t) {
    closePop()
    goto(`${tableHref(t)}?graph=1`)
  }

  /** Structured FK edges touching t, both directions (child→t and t→parent). */
  function structuredNeighbours(t) {
    const out = []
    for (const [child, pf, cf] of getForwardMap()?.[t] ?? []) out.push({ from: child, to: t, fromField: cf, toField: pf })
    for (const [p, pf, cf] of getReverseMap()?.[t] ?? []) out.push({ from: t, to: p, fromField: cf, toField: pf })
    return out
  }

  function newNeighbours(t) {
    const others = new Set(structuredNeighbours(t).map((e) => (e.from === t ? e.to : e.from)))
    return [...others].filter((x) => !liveNodes.has(x)).slice(0, NODE_CAP - liveNodes.size)
  }

  function doExpand() {
    const t = popTable
    if (!t || !sigmaApi) return closePop()
    const cands = newNeighbours(t)
    const { accepted } = requestExpand(t, cands) // NODE_CAP enforced inside (ceiling 120)
    if (accepted.length === 0) return closePop()
    const acc = new Set(accepted)
    liveNodes = new Set([...liveNodes, ...accepted])
    const edges = mergeStructuredEdges(
      structuredNeighbours(t).filter((e) => acc.has(e.from) || acc.has(e.to)),
      getSpecificityMap(),
    )
    sigmaApi.addToGraph({ parentTable: t, tables: accepted, edges })
    syncGraphUrl()
    closePop()
  }

  /** Progressive replay of ?expand=A,B — sequential warm fans, order matters. */
  async function replayFromUrl() {
    if (replaying || !sigmaApi || !slice) return
    replaying = true
    const start = slice
    for (const t of replayQueue) {
      if (left || !sigmaApi || slice !== start) break
      if (!getForwardMap()) continue
      const cands = newNeighbours(t)
      const { accepted } = requestExpand(t, cands)
      if (accepted.length) {
        const acc = new Set(accepted)
        liveNodes = new Set([...liveNodes, ...accepted])
        const edges = mergeStructuredEdges(
          structuredNeighbours(t).filter((e) => acc.has(e.from) || acc.has(e.to)),
          getSpecificityMap(),
        )
        sigmaApi.addToGraph({ parentTable: t, tables: accepted, edges })
        await new Promise((r) => setTimeout(r, 560)) // one warm budget per fan
      }
    }
    replayQueue = []
    replaying = false
    if (!left && slice === start) syncGraphUrl()
  }
  $: if (sigmaApi && graphOn && slice && replayQueue.length > 0 && !replaying) replayFromUrl()

  // Back/forward re-hydrates from URL — single source of truth.
  function onPopState() {
    const sp = new URLSearchParams(location.search)
    graphOn = resolveGraphFlag()
    hydrateFromParams(sp)
  }

  // ── Autocomplete ───────────────────────────────────────────────────────────

  // @type {string[]}
  let sourceSuggestions = []
  // @type {string[]}
  let targetSuggestions = []
  let activeSuggestion = 0

  // Rebuilt once FK map loads; empty until then
  $: allKnownTables = $fkLoadState === 'ready' ? getAllFkTableNames() : []

  // Returns up to 12 matches, ranking exact prefix matches above substring matches.
  // @param {string} query @param {string} selected @param {string[]} known
  function getSuggestions(query, selected, known) {
    const q = query.trim().toLowerCase()
    if (q.length < 2 || query === selected) return []
    const prefixMatches = []
    const substringMatches = []
    for (const tableName of known) {
      const lower = tableName.toLowerCase()
      if (lower === q) return [tableName]
      if (lower.startsWith(q)) prefixMatches.push(tableName)
      else if (lower.includes(q)) substringMatches.push(tableName)
      if (prefixMatches.length + substringMatches.length >= 40) break
    }
    return [...prefixMatches, ...substringMatches].slice(0, 12)
  }

  $: sourceSuggestions = getSuggestions(sourceInput, sourceTable, allKnownTables)
  $: targetSuggestions = getSuggestions(targetInput, targetTable, allKnownTables)

  // A typed name that exactly matches a known table is a valid selection even if the
  // user never opened the dropdown. Without this, typing both names and pressing Find
  // reported "Pick both" at a fully filled form. Exact match only — a typo must fail
  // loudly rather than search a different table.
  /** @param {string} input */
  function resolveTypedTable(input) {
    const typed = input.trim().toLowerCase()
    if (!typed) return ''
    return allKnownTables.find((name) => name.toLowerCase() === typed) ?? ''
  }

  const EXAMPLES = [
    ['SalesLine', 'CustTrans'],
    ['PurchTable', 'VendTrans'],
    ['ProdTable', 'InventTrans'],
    ['MainAccount', 'LedgerJournalTrans'],
  ]

  function tryExample([from, to]) {
    selectSource(from)
    selectTarget(to)
    handleFind()
  }

  /**
   * The two sides of a join, in the order the tables stand on the page.
   * @param {string} via `Child.field → Parent.field` @param {string} previous
   */
  function joinSides(via, previous) {
    const sides = via.split(' → ').map((side) => side.split('.'))
    if (sides.length !== 2 || sides.some((side) => side.length !== 2)) return null
    return sides[0][0] === previous ? sides : sides.reverse()
  }

  /** The reason behind a pinned chain, without the marks for its reviewers. */
  function plainWhy(why = '') {
    const text = why.replace(/^Reverse of [^:]+: /, '').replace(/^ARBITRATED[^:]*: /, '')
    return text.charAt(0).toUpperCase() + text.slice(1)
  }

  // @param {string} name
  function selectSource(name) {
    sourceTable = name
    sourceInput = name
    sourceSuggestions = []
  }

  // @param {string} name
  function selectTarget(name) {
    targetTable = name
    targetInput = name
    targetSuggestions = []
  }

  // Swap source and target tables.
  function swapTables() {
    const s = sourceTable || sourceInput
    const t = targetTable || targetInput
    sourceTable = t
    sourceInput = t
    targetTable = s
    targetInput = s
    sourceSuggestions = []
    targetSuggestions = []
    scheduleRerun()
  }

  // @param {KeyboardEvent} e @param {'source' | 'target'} which
  function handleInputKey(e, which) {
    const suggestions = which === 'source' ? sourceSuggestions : targetSuggestions
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (suggestions.length === 0) return
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      activeSuggestion = (activeSuggestion + step + suggestions.length) % suggestions.length
      tick().then(() => document.getElementById(`${which}-option-${activeSuggestion}`)?.scrollIntoView({ block: 'nearest' }))
    } else if (e.key === 'Enter') {
      if (suggestions.length > 0) {
        const chosen = suggestions[activeSuggestion] ?? suggestions[0]
        which === 'source' ? selectSource(chosen) : selectTarget(chosen)
        // Selecting from the dropdown fills only one field; only submit when the
        // other side is already resolved, so a first Enter never errors.
        if (sourceTable && targetTable) handleFind()
      } else {
        // Dropdown closed: resolve the typed text and submit. This is the gesture
        // the issue reported; without it Enter was a dead key.
        handleFind()
      }
    } else if (e.key === 'Escape') {
      which === 'source' ? (sourceSuggestions = []) : (targetSuggestions = [])
    }
  }

  // Kick off pre-loading on first keypress to reduce perceived latency
  function handleFirstType() {
    activeSuggestion = 0
    if ($fkLoadState === 'idle') loadFkMap()
    if ($specificityLoadState === 'idle') loadSpecificity()
  }

  // ── Pathfinding ────────────────────────────────────────────────────────────

  // Filters re-run the search themselves. Before this, clicking a tier or rank
  // control changed nothing visible until "Find paths" was pressed again — the
  // controls looked broken because they were inert. Guarded on searchState so a
  // programmatic set (e.g. restoring from the URL store) does not recurse.
  let autoRerunArmed = false
  let autoRerunTimer = null
  let searchRun = 0 // only the newest search may write its result
  let left = false // a search still running when the page closes must not touch the next page's address

  /**
   * Set a filter and re-run immediately.
   *
   * Filters used to be inert until "Find paths" was pressed a second time, which
   * read as broken controls. Re-running on change is safe here because the
   * exhaustive search is measured at ~500ms worst case on the densest pair, and
   * the timer collapses rapid clicks into one search.
   * @param {'tier' | 'rank'} which @param {string} value
   */
  function setFilter(which, value) {
    if (which === 'tier') tierFilter = value
    else rankBy = value
    scheduleRerun()
  }

  /** @param {number} value */
  function setHops(value) {
    maxHops = value
    scheduleRerun()
  }

  function scheduleRerun() {
    if (!autoRerunArmed || !sourceTable || !targetTable) return
    clearTimeout(autoRerunTimer)
    autoRerunTimer = setTimeout(() => handleFind(), 120)
  }

  async function handleFind() {
    const run = ++searchRun
    searchError = ''
    // a list that is already there stays until the new one is ready, so nothing blinks
    if (pathResults.length === 0) searchState = 'running'

    if ($fkLoadState !== 'ready') {
      await loadFkMap()
      if (run !== searchRun) return
      if ($fkLoadState === 'error') {
        searchState = 'idle'
        searchError = `Failed to load FK data: ${$fkLoadError}`
        return
      }
    }

    // Inputs are the source of truth on submit: a keystroke clears the resolved
    // selection (see the on:input handlers), so a correctly typed pair would
    // otherwise trip the guard below.
    if (!sourceTable) {
      sourceTable = resolveTypedTable(sourceInput)
      if (sourceTable) sourceInput = sourceTable // normalise casing to the canonical name
    }
    if (!targetTable) {
      targetTable = resolveTypedTable(targetInput)
      if (targetTable) targetInput = targetTable
    }

    if (!sourceTable || !targetTable) {
      searchState = 'idle'
      pathResults = []
      const unknown = (sourceTable ? targetInput : sourceInput).trim()
      searchError = unknown
        ? `There is no table called “${unknown}” in this data. Start typing and pick one from the list.`
        : 'Pick both a source and a target table first.'
      if (!left) syncPairUrl(sourceInput.trim(), targetInput.trim())
      return
    }

    // v2 ranking depends on the edge-specificity artifact (Q7-Q9); without it
    // every edge falls back to bucket 3 (rare), which would silently change
    // scores and ordering vs the golden contract. Load it before ranking.
    if ($specificityLoadState !== 'ready') {
      await loadSpecificity()
      if ($specificityLoadState === 'error') {
        // Degrade honestly: fall back to the all-rare map rather than fail
        // the search; the ranking stays deterministic, just less specific.
        console.warn(`edge-specificity map unavailable (${$specificityLoadError}); ranking with all-rare buckets`)
      }
    }

    await engineReady
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (left || run !== searchRun) return
    // Which engine answers. The tiered engine needs the generated graph; a public
    // clone has only the MIT seed map, so it falls back to the legacy scorer.
    // Never silent: graphAvailable drives a visible provenance notice.
    let results, shortest, wasTruncated, missingTables
    if (graphAvailable) {
      const r = findPathsTiered(sourceTable, targetTable, {
        maxHops,
        maxResults: 50,
        minTier: tierFilter,
        rankBy,
        scope: engineScope,
        canonicalChains: canonicalMap.has(sourceTable + '|' + targetTable)
          ? [canonicalMap.get(sourceTable + '|' + targetTable)]
          : null,
        canonicalJoins: canonicalJoins.get(sourceTable + '|' + targetTable),
      })
      results = r.results
      shortest = r.shortest
      wasTruncated = r.truncated
      missingTables = r.missing
    } else {
      const r = findPathsLegacy(sourceTable, targetTable, maxHops, { sort: sortMode })
      results = r.results
      shortest = r.shortest
      wasTruncated = r.truncated
      missingTables = r.missing
    }
    if (searched.from !== sourceTable || searched.to !== targetTable) showAll = false
    searched = { from: sourceTable, to: targetTable }
    pathResults = results
    shortestHops = shortest
    truncated = wasTruncated
    missing = missingTables
    searchState = 'done'
    autoRerunArmed = true
    syncPairUrl(sourceTable, targetTable)
    // Fixture file is optional enrichment for hints / known paths. Load it
    // lazily after the search so it never sits on the main data path.
    loadCanonicalFixtures()
  }

  // ── Fixture-driven canonical paths (Q8) ────────────────────────────────────

  // Lazy, cached, failure-silent: the fixture file only powers the
  // "canonical path" hint and pinned row. If it fails to load, the search
  // results are unaffected.
  // @type {Array<object> | null}
  let canonicalFixtures = null
  let canonicalLoadAttempted = false

  async function loadCanonicalFixtures() {
    if (canonicalLoadAttempted) return
    canonicalLoadAttempted = true
    try {
      const res = await fetch('/data/regression-must-surface.json')
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      canonicalFixtures = (await res.json()).pairs ?? []
    } catch {
      canonicalFixtures = []
    }
  }

  // Fixtures whose source/target match the queried pair, in the same
  // direction (a fixture asserts a directed chain; flipping it would imply
  // a different statement than the one validated against the dataset).
  $: canonicalForPair = canonicalFixtures
    ? canonicalFixtures.filter((f) => f.source === searched.from && f.target === searched.to)
    : []

  // Every mustSurface path from the matched fixtures, deduped by sequence.
  $: canonicalPaths = (() => {
    const seen = new Set()
    const out = []
    for (const f of canonicalForPair) {
      for (const path of f.mustSurface ?? []) {
        const key = path.join('>')
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ fixtureId: f.id, path, hops: path.length - 1 })
      }
    }
    return out
  })()

  // Canonical paths that are not already in the result list get pinned as
  // known-good rows (fixture #1's story path never ranks; this is its home).
  $: resultKeys = new Set(pathResults.map((r) => r.steps.map((s) => s.table).join('>')))
  $: canonicalToShow = canonicalPaths.filter((c) => !resultKeys.has(c.path.join('>')))

  // Q8 hint: a canonical path exists above the current maxHops selection.
  $: canonicalHint = (() => {
    const above = canonicalPaths.filter((c) => c.hops > maxHops)
    return above.length ? { hops: Math.min(...above.map((c) => c.hops)) } : null
  })()

  // Index of the top-ranked path (Q4-modified display contract). The result
  // list is already ordered by the v2 hierarchy (class → score@2dp → hops →
  // diversity → key), so results[0] IS the rank-1 row; selecting max-score
  // instead could point at a lower-class row than the rank order.
  $: cleanestIndex = pathResults.length > 0 ? 0 : -1

  // ── v2 display helpers (presentation-only; the data is untouched) ─────────

  // Human-readable rendering of the deterministic reason codes emitted by
  // pathScoring.js (Q5 vocabulary). Unknown codes fall back to themselves so
  // a future code never renders blank.
  const REASON_LABELS = {
    'business-flow-pattern': 'follows a document flow',
    'document-id-continuity': 'document IDs stay continuous across hops',
    'named-reference-joins': 'named reference joins (no anonymous record ID)',
    'business-key-joins': 'business-key path',
    'generic-lookup-intermediate': 'passes through a generic lookup',
    'curated-tables': 'passes curated tables',
    'rare-relations': 'uses rare relation fields',
    'common-relations': 'uses common relation fields',
    'weak-semantic-signal': 'weak semantic signal',
    'plumbing-detour': 'contains a plumbing detour',
    'same-table': 'same table on both ends',
  }

  // Class-3 rows get this badge instead of a raw score.

  // Table-sequence keys of every fixture canonical path. A result row that
  // matches one of these IS the curated path for the pair, so it earns the
  // editorial badge even while it ranks in the algorithm list.
  $: canonicalKeySet = new Set(canonicalPaths.map((c) => c.path.join('>')))

  // Class-3 rows show no number, so an identical visible profile must be
  // called out: when consecutive class-3 rows tie on score, hops and reason
  // codes, their order is held by the diversity tiebreak alone. Saying so
  // keeps the within-class ordering explainable without a score.
  function class3TieNote(results, i) {
    if (i === 0) return ''
    const prev = results[i - 1]
    const cur = results[i]
    if (prev.qualityClass !== 3 || cur.qualityClass !== 3) return ''
    if (prev.score !== cur.score || prev.hops !== cur.hops) return ''
    if (prev.reasonCodes.join('|') !== cur.reasonCodes.join('|')) return ''
    return 'tied criteria with the row above · order held by diversity tiebreak'
  }

  // Switch sort order: re-run the search so the result pool is sliced for the
  // active mode (shortest vs unique pick different top-50 sets).
  function changeSort(mode) {
    if (mode === sortMode) return
    sortMode = mode
    if (sourceTable && targetTable) handleFind()
  }

  // ── Badge tooltips (dependency-free) ──────────────────────────────────────
  //
  // One shared tooltip div, driven by delegated listeners on window. Any
  // element with a data-tip attribute is a target: hover shows it (mouse),
  // focus shows it (keyboard / tap focus), click toggles it (touch fallback),
  // and blur / Escape / outside click / scroll dismiss it. This is fast on
  // mobile (no native title delay) and needs no libraries.
  //
  // @type {HTMLElement | null}
  let tipOwner = null
  let tipSource = '' // 'hover' | 'focus' | 'click'
  let tipVisible = false
  let tipText = ''
  let tipX = 0
  let tipY = 0
  // @type {HTMLDivElement | null}
  let tipNode = null

  // @param {EventTarget | null} node
  function closestTip(node) {
    return node instanceof Element ? node.closest('[data-tip]') : null
  }

  // @param {HTMLElement} target
  function showTip(target, source) {
    const text = target.getAttribute('data-tip')
    if (!text) return
    tipOwner = target
    tipSource = source
    tipText = text
    tipVisible = true
    tick().then(() => positionTip(target))
  }

  function hideTip() {
    tipVisible = false
    tipOwner = null
    tipSource = ''
  }

  // Park the tooltip above the target, clamped to the viewport; flip below
  // when there is no room above.
  // @param {HTMLElement} target
  function positionTip(target) {
    if (!tipNode) return
    const t = target.getBoundingClientRect()
    const p = tipNode.getBoundingClientRect()
    let x = t.left + t.width / 2 - p.width / 2
    x = Math.max(8, Math.min(x, window.innerWidth - p.width - 8))
    let y = t.top - p.height - 8
    if (y < 8) y = t.bottom + 8
    tipX = x
    tipY = y
  }

  // @param {MouseEvent} e
  function onTipOver(e) {
    if (e.pointerType === 'touch') return // taps are handled by click
    const t = closestTip(e.target)
    if (t && t !== tipOwner) showTip(t, 'hover')
  }

  // @param {MouseEvent} e
  function onTipOut(e) {
    if (e.pointerType === 'touch') return
    const t = closestTip(e.target)
    if (t && !t.contains(e.relatedTarget)) hideTip()
  }

  // @param {FocusEvent} e
  function onTipFocusIn(e) {
    const t = closestTip(e.target)
    if (t) showTip(t, 'focus')
  }

  function onTipFocusOut() {
    hideTip()
  }

  // @param {MouseEvent} e
  function onTipClick(e) {
    const t = closestTip(e.target)
    if (!t) {
      hideTip()
      return
    }
    if (tipVisible && tipOwner === t && tipSource === 'click') hideTip()
    else if (tipOwner !== t) showTip(t, 'click')
  }

  // @param {KeyboardEvent} e
  function onTipKey(e) {
    if (e.key === 'Escape') hideTip()
  }

  // @param {Event} e
  function onTipScroll() {
    if (tipSource !== 'focus') hideTip()
  }

  onMount(() => {
    window.addEventListener('mouseover', onTipOver)
    window.addEventListener('mouseout', onTipOut)
    window.addEventListener('focusin', onTipFocusIn)
    window.addEventListener('focusout', onTipFocusOut)
    window.addEventListener('click', onTipClick)
    window.addEventListener('keydown', onTipKey)
    window.addEventListener('scroll', onTipScroll, true)
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('mouseover', onTipOver)
      window.removeEventListener('mouseout', onTipOut)
      window.removeEventListener('focusin', onTipFocusIn)
      window.removeEventListener('focusout', onTipFocusOut)
      window.removeEventListener('click', onTipClick)
      window.removeEventListener('keydown', onTipKey)
      window.removeEventListener('scroll', onTipScroll, true)
      window.removeEventListener('popstate', onPopState)
    }
  })

  // Legend body paragraphs carry the dossier's backticks; render them as
  // <code>. The text is our own copy deck, so no untrusted HTML reaches here.
  // @param {string} text
  function mdInline(text) {
    return text.replace(/`([^`]+)`/g, '<code>$1</code>')
  }
</script>

<svelte:head>
  <title>Find Table Path · FnO Navigator</title>
</svelte:head>

{#snippet suggestionList(which, names, choose)}
  {#if names.length > 0}
    <ul class="suggestions" role="listbox" id="{which}-suggestions" aria-label="Matching tables">
      {#each names as name, i}
        {@const mod = canonicalModule(tableDefs[name]?.module)}
        <li role="option" id="{which}-option-{i}" aria-selected={i === activeSuggestion}>
          <button type="button" tabindex="-1" on:mousedown|preventDefault on:click={() => choose(name)}>
            <span class="mono">{name}</span>
            {#if mod}<span class="line-name" data-module={mod}>{mod}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet chain(steps)}
  <p class="path-chain">
    {#each steps as step, i}
      <span class="leg">
        {#if i > 0}<span class="arrow" aria-hidden="true">→</span><span class="sr"> to </span>{/if}
        <a href={tableHref(step.table)} class="path-table-link mono" class:end={i === 0 || i === steps.length - 1}
          ><i class="line-dot" data-module={canonicalModule(tableDefs[step.table]?.module)}></i><span><CodeName name={step.table} /></span></a>
      </span>
    {/each}
  </p>
  {#if steps.some((step) => step.via)}
    <ul class="joins mono" aria-label="Joins">
      {#each steps as step, i}
        {#if i > 0 && step.via}
          {@const sides = joinSides(step.via, steps[i - 1].table)}
          <li>
            {#if sides}
              <span>{sides[0][0]}.<b>{sides[0][1]}</b></span>
              <span>=</span>
              <span>{sides[1][0]}.<b>{sides[1][1]}</b></span>
            {:else}
              {step.via}
            {/if}
          </li>
        {/if}
      {/each}
    </ul>
  {/if}
{/snippet}

<header>
  <h1>Find a path between two tables</h1>
  <p class="lede">See which joins connect two D365FO tables, field by field.</p>
</header>

<section class="finder-form" aria-label="Tables to connect">
  <div class="autocomplete-wrap from">
    <label class="field-label" for="source-input">From table</label>
    <input
      id="source-input"
      class="input mono"
      type="text"
      placeholder="Start typing a name"
      role="combobox"
      aria-expanded={sourceSuggestions.length > 0}
      aria-controls="source-suggestions"
      aria-activedescendant={sourceSuggestions.length > 0 ? `source-option-${activeSuggestion}` : undefined}
      bind:value={sourceInput}
      on:input={() => { handleFirstType(); sourceTable = '' }}
      on:keydown={(e) => handleInputKey(e, 'source')}
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
    />
    {@render suggestionList('source', sourceSuggestions, selectSource)}
  </div>

  <button type="button" class="btn swap-btn" on:click={swapTables} title="Swap the two tables" aria-label="Swap source and target tables">
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 7h13M12 3l4 4-4 4M17 13H4M8 9l-4 4 4 4" /></svg>
  </button>

  <div class="autocomplete-wrap to">
    <label class="field-label" for="target-input">To table</label>
    <input
      id="target-input"
      class="input mono"
      type="text"
      placeholder="Start typing a name"
      role="combobox"
      aria-expanded={targetSuggestions.length > 0}
      aria-controls="target-suggestions"
      aria-activedescendant={targetSuggestions.length > 0 ? `target-option-${activeSuggestion}` : undefined}
      bind:value={targetInput}
      on:input={() => { handleFirstType(); targetTable = '' }}
      on:keydown={(e) => handleInputKey(e, 'target')}
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
    />
    {@render suggestionList('target', targetSuggestions, selectTarget)}
  </div>

  <div class="finder-controls">
    <div class="control">
      <span class="field-label" id="hops-label">Joins, at most</span>
      <div class="seg" role="group" aria-labelledby="hops-label">
        {#each [2, 3, 4, 5] as hops}
          <button type="button" class="hops-btn" aria-pressed={maxHops === hops} on:click={() => setHops(hops)}>{hops}</button>
        {/each}
      </div>
    </div>

    {#if graphAvailable}
      <div class="control">
        <span class="field-label" id="rank-label">Rank by</span>
        <div class="seg" role="group" aria-labelledby="rank-label">
          <button type="button" class="sort-btn" aria-pressed={rankBy === 'canonical'}
            title={TOOLTIP_COPY['rank-story']}
            on:click={() => setFilter('rank', 'canonical')}>Story</button>
          <button type="button" class="sort-btn" aria-pressed={rankBy === 'evidence'}
            title={TOOLTIP_COPY['rank-evidence']}
            on:click={() => setFilter('rank', 'evidence')}>Evidence</button>
        </div>
      </div>
    {:else}
      <div class="control">
        <span class="field-label" id="sort-label">Sort by</span>
        <div class="seg" role="group" aria-labelledby="sort-label">
          <button type="button" class="sort-btn" aria-pressed={sortMode === 'shortest'} on:click={() => changeSort('shortest')}>Shortest</button>
          <button type="button" class="sort-btn" aria-pressed={sortMode === 'unique'} on:click={() => changeSort('unique')}>Most unique</button>
        </div>
      </div>
    {/if}
  </div>

  <button type="button" class="btn btn-primary find-btn" on:click={handleFind} disabled={searchState === 'running'}>
    {searchState === 'running' ? 'Searching…' : 'Find paths'}
  </button>
  <a href="/find" class="btn clear-btn" class:unused={!sourceInput && !targetInput}>Clear</a>
</section>

{#if searchError}
  <p class="finder-error" role="alert">{searchError}</p>
{/if}

{#if searchState === 'idle'}
  <section class="examples" aria-labelledby="examples-title">
    <h2 id="examples-title">Try one</h2>
    <ul>
      {#each EXAMPLES as pair}
        <li>
          <button type="button" class="mono" on:click={() => tryExample(pair)}>
            {pair[0]}<i aria-hidden="true"></i><span class="sr"> to </span>{pair[1]}
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if searchState === 'running'}
  <div class="finder-loading" role="status">
    <span class="spinner" aria-hidden="true"></span>
    {#if $fkLoadState === 'loading'}
      <p><strong>Loading the table relations…</strong> <span class="mini">About 2.4 MB, only once per visit.</span></p>
    {:else}
      <p><strong>Searching for paths…</strong> <span class="mini">From {sourceTable} to {targetTable}.</span></p>
    {/if}
  </div>
{/if}

{#if searchState === 'done'}
  <section class="results" aria-label="Results">
    {#if missing.length > 0}
      <div class="finder-empty">
        <p data-tip={TOOLTIP_COPY['missing-note']} tabindex="0" aria-describedby="find-tip"><strong class="mono">{missing.join(', ')}</strong> {missing.length === 1 ? 'is' : 'are'} not among the {graphAvailable ? '27,582' : '5,587'} tables in this data.</p>
        <p class="mini">Check the spelling, then try again. In a link, capitals count: SalesLine, not salesline.</p>
        <p class="mini">
          {#each missing as name, i}
            <a target="_blank" rel="noopener" href={missingTableIssueUrl(name, `/find (${$page.url.href})`)}>Report {name}</a>{i < missing.length - 1 ? ' · ' : ''}
          {/each}
        </p>
      </div>
    {:else if pathResults.length === 0}
      <div class="finder-empty">
        <p>No path between <strong class="mono">{searched.from}</strong> and <strong class="mono">{searched.to}</strong> within {maxHops} joins.</p>
        {#if maxHops < 5}
          <button type="button" class="btn" on:click={() => setHops(maxHops + 1)}>Try with {maxHops + 1} joins</button>
        {:else}
          <p class="mini">Check that both table names are the ones you mean.</p>
        {/if}
      </div>
    {:else}
      <div class="results-header">
        <h2>
          {pathResults.length}{truncated ? '+' : ''} path{pathResults.length !== 1 ? 's' : ''}
          from <span class="mono">{searched.from}</span> to <span class="mono">{searched.to}</span>
        </h2>
        <p class="mini">
          {#if shortestHops !== null}<span title={TOOLTIP_COPY['shortest-hops']}>Shortest: {shortestHops} hop{shortestHops !== 1 ? 's' : ''}</span>.{/if}
          {#if graphAvailable}Joins at {tierFilter} or better. {TOOLTIP_COPY[rankBy === 'canonical' ? 'rank-story' : 'rank-evidence']}{:else if sortMode === 'shortest'}Fewest hops first.{:else}Ranked by class and score.{/if}
        </p>
        {#if slice && !graphOn}
          <button type="button" class="btn show-graph-btn" on:click={enableGraph}>Show in 3D</button>
        {/if}
      </div>
    {/if}

    {#if canonicalHint && canonicalToShow.length === 0}
      <p class="finder-note" data-tip={TOOLTIP_COPY['canonical-hint']} tabindex="0" aria-describedby="find-tip">
        A canonical path for this pair exists at {canonicalHint.hops} hop{canonicalHint.hops !== 1 ? 's' : ''}. Increase max hops to include it.
      </p>
    {/if}

    {#if canonicalToShow.length > 0}
      <div class="canonical-block">
        <h3 data-tip={TOOLTIP_COPY['known-canonical']} tabindex="0" aria-describedby="find-tip">Known canonical path</h3>
        <p class="mini">
          A checked chain for this pair, pinned by hand and not ranked by the search.
          {#if canonicalHint}A {canonicalHint.hops}-hop canonical path also exists.{/if}
        </p>
        {#each canonicalToShow as c}
          {@render chain(c.path.map((table) => ({ table, via: '' })))}
        {/each}
      </div>
    {/if}

    {#if slice && graphOn}
      <section class="graph-wrap" aria-label="Interactive path graph">
        <div class="graph-toolbar" role="toolbar" aria-label="Graph controls">
          <label>
            Module
            <select
              value={graphStateSnap.visibleModules.length === 0 ? '' : graphStateSnap.visibleModules[0]}
              on:change={(e) => {
                const v = e.currentTarget.value
                setAllModules()
                if (v) toggleMod(v)
                syncGraphUrl()
              }}
              aria-label="Filter tables by module"
            >
              <option value="">All modules</option>
              {#each CANONICAL_MODULES as m (m)}
                <option value={m}>{m} ({modCounts[m] ?? 0})</option>
              {/each}
              <option value="Unknown">Unknown ({modCounts.Unknown ?? 0})</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={graphStateSnap.showPlumbing} on:change={setPlumbing} />
            Show system fields
          </label>
          <span class="mini" role="status">
            {liveNodes.size} tables{slice.overflow > 0 ? `, ${slice.overflow} not shown` : ''}
          </span>
          <button type="button" class="btn hide-graph-btn" on:click={disableGraph}>Hide graph</button>
        </div>
        <div class="canvas">
          <ForceGraph3D
            nodes={slice.nodes}
            edges={slice.mergedEdges}
            meta={metaMap}
            height={520}
            bind:this={sigmaApi}
            onnodeclick={openPop}
          >
            <div slot="fallback" class="finder-empty">
              <p>This browser cannot show 3D. The list below has the same paths.</p>
            </div>
          </ForceGraph3D>
          {#if popTable}
            {@const popModule = canonicalModule(tableDefs[popTable]?.module)}
            {@const addable = newNeighbours(popTable).length}
            <div class="pop-card" style="left:{popPos.x}px; top:{popPos.y}px" role="dialog" aria-label="{popTable} actions">
              <button type="button" class="pop-x" on:click={closePop} aria-label="Close">✕</button>
              <strong class="mono">{popTable}</strong>
              <span class="line-name" data-module={popModule}>{popModule ?? 'Unknown'}</span>
              <div class="pop-actions">
                <button type="button" class="btn" on:click={() => gotoTable(popTable)} disabled={!tableHref(popTable)}>Open table</button>
                <button type="button" class="btn" on:click={doExpand} disabled={addable === 0}>
                  Expand (+{addable})
                </button>
              </div>
            </div>
          {/if}
        </div>
      </section>
    {/if}

    {#if pathResults.length > 0}
      <ol class="path-list">
        {#each visiblePaths as result, i}
          {@const hops = result.steps.length - 1}
          {@const pathKey = result.steps.map((s) => s.table).join('>')}
          {@const isCurated = canonicalKeySet.has(pathKey)}
          {@const tieNote = class3TieNote(pathResults, i)}
          {@const why = result.canonical ? plainWhy(canonicalWhy.get(searched.from + '|' + searched.to)) : ''}
          <li class="path-item" class:pinned={result.canonical}>
            <span class="path-index">{i + 1}</span>
            <div class="path-body">
              {@render chain(result.steps)}
              {#if why}<p class="why">{why}</p>{/if}
              {#if result.bridges?.length}
                <div class="bridge-warn" role="note">
                  {#each result.bridges as br}
                    <p class="bridge-flag">
                      <strong class="mono">{br.table}</strong>
                      {br.reason === 'same-field-cartesian' ? TOOLTIP_COPY['bridge-cartesian'] : TOOLTIP_COPY['bridge-setup']}
                    </p>
                  {/each}
                </div>
              {/if}
              {#if result.qualityClass === 3}
                <div class="reason-chips" role="list" aria-label="Why this path ranks here" data-tip={SEED_TOOLTIP_COPY['reason-chips']} tabindex="-1">
                  {#each result.reasonCodes as code}
                    <span class="tag" role="listitem">{REASON_LABELS[code] ?? code}</span>
                  {/each}
                </div>
                {#if tieNote}<p class="mini">{tieNote}</p>{/if}
              {/if}
            </div>
            <div class="path-side">
              <p class="path-breakdown">
                {hops} hop{hops !== 1 ? 's' : ''}{#if graphAvailable}, cost {result.cost}{:else if result.qualityClass <= 2}, score {result.score}{/if}
                {#if !graphAvailable && (result.breakdown?.generic ?? 0) > 0}
                  <br />{result.breakdown.generic} generic link{result.breakdown.generic !== 1 ? 's' : ''}
                {/if}
                {#if !graphAvailable && (result.breakdown?.plumbing ?? 0) > 0}
                  <br />{result.breakdown.plumbing} plumbing link{result.breakdown.plumbing !== 1 ? 's' : ''}
                {/if}
              </p>
              {#if graphAvailable}
                {@const joinKind = { B: 'scan', C: 'conditional' }[result.tierFloor] ?? 'convention'}
                {#if result.canonical}
                  <span class="tag canonical-pin-badge" title={TOOLTIP_COPY.canonical}>canonical</span>
                {:else if result.relationClass === 'header-line'}
                  <span class="tag class-badge" title={TOOLTIP_COPY['header-line']}>header→line</span>
                {:else}
                  <span class="inferred-badge" title={TOOLTIP_COPY.inferred}>inferred</span>
                {/if}
                {#if result.joinable}
                  <button type="button" class="btn copy-xpp-btn" title={TOOLTIP_COPY['copy-xpp']} on:click={() => copyXpp(result)}>
                    {copiedKey === result.key ? 'Copied' : 'Copy X++'}
                  </button>
                {:else}
                  <span class="tag join-tag" title={TOOLTIP_COPY[`tag-${joinKind}`]}>{joinKind}</span>
                {/if}
              {:else if i === cleanestIndex}
                <span class="tag" data-tip={SEED_TOOLTIP_COPY['cleanest-path']} tabindex="0" aria-describedby="find-tip">cleanest path</span>
              {:else if result.qualityClass === 3}
                <span class="tag" data-tip={SEED_TOOLTIP_COPY['business-flow']} tabindex="0" aria-describedby="find-tip">Business flow</span>
              {:else if isCurated}
                <span class="tag" data-tip={SEED_TOOLTIP_COPY.curated} tabindex="0" aria-describedby="find-tip">curated</span>
              {/if}
            </div>
          </li>
        {/each}
      </ol>

      {#if !showAll && pathResults.length > FIRST_PATHS}
        <button type="button" class="btn more" on:click={showAllPaths}>
          Show {pathResults.length - FIRST_PATHS} more paths
        </button>
      {:else if truncated && graphAvailable}
        <p class="finder-note" data-tip={TOOLTIP_COPY['truncated-note']} tabindex="0" aria-describedby="find-tip">Top {pathResults.length} shown. More ranked paths exist for this pair.</p>
      {:else if truncated}
        <p class="finder-note">Showing {pathResults.length} of many possible paths. Use fewer joins for a shorter list.</p>
      {/if}

      <details class="legend">
        <summary class="legend-summary">What do badges mean?</summary>
        <div class="legend-body">
          {#each LEGEND_GROUPS as group}
            <section class="legend-group">
              <h3 class="legend-group-heading">{group.heading}</h3>
              {#each group.sections as section}
                <div class="legend-section">
                  <h4 class="legend-section-title">{section.title}</h4>
                  {#each section.body as para}
                    <p>{@html mdInline(para)}</p>
                  {/each}
                  {#if section.table}
                    <table class="legend-table">
                      <thead>
                        <tr>
                          <th>Code</th>
                          <th>Current chip text</th>
                          <th>Plain-language meaning</th>
                        </tr>
                      </thead>
                      <tbody>
                        {#each section.table as row}
                          <tr>
                            <td><code>{row.code}</code></td>
                            <td>{row.chip}</td>
                            <td>{row.meaning}</td>
                          </tr>
                        {/each}
                      </tbody>
                    </table>
                  {/if}
                </div>
              {/each}
            </section>
          {/each}
        </div>
      </details>
    {/if}
  </section>
{/if}

<p class="graph-notice mini">
  {#if graphAvailable}
    Based on the D365FO relation graph: 27,582 nodes and 58,310 graded hops from Microsoft metadata. Every hop is a
    declared relation, graded A to D by join strength. The order is verified for the six core flows: sales,
    procurement, production, inventory, project and finance. Other tables work too, but their order is best-effort.
  {:else}
    This build uses the public seed graph (43,616 relations across 5,587 tables), derived from an older dataset. Some
    relations may be stale or missing.
  {/if}
</p>

{#if tipVisible}
  <div
    id="find-tip"
    class="find-tip"
    role="tooltip"
    bind:this={tipNode}
    style="left: {tipX}px; top: {tipY}px"
  >{tipText}</div>
{/if}

<ScrollTop />

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 18px;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* ── Form ── */
  .finder-form {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 10px;
    align-items: flex-end;
    margin-top: 14px;
    padding: 12px 16px 14px;
    border-radius: 8px;
    background: var(--clr-surface);
  }
  .autocomplete-wrap {
    position: relative;
    flex: 1 1 260px;
  }
  .finder-form .btn,
  .finder-form .seg button {
    min-height: 36px;
  }
  .finder-form .seg button {
    min-height: 34px;
  }
  .swap-btn {
    width: 38px;
    padding: 0;
  }
  .swap-btn svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
  }
  .find-btn {
    min-width: 104px;
  }
  /* keeps its place while empty, so the fields do not jump at the first letter */
  .clear-btn.unused {
    visibility: hidden;
  }
  .suggestions {
    position: absolute;
    z-index: 20;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    max-height: 340px;
    padding: 6px;
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    background: var(--clr-bg);
    box-shadow: var(--shadow);
    list-style: none;
    overflow-y: auto;
  }
  .autocomplete-wrap:not(:focus-within) .suggestions {
    display: none;
  }
  .suggestions button {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 14px;
    width: 100%;
    min-height: 34px;
    padding: 4px 10px;
    border: 0;
    border-radius: var(--r);
    background: none;
    text-align: left;
  }
  .suggestions .line-name {
    color: var(--clr-text-muted);
    font-size: 13px;
    font-weight: 400;
  }
  .suggestions li[aria-selected='true'] button,
  .suggestions button:hover {
    background: var(--clr-accent-tint);
  }
  .finder-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 14px;
    margin: 0 6px;
  }
  .control .seg {
    background: var(--clr-bg);
  }

  /* ── Before and between searches ── */
  .examples {
    margin-top: 22px;
  }
  .examples ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 480px), 1fr));
    gap: 0 40px;
    margin-top: 8px;
    list-style: none;
  }
  .examples button {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    min-height: 40px;
    padding: 0;
    border: 0;
    border-bottom: 1px solid var(--clr-border-subtle);
    background: none;
    color: var(--clr-blue);
    font-size: 14px;
  }
  .examples button:hover {
    color: var(--clr-blue-strong);
    text-decoration: underline;
  }
  .examples i {
    flex: 0 1 60px;
    height: 3px;
    background: var(--clr-border);
  }
  .finder-error {
    margin-top: 12px;
    padding: 10px 16px;
    border-radius: 8px;
    background: var(--clr-danger-bg);
    color: var(--clr-danger);
    font-weight: 600;
  }
  .finder-loading {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-top: 22px;
  }
  .spinner {
    flex: none;
    width: 22px;
    height: 22px;
    border: 3px solid var(--clr-border);
    border-top-color: var(--clr-text);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }
  .finder-empty {
    display: grid;
    justify-items: start;
    gap: 8px;
    padding: 16px;
    border-radius: 8px;
    background: var(--clr-surface);
  }

  /* ── Results ── */
  .results {
    margin-top: 20px;
  }
  .results-header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 18px;
  }
  .results-header h2 {
    overflow-wrap: anywhere;
  }
  .results-header h2 .mono {
    font-weight: 400;
    font-size: 0.94em;
  }
  .show-graph-btn {
    margin-left: auto;
  }
  .finder-note {
    margin-top: 16px;
    color: var(--clr-text-muted);
  }
  .canonical-block {
    margin-top: 12px;
    padding: 12px 16px;
    border-radius: 8px;
    background: var(--clr-surface);
  }
  .canonical-block .path-chain {
    margin-top: 8px;
  }

  .path-list {
    margin-top: 10px;
    border-bottom: 1px solid var(--clr-border-subtle);
    list-style: none;
  }
  .path-item {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) auto;
    gap: 4px 12px;
    padding: 11px 12px;
    border-top: 1px solid var(--clr-border-subtle);
    border-left: 3px solid transparent;
  }
  .path-item.pinned {
    border-left-color: var(--clr-green);
    background: color-mix(in srgb, var(--clr-green) 7%, var(--clr-bg));
  }
  .path-index {
    color: var(--clr-text-faint);
    font-size: 14px;
    line-height: 24px;
    font-variant-numeric: tabular-nums;
  }

  /* the tables on one line, and under it every join in full, one per row */
  .path-chain,
  .leg {
    display: flex;
    align-items: center;
    gap: 0 9px;
    line-height: 24px;
  }
  .path-chain {
    flex-wrap: wrap;
  }
  .path-table-link {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 15px;
    text-decoration: none;
  }
  .path-table-link .line-dot {
    width: 11px;
    height: 11px;
  }
  .path-table-link:hover {
    text-decoration: underline;
  }
  .path-table-link.end[href] {
    color: var(--clr-text);
  }
  .arrow {
    color: var(--clr-text-faint);
  }
  .joins {
    display: grid;
    grid-template-columns: fit-content(50%) auto minmax(0, 1fr);
    gap: 0 10px;
    margin: 3px 0 0 18px;
    color: var(--clr-text-muted);
    font-size: 13px;
    line-height: 1.55;
    list-style: none;
  }
  .joins li {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
  }
  .joins b {
    color: var(--clr-text);
    font-weight: 400;
  }
  .why {
    max-width: 110ch;
    margin: 5px 0 0 18px;
    color: var(--clr-text-muted);
    font-size: 14px;
  }
  .bridge-warn {
    margin: 4px 0 0 18px;
  }
  .bridge-flag {
    color: var(--clr-warning);
    font-size: 13px;
  }
  .bridge-flag strong {
    font-weight: 400;
  }
  .reason-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 6px 0 0 18px;
  }

  /* fixed columns, so the badges and buttons line up from row to row */
  .path-side {
    display: grid;
    grid-template-columns: auto 100px 92px;
    align-items: center;
    align-self: start;
    justify-items: center;
    gap: 12px;
    color: var(--clr-text-muted);
    font-size: 13px;
    line-height: 24px;
  }
  .path-side .btn {
    width: 100%;
    min-height: 28px;
    font-size: 13px;
  }
  .canonical-pin-badge {
    border-color: var(--clr-green);
    color: var(--clr-green);
  }
  .more {
    width: 100%;
    margin-top: 8px;
  }

  /* ── Graph ── */
  .graph-wrap {
    margin-top: 12px;
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    overflow: hidden;
  }
  .canvas {
    position: relative;
  }
  .graph-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 20px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--clr-border-subtle);
  }
  .graph-toolbar label {
    display: flex;
    align-items: center;
    gap: 9px;
    white-space: nowrap;
  }
  .graph-toolbar select {
    width: auto;
  }
  .graph-toolbar input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--clr-border-accent);
  }
  .hide-graph-btn {
    margin-left: auto;
  }
  .pop-card {
    position: absolute;
    z-index: 40;
    display: grid;
    gap: 6px;
    min-width: 230px;
    padding: 14px 16px;
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    background: var(--clr-bg);
    box-shadow: var(--shadow);
    transform: translate(-50%, 12px);
  }
  .pop-card strong {
    padding-right: 30px;
    font-weight: 400;
  }
  .pop-card .line-name {
    font-size: 14px;
  }
  .pop-x {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 40px;
    height: 40px;
    border: 0;
    background: none;
  }
  .pop-actions {
    display: flex;
    gap: 8px;
    margin-top: 6px;
  }

  /* ── Legend ── */
  .legend {
    margin-top: 12px;
  }
  summary {
    min-height: 40px;
    line-height: 40px;
    font-weight: 600;
    cursor: pointer;
  }
  .legend-body {
    display: grid;
    gap: 22px;
    max-width: 90ch;
    padding-bottom: 20px;
  }
  .legend-section {
    margin-top: 10px;
  }
  .legend-section p {
    margin-top: 6px;
    color: var(--clr-text-muted);
  }
  .legend-table {
    width: 100%;
    margin-top: 10px;
    border-collapse: collapse;
    font-size: 14px;
  }
  .legend-table th,
  .legend-table td {
    padding: 5px 14px 5px 0;
    border-top: 1px solid var(--clr-border-subtle);
    text-align: left;
    vertical-align: top;
  }
  .graph-notice {
    max-width: 120ch;
    margin-top: 20px;
  }
  .find-tip {
    position: fixed;
    z-index: 60;
    max-width: min(320px, calc(100vw - 16px));
    padding: 10px 13px;
    border-radius: var(--r);
    background: var(--btn-bg);
    color: var(--btn-text);
    font-size: 14px;
    pointer-events: none;
  }

  @media (max-width: 960px) {
    .path-item {
      grid-template-columns: 22px minmax(0, 1fr);
    }
    .path-side {
      grid-column: 2;
      grid-template-columns: auto auto auto;
      justify-content: start;
    }
  }
  @media (max-width: 720px) {
    .finder-form {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 44px;
      margin: 14px -16px 0;
      border-radius: 0;
    }
    .finder-form .btn,
    .finder-form .seg button,
    .suggestions button,
    .path-side .btn,
    .path-table-link,
    .examples button {
      min-height: 44px;
    }
    .from {
      grid-area: 1 / 1;
    }
    .to {
      grid-area: 2 / 1;
    }
    .swap-btn {
      grid-area: 1 / 2 / 3 / 3;
      align-self: center;
      width: 44px;
      margin-top: 24px;
      rotate: 90deg;
    }
    .finder-controls,
    .find-btn,
    .clear-btn {
      grid-column: 1 / -1;
      margin: 0;
    }
    .clear-btn.unused {
      display: none;
    }
    .show-graph-btn,
    .hide-graph-btn {
      margin-left: 0;
    }
    .path-item {
      margin: 0 -8px;
      padding: 12px 6px;
    }
    summary {
      min-height: 44px;
      line-height: 44px;
    }
    .joins,
    .why,
    .bridge-warn,
    .reason-chips {
      margin-left: 0;
    }
    /* one join under the other, each free to wrap */
    .joins li {
      display: block;
      padding: 3px 0;
    }
  }
</style>
