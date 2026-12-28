<script>
  import { onMount, tick } from 'svelte'
  import RelationGraph from '$lib/components/RelationGraph.svelte'
  import Pager from '$lib/components/Pager.svelte'
  import SectionToggle from '$lib/components/SectionToggle.svelte'
  import { canonicalModule } from '$lib/utils'
  import { tableHref } from '$lib/tablePages'
  import { flows, tableDefs } from '$lib/data/flows'
  import { fkLoadState, loadFkMap, getSchemaEdgesForTable } from '$lib/stores/fkMap'
  import { getSpecificityMap, loadSpecificity } from '$lib/stores/specificity'
  import { COMMON_METHODS, METHOD_CATEGORIES } from '$lib/data/tableMethods'
  import ForceGraph3D from '$lib/components/ForceGraph3D.svelte'
  import CodeName from '$lib/components/CodeName.svelte'
  import ScrollTop from '$lib/components/ScrollTop.svelte'
  import { mergeStructuredEdges } from '$lib/graph/selectSlice'
  import { schemaOnlyJoins } from '$lib/graph/joinEdges'
  import { isDocumentedFk } from '$lib/graph/documentedFk'
  import { graphState, CANONICAL_MODULES, toggleModule, setAllModules, setShowPlumbing, hydrateFromParams } from '$lib/stores/graphState'
  import { goto } from '$app/navigation'
  import { syncGraphUrl } from '$lib/graphUrl'

  // @type {import('./$types').PageData}
  export let data

  // ── Known tables set (for filtering schema edges to relevant neighbors) ────
  // Includes every table referenced in any flow stage, plus all tableDefs
  const knownTables = new Set([
    ...Object.keys(tableDefs),
    ...flows.flatMap((flow) => flow.stages.flatMap((stage) => stage.tables)),
  ])

  // ── Schema FK enrichment (loaded lazily, non-blocking) ─────────────────────
  onMount(() => { loadFkMap(); loadSpecificity() })

  // The diagram stays readable up to 24 tables from the schema; the 3D graph
  // uses the Q4 40 cap. Both filtered to known tables.
  const DIAGRAM_TABLES = 24
  $: allSchemaEdges = $fkLoadState === 'ready'
    ? getSchemaEdgesForTable(data.name, knownTables, Infinity)
    : []
  $: neighbourOf = (edge) => (edge.from === data.name ? edge.to : edge.from)
  $: schemaNeighbours = [...new Set(allSchemaEdges.map(neighbourOf))]
  $: drawnNeighbours = new Set(schemaNeighbours.slice(0, DIAGRAM_TABLES))
  $: schemaEdges = allSchemaEdges.filter((edge) => drawnNeighbours.has(neighbourOf(edge)))
  $: sigmaSchemaEdges = $fkLoadState === 'ready'
    ? getSchemaEdgesForTable(data.name, knownTables, 40)
    : []

  // Remove schema edges that duplicate a hand-written relation (same from+to pair)
  $: manualEdgePairs = new Set(data.relationsUsing.map((r) => `${r.from}|${r.to}`))
  $: schemaList = schemaOnlyJoins(allSchemaEdges, data.relationsUsing, isDocumentedFk)
  $: dedupedSchemaEdges = schemaEdges.filter((e) => !manualEdgePairs.has(`${e.from}|${e.to}`))
  $: dedupedSigmaSchemaEdges = sigmaSchemaEdges.filter((e) => !manualEdgePairs.has(`${e.from}|${e.to}`))

  // Combined edges for the graph
  $: allEdges = [...data.relationsUsing, ...dedupedSchemaEdges]
  // The diagram begins with the described joins; the schema is one click away
  let withSchema = false
  $: if (data.name) withSchema = false
  $: drawSchema = withSchema || !data.relationsUsing.length
  $: allSigmaEdges = [...data.relationsUsing, ...dedupedSigmaSchemaEdges]

  // ── M3: List | Graph tabs (Q13 verbatim: Sigma after 24, SVG fallback) ─────
  // Tabs are per-page state; the Graph tab's default is SVG when the slice is
  // small. `?graph=1` forces the Sigma tab open on load (shareable).
  //
  // URL is the single source of truth for graph/modules (grill Q12 lock):
  //  - load + popstate re-hydrate activeTab + visibleModules from the URL
  //  - clicks mutate the store, then syncGraphUrl() (shared helper) writes
  //    the URL via history.replaceState (NOT pushState — see locked decision)
  //
  // Svelte 5 legacy `$:` timing trap (2e6abc5 family): `graphOn` flushes
  // AFTER the synchronous click handler, so syncGraphUrl MUST NOT read a
  // reactive derived value synchronously — the shared helper takes explicit
  // state args; setTab waits a microtask (tick) before syncing so the
  // written URL matches the clicked tab, never its opposite.
  let activeTab = 'list' // 'list' | 'graph'
  let graphOn = false
  $: graphOn = activeTab === 'graph'

  function hydrateTab() {
    const sp = new URLSearchParams(location.search)
    activeTab = sp.get('graph') === '1' ? 'graph' : 'list'
    hydrateFromParams(sp) // visibleModules from ?modules= ([] = All)
  }

  onMount(() => {
    hydrateTab()
    window.addEventListener('popstate', onPopState)
    const stopSpy = initSpy()
    return () => {
      stopSpy()
      window.removeEventListener('popstate', onPopState)
    }
  })

  // SvelteKit reuses this component across /tables/A → /tables/B (no remount),
  // so re-hydrate from the URL whenever the table changes (acceptance #4:
  // back from B to A must restore A's graph/tab state, not just remount).
  $: if (data.name && typeof window !== 'undefined') {
    const sp = new URLSearchParams(location.search)
    // Only react to param-driven navigations where the URL actually changed
    // for THIS table; on first mount onMount() already hydrated.
    if (sp.get('graph') === '1' ? activeTab !== 'graph' : activeTab !== 'list') {
      activeTab = sp.get('graph') === '1' ? 'graph' : 'list'
    }
    hydrateFromParams(sp)
  }

  // Back/forward: URL changed under us → re-hydrate tab + module pills.
  // (replaceState doesn't fire popstate, so this fires only on real
  //  navigation — exactly what we want; no double history entries.)
  function onPopState() {
    hydrateTab()
  }

  // ── URL loop (Q12). Pager stays transient. ───────────────────────────────
  // Explicit-state sync: `graphOn`/`graphStateSnap` are $: deriveds that flush
  // AFTER the synchronous click handler, so reading them here would write the
  // OPPOSITE/stale state (the 2e6abc5 family of bug). We pass the tab we just
  // set and read the STORE directly ($graphState reads the current value
  // synchronously; writable.update applies synchronously).
  function syncUrl(nextTab) {
    syncGraphUrl({ graph: nextTab === 'graph', modules: $graphState.visibleModules })
  }
  function setTab(t) {
    if (t === activeTab) return
    activeTab = t
    syncUrl(t)
  }
  function toggleMod(m) {
    toggleModule(m) // store update is synchronous
    syncUrl(activeTab)
  }
  function allModules() {
    setAllModules() // store update is synchronous
    syncUrl(activeTab)
  }

  // Sigma neighbourhood slice: centre = current table, satellites = merged
  // structured edges (manual + schema), cap 40 rare-first (Q4).
  // Built by a plain function (not an inline IIFE) — rollup's SSR pre-parse
  // chokes on `$: x = (() => { /** @type ... */ ... })()`.
  function buildStructuredNeighbourhood(edges) {
    const out = []
    for (const e of edges) {
      if (e.from === e.to) continue
      // edges carry fields[] as 'Child.childField → Parent.parentField' strings
      for (const f of e.fields ?? []) {
        const m = f.match(/^([^.]+)\.([^\s]+) → ([^.]+)\.([^\s]+)$/)
        if (!m) continue
        out.push({ from: m[1], fromField: m[2], to: m[3], toField: m[4] })
      }
    }
    return out
  }
  $: structuredNeighbourhood = buildStructuredNeighbourhood(allSigmaEdges)

  $: sigmaSlice = structuredNeighbourhood.length > 0
    ? { nodes: [...new Set(structuredNeighbourhood.flatMap((e) => [e.from, e.to]))].slice(0, 40), mergedEdges: mergeStructuredEdges(structuredNeighbourhood, getSpecificityMap()) }
    : null

  $: sigmaNodes = sigmaSlice?.nodes ?? []
  $: sigmaEdges = sigmaSlice?.mergedEdges ?? []

  // Module pills (Q10): counts over the current Sigma slice.
  $: graphStateSnap = $graphState
  $: modCounts = countModules(sigmaNodes)
  function countModules(tables) {
    const counts = {}
    for (const t of tables) {
      const m = canonicalModule(tableDefs[t]?.module)
      counts[m ?? 'Unknown'] = (counts[m ?? 'Unknown'] ?? 0) + 1
    }
    return counts
  }

  // URL loop: `?graph=1&modules=...` on toggle (Q12). Pager stays transient.
  // NOTE: the old syncGraphUrl() here read `$: graphOn` synchronously — Svelte
  // 5 legacy `$:` flushes AFTER the sync block, so it always wrote the
  // OPPOSITE of the clicked tab. Replaced by syncUrl() + shared helper above
  // (explicit state args; see graphUrl.js). Deleted on 2026-08-27.

  // ── Section list in the rail ─────────────────────────────────────────────
  $: tocItems = [
    { id: 'keyfields', label: 'Fields', count: allFields.length },
    { id: 'usedin', label: 'Used in stages', count: data.usedIn.length },
    { id: 'relations', label: 'Relations', count: data.relationsUsing.length },
    { id: 'graph', label: 'Relation graph', count: allEdges.length },
    { id: 'schema', label: 'Foreign keys', count: schemaList.length },
    { id: 'methods', label: 'Standard methods', count: COMMON_METHODS.length },
  ].filter((item) => item.count)

  let sectionRefs = {}
  let activeSection = 'keyfields'
  let spyTicking = false
  let jumping = false // the chosen entry stays marked while the page scrolls to it

  // The active entry is the last section whose top passed a line under the top bar.
  function spy() {
    if (spyTicking || jumping) return
    spyTicking = true
    requestAnimationFrame(() => {
      spyTicking = false
      const passed = [...document.querySelectorAll('.detail-section')].filter(
        (el) => el.getBoundingClientRect().top <= 140
      )
      const atEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 2
      activeSection =
        atEnd && window.scrollY > 0
          ? tocItems.at(-1).id
          : (passed.at(-1)?.id.replace('section-', '') ?? tocItems[0]?.id)
    })
  }

  function initSpy() {
    const settle = () => (jumping = false)
    window.addEventListener('scroll', spy, { passive: true })
    window.addEventListener('scrollend', settle)
    spy()
    return () => {
      window.removeEventListener('scroll', spy)
      window.removeEventListener('scrollend', settle)
    }
  }

  async function jumpTo(sectionId) {
    sectionRefs[sectionId]?.expand()
    await tick()
    activeSection = sectionId
    jumping = 'onscrollend' in window
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document
      .getElementById(`section-${sectionId}`)
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }
  function onSigmaNodeClick(e) {
    const t = e?.table ?? e?.node ?? e
    if (t && t !== data.name && tableHref(t)) goto(tableHref(t))
  }

  // ── Split by direction ─────────────────────────────────────────────────────
  $: outgoing = data.relationsUsing.filter((r) => r.from === data.name)
  $: incoming = data.relationsUsing.filter((r) => r.to === data.name)
  $: schemaOutgoing = schemaList.filter((e) => e.directed && e.from === data.name)
  $: schemaIncoming = schemaList.filter((e) => e.directed && e.to === data.name)
  $: schemaUndirected = schemaList.filter((e) => !e.directed)

  $: mod = canonicalModule(data.def?.module)
  const moduleOfFlow = Object.fromEntries(flows.map((flow) => [flow.id, flow.module]))

  // ── Methods section state ──────────────────────────────────────────────────
  let methodSearch = ''
  let methodCategory = 'all'
  let showCommonOnly = true

  $: filteredMethods = COMMON_METHODS.filter((m) => {
    if (showCommonOnly && !m.common) return false
    if (methodCategory !== 'all' && m.category !== methodCategory) return false
    if (methodSearch) {
      const q = methodSearch.toLowerCase()
      return m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q)
    }
    return true
  })

  const categoryKeys = ['all', ...Object.keys(METHOD_CATEGORIES)]

  // ── Lean sort + pagination helpers (dependency-free) ───────────────────────
  // sortedBy: stable sort of a copy by an accessor; accessor returns a string|number.
  function sortedBy(arr, accessor, dir) {
    if (!accessor) return arr
    const c = dir === 'desc' ? -1 : 1
    return [...arr].sort((a, b) => {
      const av = String(accessor(a) ?? '').toLowerCase()
      const bv = String(accessor(b) ?? '').toLowerCase()
      if (av < bv) return -1 * c
      if (av > bv) return 1 * c
      return 0
    })
  }
  function slicePage(arr, page, pageSize) {
    const start = (page - 1) * pageSize
    return arr.slice(start, start + pageSize)
  }

  // ── Field table sort + pagination ─────────────────────────────────────────◦
  const FIELD_PAGE_SIZE = 20
  let fieldSort = { key: 'name', dir: 'asc' }
  let fieldPage = 1
  const fieldAccessors = {
    name: (f) => f.name ?? '',
    type: (f) => f.type ?? '',
    fk: (f) => f.fkTarget ?? '',
    note: (f) => f.note ?? '',
  }
  $: allFields = data.def?.fields ?? []
  $: sortedFields = sortedBy(allFields, fieldAccessors[fieldSort.key], fieldSort.dir)
  $: shownFields = slicePage(sortedFields, fieldPage, FIELD_PAGE_SIZE)
  function setFieldSort(key) {
    if (fieldSort.key === key) {
      fieldSort = { key, dir: fieldSort.dir === 'asc' ? 'desc' : 'asc' }
    } else {
      fieldSort = { key, dir: 'asc' }
    }
    fieldPage = 1
  }

  // ── Methods sort + pagination ──────────────────────────────────────────────
  const METHOD_PAGE_SIZE = 20
  let methodSort = { key: 'name', dir: 'asc' }
  let methodPage = 1
  const methodAccessors = {
    name: (m) => m.name ?? '',
    category: (m) => METHOD_CATEGORIES[m.category].label ?? '',
    signature: (m) => m.signature ?? '',
    description: (m) => m.description ?? '',
  }
  $: sortedMethods = sortedBy(filteredMethods, methodAccessors[methodSort.key], methodSort.dir)
  $: methodPage = filteredMethods && 1
  $: shownMethods = slicePage(sortedMethods, methodPage, METHOD_PAGE_SIZE)
  function setMethodSort(key) {
    if (methodSort.key === key) {
      methodSort = { key, dir: methodSort.dir === 'asc' ? 'desc' : 'asc' }
    } else {
      methodSort = { key, dir: 'asc' }
    }
    methodPage = 1
  }

  // ── Relations sort + pagination (applies to every direction group) ────────
  const REL_PAGE_SIZE = 50
  const relSorts = [
    ['from', 'From'],
    ['to', 'To'],
    ['fields', 'Join field'],
    ['stage', 'Stage'],
  ]
  let relSortKey = 'from'
  let relSortDir = 'asc'
  const relAccessors = {
    from: (r) => r.from ?? '',
    to: (r) => r.to ?? '',
    fields: (r) => (r.fields ?? []).join(' ') ?? '',
    stage: (r) => r.stageTitle ?? '',
    note: (r) => r.note ?? '',
  }
  function sortRels(rows, key, dir) { return sortedBy(rows, relAccessors[key], dir) }
  function setRelSort(key) {
    if (relSortKey === key) {
      relSortDir = relSortDir === 'asc' ? 'desc' : 'asc'
    } else {
      relSortKey = key
      relSortDir = 'asc'
    }
  }

  // Per direction-group page state + derived sorted/paged lists.
  let outgoingPage = 1
  let incomingPage = 1
  let schemaOutgoingPage = 1
  let schemaIncomingPage = 1
  let schemaUndirectedPage = 1

  // the component stays mounted from table to table
  let shownTable = ''
  $: if (data.name !== shownTable) {
    shownTable = data.name
    fieldPage = methodPage = outgoingPage = incomingPage = 1
    schemaOutgoingPage = schemaIncomingPage = schemaUndirectedPage = 1
    methodSearch = ''
    methodCategory = 'all'
    activeSection = 'keyfields'
  }
  $: sortedOutgoing = sortRels(outgoing, relSortKey, relSortDir)
  $: sortedIncoming = sortRels(incoming, relSortKey, relSortDir)
  $: sortedSchemaOutgoing = sortRels(schemaOutgoing, relSortKey, relSortDir)
  $: sortedSchemaIncoming = sortRels(schemaIncoming, relSortKey, relSortDir)
  $: shownOutgoing = slicePage(sortedOutgoing, outgoingPage, REL_PAGE_SIZE)
  $: shownIncoming = slicePage(sortedIncoming, incomingPage, REL_PAGE_SIZE)
  $: shownSchemaOutgoing = slicePage(sortedSchemaOutgoing, schemaOutgoingPage, REL_PAGE_SIZE)
  $: shownSchemaUndirected = slicePage(sortRels(schemaUndirected, relSortKey, relSortDir), schemaUndirectedPage, REL_PAGE_SIZE)
  $: shownSchemaIncoming = slicePage(sortedSchemaIncoming, schemaIncomingPage, REL_PAGE_SIZE)
</script>

<svelte:head>
  <title>{data.name} · Table Reference · FnO Navigator</title>
</svelte:head>

{#snippet sortHead(label, key, sort, setSort)}
  <th aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
    <button type="button" on:click={() => setSort(key)}>
      {label}<span aria-hidden="true">{sort.key === key ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span>
    </button>
  </th>
{/snippet}

{#snippet relationRows(title, rows, total, page, setPage)}
  <h3>{title} ({total})</h3>
  <ul class="relations">
    {#each rows as rel}
      <li>
        <p class="pair">
          <a href={tableHref(rel.from)} class:self={rel.from === data.name}>{rel.from}</a>
          {#if rel.directed === false}<span>and</span>{:else}<span aria-hidden="true">→</span><span class="sr">to</span>{/if}
          <a href={tableHref(rel.to)} class:self={rel.to === data.name}>{rel.to}</a>
        </p>
        <div>
          {#each rel.fields ?? [] as join}<code>{join}</code>{/each}
          {#if rel.note}<p>{rel.note}</p>{/if}
          {#if rel.badge}<p class="condition">{rel.badge}</p>{/if}
          {#if rel.stageId}
            <p class="from-stage">From stage <a href="/flow/{rel.flowId}/{rel.stageId}">{rel.stageTitle}</a></p>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
  <Pager {page} pageSize={REL_PAGE_SIZE} {total} onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} />
{/snippet}

<div class="with-rail">
  <div class="rail">
    <a class="back" href="/tables">← All tables</a>
    <nav aria-label="Table sections">
      {#each tocItems as item (item.id)}
        <button
          type="button"
          aria-current={activeSection === item.id ? 'location' : undefined}
          on:click={() => jumpTo(item.id)}
        >
          {item.label}
          {#if item.id !== 'graph'}<small>{item.count}</small>{/if}
        </button>
      {/each}
    </nav>
  </div>

  <div>
    <header data-module={mod}>
      {#if mod}
        <p class="line-name" title={data.def?.module}>{mod}</p>
      {:else if data.def?.module}
        <p class="mini">{data.def.module}</p>
      {/if}
      <h1 class="table-def-name mono"><CodeName name={data.name} /></h1>
      {#if data.def?.description}
        <p class="lede">{data.def.description}</p>
      {/if}
      <div class="actions">
        <a href="/find?from={data.name}" class="btn">Find a path from here</a>
        <a href="/find?to={data.name}" class="btn">Find a path to here</a>
        {#if data.def?.docsUrl}
          <a href={data.def.docsUrl} target="_blank" rel="noreferrer" class="btn">Microsoft Learn ↗</a>
        {/if}
      </div>
    </header>

    {#if data.def?.fields?.length}
      <SectionToggle bind:this={sectionRefs.keyfields} table={data.name} sectionId="keyfields" heading={`Key fields (${allFields.length})`}>
        <table>
          <thead>
            <tr>
              {@render sortHead('Field', 'name', fieldSort, setFieldSort)}
              {@render sortHead('What it holds', 'note', fieldSort, setFieldSort)}
              {@render sortHead('Points to', 'fk', fieldSort, setFieldSort)}
              {@render sortHead('Type', 'type', fieldSort, setFieldSort)}
            </tr>
          </thead>
          <tbody>
            {#each shownFields as field}
              <tr>
                <td class="mono key"><CodeName name={field.name} /></td>
                <td>{field.note}</td>
                <td class="mono target">
                  {#if field.fkTarget}<a href={tableHref(field.fkTarget)}><CodeName name={field.fkTarget} /></a>{/if}
                </td>
                <td class="mono type">{field.type}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <Pager
          page={fieldPage}
          pageSize={FIELD_PAGE_SIZE}
          total={sortedFields.length}
          onPrev={() => (fieldPage -= 1)}
          onNext={() => (fieldPage += 1)}
        />
      </SectionToggle>
    {:else}
      <p class="none">The fields of {data.name} are not documented yet.</p>
    {/if}

    {#if data.usedIn.length > 0}
      <SectionToggle bind:this={sectionRefs.usedin} table={data.name} sectionId="usedin" heading={`Used in ${data.usedIn.length} stage${data.usedIn.length !== 1 ? 's' : ''}`}>
        <ul class="stages">
          {#each data.usedIn as usage}
            <li data-module={moduleOfFlow[usage.flowId]}>
              <a href="/flow/{usage.flowId}/{usage.stageId}">
                <i class="line-dot"></i>
                <span><strong>{usage.stageTitle}</strong><small>{usage.flowTitle}</small></span>
              </a>
            </li>
          {/each}
        </ul>
      </SectionToggle>
    {/if}

    {#if outgoing.length > 0 || incoming.length > 0}
      <SectionToggle bind:this={sectionRefs.relations} table={data.name} sectionId="relations" heading={`Relations (${data.relationsUsing.length})`}>
        <p class="mini">Written down in the process stages, with the meaning of each join.</p>
        {#if data.relationsUsing.length > 1}
          <div class="sort">
            <span id="rel-sort">Sort by</span>
            <div class="seg" role="group" aria-labelledby="rel-sort">
              {#each relSorts as [key, label]}
                <button type="button" aria-pressed={relSortKey === key} on:click={() => setRelSort(key)}>
                  {label}{relSortKey === key ? (relSortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                </button>
              {/each}
            </div>
          </div>
        {/if}
        {#if outgoing.length > 0}
          {@render relationRows(`${data.name} points to`, shownOutgoing, outgoing.length, outgoingPage, (n) => (outgoingPage = n))}
        {/if}
        {#if incoming.length > 0}
          {@render relationRows(`Points to ${data.name}`, shownIncoming, incoming.length, incomingPage, (n) => (incomingPage = n))}
        {/if}
      </SectionToggle>
    {/if}

    {#if allEdges.length > 0}
      <SectionToggle bind:this={sectionRefs.graph} table={data.name} sectionId="graph" heading="Relation graph">
        <p class="mini">
          {#if drawSchema}
            With {drawnNeighbours.size < schemaNeighbours.length ? `${drawnNeighbours.size} of ` : ''}{schemaNeighbours.length} {schemaNeighbours.length === 1 ? 'table' : 'tables'} from the database schema.
          {:else}
            Only the joins that the process stages describe.
          {/if}
          {#if $fkLoadState === 'loading'}Loading the schema…{/if}
        </p>
        <div class="seg views" role="tablist" aria-label="Relation graph view">
          <button type="button" role="tab" aria-selected={activeTab === 'list' && !withSchema} on:click={() => { withSchema = false; setTab('list') }}>Diagram</button>
          {#if data.relationsUsing.length && dedupedSchemaEdges.length}
            <button type="button" role="tab" aria-selected={activeTab === 'list' && withSchema} on:click={() => { withSchema = true; setTab('list') }}>With schema joins</button>
          {/if}
          <button type="button" role="tab" aria-selected={activeTab === 'graph'} on:click={() => setTab('graph')}>3D graph</button>
        </div>

        {#if graphOn && sigmaNodes.length > 0}
          <div class="graph-wrap">
            <div class="graph-toolbar" role="toolbar" aria-label="Graph controls">
              <label>
                Module
                <select
                  value={graphStateSnap.visibleModules.length === 0 ? '' : graphStateSnap.visibleModules[0]}
                  on:change={(e) => {
                    const v = e.currentTarget.value
                    allModules()
                    if (v) toggleMod(v)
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
                <input type="checkbox" checked={graphStateSnap.showPlumbing} on:change={(e) => setShowPlumbing(e.currentTarget.checked)} />
                Show system fields
              </label>
            </div>
            <ForceGraph3D
              nodes={sigmaNodes}
              edges={sigmaEdges}
              centre={data.name}
              height={520}
              onnodeclick={onSigmaNodeClick}
            >
              <div slot="fallback">
                <p>This browser cannot show 3D. The diagram shows the same relations.</p>
              </div>
            </ForceGraph3D>
          </div>
        {:else}
          {#key data.name}<RelationGraph here tableName={data.name} relations={drawSchema ? allEdges : data.relationsUsing} />{/key}
        {/if}
      </SectionToggle>
    {/if}

    {#if schemaList.length > 0}
      <SectionToggle bind:this={sectionRefs.schema} table={data.name} sectionId="schema" heading={`Foreign keys from the database schema (${schemaList.length})`}>
        <p class="mini">
          Taken from the D365FO schema (43,616 associations across 5,587 tables) and limited to tables on this site.
          They are correct joins, but not every one matters to a process. Joins that are described above are left out.
        </p>
        {#if schemaOutgoing.length > 0}
          {@render relationRows(`${data.name} points to`, shownSchemaOutgoing, schemaOutgoing.length, schemaOutgoingPage, (n) => (schemaOutgoingPage = n))}
        {/if}
        {#if schemaIncoming.length > 0}
          {@render relationRows(`Points to ${data.name}`, shownSchemaIncoming, schemaIncoming.length, schemaIncomingPage, (n) => (schemaIncomingPage = n))}
        {/if}
        {#if schemaUndirected.length > 0}
          {@render relationRows('Joined, direction not documented', shownSchemaUndirected, schemaUndirected.length, schemaUndirectedPage, (n) => (schemaUndirectedPage = n))}
        {/if}
      </SectionToggle>
    {/if}

    <SectionToggle bind:this={sectionRefs.methods} startCollapsed table={data.name} sectionId="methods" heading="Standard methods on every table">
      <p class="mini">
        Inherited from <code>Common</code> and <code>xRecord</code>. <code>find</code>, <code>exist</code> and
        <code>findRecId</code> are a convention that nearly every table follows.
        <a href="https://learn.microsoft.com/dynamics365/fin-ops-core/dev-itpro/dev-ref/system-tables#common" target="_blank" rel="noreferrer">Microsoft Learn ↗</a>
      </p>

      <div class="method-controls">
        <input class="input" type="search" placeholder="Search methods" aria-label="Search methods" bind:value={methodSearch} />
        <select aria-label="Method category" bind:value={methodCategory}>
          {#each categoryKeys as cat}
            <option value={cat}>{cat === 'all' ? 'All categories' : METHOD_CATEGORIES[cat].label}</option>
          {/each}
        </select>
        <label><input type="checkbox" bind:checked={showCommonOnly} /> Most used only</label>
      </div>

      {#if filteredMethods.length === 0}
        <p class="none">
          No method matches.
          {#if showCommonOnly}<button type="button" class="btn" on:click={() => (showCommonOnly = false)}>Search all {COMMON_METHODS.length}</button>{/if}
        </p>
      {:else}
        <table class="methods">
          <thead>
            <tr>
              {@render sortHead('Method', 'name', methodSort, setMethodSort)}
              {@render sortHead('What it does', 'description', methodSort, setMethodSort)}
              {@render sortHead('Signature', 'signature', methodSort, setMethodSort)}
              {@render sortHead('Category', 'category', methodSort, setMethodSort)}
            </tr>
          </thead>
          <tbody>
            {#each shownMethods as method (method.name)}
              <tr>
                <td class="mono key">{method.name}</td>
                <td>{method.description}{#if method.overridable}<small>Can be overridden in an extension class</small>{/if}</td>
                <td class="mono type">{method.signature}</td>
                <td class="mini">{METHOD_CATEGORIES[method.category].label}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <Pager
          page={methodPage}
          pageSize={METHOD_PAGE_SIZE}
          total={sortedMethods.length}
          onPrev={() => (methodPage -= 1)}
          onNext={() => (methodPage += 1)}
        />
      {/if}
    </SectionToggle>
  </div>
</div>

<ScrollTop />

<style>
  small {
    display: block;
    color: var(--clr-text-muted);
    font-size: 13px;
    font-weight: 400;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .back {
    display: inline-block;
    padding: 0 10px 10px;
    color: var(--clr-text-muted);
    text-decoration: none;
  }
  .back:hover {
    color: var(--clr-text);
    text-decoration: underline;
  }
  nav {
    display: grid;
  }
  nav button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r);
    background: none;
    text-align: left;
  }
  nav button:hover {
    background: var(--clr-surface);
  }
  nav button[aria-current] {
    background: var(--clr-surface-raised);
    font-weight: 700;
  }
  nav small {
    font-variant-numeric: tabular-nums;
  }

  header {
    margin-bottom: 16px;
  }
  header .line-name {
    color: var(--mod-clr);
  }
  h1 {
    margin-top: 2px;
    font-weight: 400;
    letter-spacing: -0.03em;
  }
  header .lede {
    margin-top: 4px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
  h3 {
    margin: 16px 0 6px;
  }
  .none {
    padding: 14px 0;
    color: var(--clr-text-muted);
  }

  /* ── Field and method lists ── */
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th {
    padding: 0;
    text-align: left;
  }
  th button {
    min-height: 30px;
    padding: 0 16px 0 0;
    border: 0;
    background: none;
    color: var(--clr-text-muted);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }
  th button:hover {
    color: var(--clr-text);
  }
  th button span {
    margin-left: 5px;
  }
  td {
    padding: 6px 20px 6px 0;
    font-size: 14px;
    border-top: 1px solid var(--clr-border-subtle);
    vertical-align: top;
  }
  td.mono {
    font-size: 13px;
    line-height: 1.6;
  }
  .key {
    width: 26%;
  }
  .target {
    width: 20%;
  }
  .type {
    width: 15%;
    color: var(--clr-text-muted);
  }
  .methods .type {
    width: 30%;
  }
  td a {
    text-decoration: none;
  }
  td a:hover {
    text-decoration: underline;
  }

  .stages {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 4px 20px;
    list-style: none;
  }
  .stages a {
    display: flex;
    gap: 10px;
    padding: 5px 0;
    color: var(--clr-text);
    line-height: 1.35;
    text-decoration: none;
  }
  .stages .line-dot {
    margin-top: 4px;
  }
  .stages a:hover strong {
    text-decoration: underline;
  }
  .stages strong {
    font-weight: 600;
  }

  /* ── Relations ── */
  .sort {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-top: 10px;
    color: var(--clr-text-muted);
  }
  .relations {
    list-style: none;
  }
  .relations li {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 2px 24px;
    padding: 7px 0;
    border-top: 1px solid var(--clr-border-subtle);
  }
  .relations li > div {
    color: var(--clr-text-muted);
    font-size: 14px;
  }
  .pair {
    font-family: var(--mono);
    font-size: 13px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .pair a {
    text-decoration: none;
  }
  .pair a:hover {
    text-decoration: underline;
  }
  .pair .self {
    color: var(--clr-text-muted);
  }
  .relations code {
    display: block;
    color: var(--clr-text);
    font-size: 13px;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .condition {
    color: var(--clr-warning);
  }
  .from-stage {
    font-size: 13px;
  }

  .views {
    margin: 10px 0;
  }
  .graph-wrap {
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    overflow: hidden;
  }
  .graph-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 20px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--clr-border-subtle);
  }
  .graph-toolbar label,
  .method-controls label {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 34px;
    white-space: nowrap;
  }
  .graph-toolbar select {
    width: auto;
  }
  input[type='checkbox'] {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--clr-border-accent);
  }

  .method-controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 200px auto;
    gap: 10px 16px;
    align-items: center;
    margin: 10px 0 6px;
  }

  @media (max-width: 960px) {
    .back {
      padding: 4px 0 12px;
    }
    nav {
      display: flex;
      gap: 8px;
      margin: 0 -16px;
      padding: 2px 16px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    nav button {
      flex: none;
      min-height: 44px;
      border: 1px solid var(--clr-border);
    }
    nav button[aria-current] {
      background: none;
      font-weight: inherit;
    }
  }
  @media (max-width: 720px) {
    /* each row reads as: name and type, what it holds, where it points */
    table,
    tbody {
      display: block;
    }
    thead tr {
      display: flex;
      gap: 4px 14px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    thead {
      display: block;
    }
    th button {
      min-height: 44px;
      padding: 0;
    }
    tbody tr {
      display: grid;
      grid-template-columns: minmax(0, 1fr) fit-content(50%);
      gap: 3px 14px;
      padding: 11px 0;
      border-top: 1px solid var(--clr-border-subtle);
    }
    td,
    td.key,
    td.target {
      width: auto;
      padding: 0;
      border: 0;
      grid-column: 1 / -1;
    }
    td.key {
      grid-column: 1;
      grid-row: 1;
    }
    td.type {
      grid-column: 2;
      grid-row: 1;
      width: auto;
      font-size: 14px;
    }
    .methods td.type {
      grid-column: 1 / -1;
      grid-row: auto;
    }
    .target:empty {
      display: none;
    }
    .target a::before {
      content: '→ ';
    }
    .relations li {
      grid-template-columns: minmax(0, 1fr);
    }
    .actions .btn {
      flex: 1 1 auto;
    }
    .method-controls {
      grid-template-columns: minmax(0, 1fr);
    }
    .seg button {
      padding: 0 11px;
    }
  }
</style>
