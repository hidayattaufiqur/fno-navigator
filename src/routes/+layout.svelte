<script>
  import '../app.css'
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
  import { afterNavigate, goto } from '$app/navigation'
  import { flows, allTableNames, tableDefs } from '$lib/data/flows'
  import { problemSearch } from '$lib/problemSearch'
  import { tableHref } from '$lib/tablePages'

  let search = ''
  let searchInput
  const STAGE_LIMIT = 6
  const TABLE_LIMIT = 8
  const PROBLEM_LIMIT = 5
  let sidebarOpen = false
  let isLight = typeof document !== 'undefined'
    ? document.documentElement.classList.contains('light')
    : false

  onMount(() => {
    isLight = document.documentElement.classList.contains('light')
    const splash = document.getElementById('splash')
    if (splash) {
      splash.classList.add('out')
      setTimeout(() => splash.remove(), 260)
    }
  })

  function toggleTheme() {
    isLight = !isLight
    document.documentElement.classList.toggle('light', isLight)
    localStorage.setItem('theme', isLight ? 'light' : 'dark')
  }

  // Close sidebar on any navigation (back button, programmatic goto, etc.)
  afterNavigate(() => { sidebarOpen = false })

  const allStages = flows.flatMap((flow) => flow.stages.map((stage) => ({ flow, stage })))

  const findProblems = problemSearch(
    allStages.flatMap(({ flow, stage }) =>
      stage.pitfalls.map((text) => ({ text, title: stage.title, item: { flow, stage } }))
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

  function problemHref({ item }) {
    return `/flow/${item.flow.id}/${item.stage.id}#pitfalls`
  }

  function onSearchKeydown(e) {
    if (e.key === 'Escape') search = ''
    if (e.key !== 'Enter' || !firstHit) return
    e.preventDefault()
    goto(firstHit)
  }

  function onGlobalKeydown(e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return
    e.preventDefault()
    sidebarOpen = true
    searchInput?.focus()
  }

  // Close sidebar when a nav link is clicked (immediate feedback before navigation)
  function closeOnNavLink(e) {
    if (e.target.closest('a')) sidebarOpen = false
  }

  $: currentFlowId = $page.params.flowId
  $: isTablesPage = $page.url.pathname.startsWith('/tables')
  $: isFindPage = $page.url.pathname.startsWith('/find')

  $: query = search.trim().toLowerCase()
  $: stageHits = query ? findStages(query) : []
  $: tableHits = query ? findTables(query) : []
  $: problemHits = query ? findProblems(query) : []
  $: firstHit = !query
    ? null
    : filteredFlows.length
      ? `/flow/${filteredFlows[0].id}/${filteredFlows[0].stages[0].id}`
      : stageHits.length
        ? `/flow/${stageHits[0].flow.id}/${stageHits[0].stage.id}`
        : tableHits.length
          ? tableHref(tableHits[0])
          : problemHits.length
            ? problemHref(problemHits[0])
            : null

  $: filteredFlows =
    !query
      ? flows
      : flows.filter(
          (f) =>
            f.title.toLowerCase().includes(query) ||
            f.module.toLowerCase().includes(query)
        )

  // Group filtered flows by module, preserving order of first appearance
  $: groupedFlows = (() => {
    const seen = ([])
    const result = ([])
    for (const flow of filteredFlows) {
      if (!seen.includes(flow.module)) {
        seen.push(flow.module)
        result.push({ module: flow.module, flows: filteredFlows.filter((otherFlow) => otherFlow.module === flow.module) })
      }
    }
    return result
  })()

  $: tableCount = allTableNames.length
</script>

<svelte:window on:keydown={onGlobalKeydown} />

<div class="mobile-bar">
  <button class="hamburger" aria-label="Open navigation" on:click={() => (sidebarOpen = true)}>
    <span></span><span></span><span></span>
  </button>
  <span class="mobile-title">FnO Navigator</span>
  <button class="theme-toggle-mobile" on:click={toggleTheme} aria-label="Toggle theme" title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}>
    {#if isLight}☾{:else}☀{/if}
  </button>
</div>

<!-- Backdrop overlay — click to close sidebar -->
<div
  class="nav-overlay"
  class:visible={sidebarOpen}
  on:click={() => (sidebarOpen = false)}
  role="presentation"
  aria-hidden="true"
></div>

<div class="page">
  <aside class="nav" class:open={sidebarOpen} on:click={closeOnNavLink}>
    <button class="nav-close-btn" aria-label="Close navigation" on:click|stopPropagation={() => (sidebarOpen = false)}>✕</button>

    <a href="/" class="brand" aria-label="Home">
      <div class="dot"></div>
      <div>
        <div class="eyebrow">D365FO helper</div>
        <h1>FnO Navigator</h1>
      </div>
    </a>

    <div class="nav-search">
      <input
        type="text"
        placeholder="Table or problem ( / )"
        bind:value={search}
        bind:this={searchInput}
        on:keydown={onSearchKeydown}
        aria-label="Search flows, stages, menu paths, tables and problems"
      />
      {#if search}
        <button class="nav-search-clear" on:click={() => (search = '')} aria-label="Clear search">
          ✕
        </button>
      {/if}
    </div>

    <div class="flow-list">
      {#if groupedFlows.length === 0 && stageHits.length === 0 && tableHits.length === 0 && problemHits.length === 0}
        <div class="mini" style="padding: 8px 4px;">Nothing matches "{search}".</div>
      {:else}
        {#each groupedFlows as group}
          <div class="flow-group" data-module={group.module}>
            <div class="flow-group-label">{group.module}</div>
            {#each group.flows as flow}
              <a
                href="/flow/{flow.id}/{flow.stages[0].id}"
                class:selected={flow.id === currentFlowId}
                data-module={flow.module}
                aria-label="Open {flow.title}"
              >
                <span class="flow-list-dot"></span>
                <div class="flow-list-text">
                  <span>{flow.title}</span>
                  <small>{flow.summary}</small>
                </div>
              </a>
            {/each}
          </div>
        {/each}
        {#if stageHits.length}
          <div class="flow-group">
            <div class="flow-group-label">Stages</div>
            {#each stageHits.slice(0, STAGE_LIMIT) as hit}
              <a href="/flow/{hit.flow.id}/{hit.stage.id}" data-module={hit.flow.module}>
                <span class="flow-list-dot"></span>
                <div class="flow-list-text">
                  <span>{hit.stage.title}</span>
                  <small>{hit.menuPath ? hit.menuPath.split(' > ').slice(-2).join(' > ') : hit.flow.title}</small>
                </div>
              </a>
            {/each}
          </div>
        {/if}
        {#if tableHits.length}
          <div class="flow-group">
            <div class="flow-group-label">Tables</div>
            {#each tableHits.slice(0, TABLE_LIMIT) as name}
              <a href={tableHref(name)}>
                <span class="flow-list-dot"></span>
                <div class="flow-list-text">
                  <span>{name}</span>
                  <small>{tableDefs[name]?.module ?? 'Table'}</small>
                </div>
              </a>
            {/each}
            {#if tableHits.length > TABLE_LIMIT}
              <div class="mini search-more">{tableHits.length - TABLE_LIMIT} more — keep typing</div>
            {/if}
          </div>
        {/if}
        {#if problemHits.length}
          <div class="flow-group">
            <div class="flow-group-label">Problems</div>
            {#each problemHits.slice(0, PROBLEM_LIMIT) as hit}
              <a href={problemHref(hit)} data-module={hit.item.flow.module} title={hit.text}>
                <span class="flow-list-dot"></span>
                <div class="flow-list-text">
                  <span class="problem-text">{hit.text}</span>
                  <small>{hit.item.stage.title} · {hit.item.flow.title}</small>
                </div>
              </a>
            {/each}
            {#if problemHits.length > PROBLEM_LIMIT}
              <div class="mini search-more">{problemHits.length - PROBLEM_LIMIT} more — keep typing</div>
            {/if}
          </div>
        {/if}
      {/if}
    </div>

    <a href="/tables" class="nav-link" class:selected={isTablesPage && !isFindPage}>
      <span class="nav-link-icon">⬡</span>
      <span>Table Reference</span>
      <span class="nav-link-count" title="{tableCount} tables">{tableCount}</span>
    </a>

    <a href="/find" class="nav-link" class:selected={isFindPage}>
      <span class="nav-link-icon">⇢</span>
      <span>Find Table Path</span>
    </a>
  </aside>

  <main class="content">
    <slot />
  </main>
</div>

<button class="theme-toggle" on:click={toggleTheme} aria-label="Toggle theme" title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}>
  {#if isLight}☾{:else}☀{/if}
</button>

<style>
  /* Mobile-only theme toggle inside the top bar (DESIGN.md: move theme
     toggle INTO the top bar on mobile — it overlapped the TOC pills) */
  .theme-toggle-mobile { display: none; }

  .search-more { padding: 4px 8px; }
  .flow-list-text span { overflow-wrap: anywhere; }
  .flow-list-text .problem-text {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
    white-space: normal;
  }

  .nav-link-count {
    margin-left: auto;
    font-size: 11px;
    background: var(--clr-surface-raised);
    color: var(--clr-text-muted);
    padding: 1px 7px;
    border-radius: var(--r-pill, 6px);
  }

  /* Fixed top-right theme toggle (desktop only; mobile uses the top bar) */
  .theme-toggle {
    position: fixed;
    top: 14px;
    right: 16px;
    z-index: 300;
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--clr-surface);
    border: 1px solid var(--clr-border);
    border-radius: 6px;
    color: var(--clr-text-muted);
    font-size: 15px;
    cursor: pointer;
    transition: border-color 0.15s, color 0.15s;
    font-family: inherit;
    line-height: 1;
  }

  .theme-toggle:hover {
    border-color: var(--clr-border-accent);
    color: var(--clr-text);
  }

  @media (max-width: 900px) {
    .theme-toggle { display: none; }
    .theme-toggle-mobile {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      margin-left: auto;
      background: var(--clr-surface);
      border: 1px solid var(--clr-border);
      border-radius: 6px;
      color: var(--clr-text-muted);
      font-size: 16px;
      cursor: pointer;
      font-family: inherit;
      line-height: 1;
    }
    .theme-toggle-mobile:hover { color: var(--clr-text); }
  }
</style>
