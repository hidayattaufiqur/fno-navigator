<script>
  import { flows, tableDefs, allTableNames } from '$lib/data/flows'
  import { canonicalModule, missingTableIssueUrl } from '$lib/utils'
  import { tableHref } from '$lib/tablePages'
  import { page } from '$app/stores'
  import CodeName from '$lib/components/CodeName.svelte'
  import ScrollTop from '$lib/components/ScrollTop.svelte'

  // Build a lookup: tableName → [{flowId, flowTitle, stageId, stageTitle}]
  // Done inline (not via +page.js) to avoid Svelte 5 legacy-mode prop issues.
  const tableUsageIndex = (() => {
    // @type {Record<string, {flowId: string, flowTitle: string, stageId: string, stageTitle: string}[]>}
    const index = {}
    for (const flow of flows) {
      for (const stage of flow.stages) {
        for (const tableName of stage.tables) {
          if (!index[tableName]) index[tableName] = []
          index[tableName].push({ flowId: flow.id, flowTitle: flow.title, stageId: stage.id, stageTitle: stage.title })
        }
      }
    }
    return index
  })()

  let searchQuery = ''
  let moduleFilter = 'All'

  // Back from a table page returns to the same search
  export const snapshot = {
    capture: () => ({ searchQuery, moduleFilter }),
    restore: (saved) => ({ searchQuery, moduleFilter } = saved),
  }

  const moduleOf = (name) => canonicalModule(tableDefs[name]?.module)
  const moduleOptions = ['All', ...new Set(allTableNames.map(moduleOf).filter(Boolean))].sort((a, b) =>
    a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b)
  )

  /**
   * Where the query was found. Names rank first, then descriptions, then fields.
   * @param {string} tableName @param {string} queryLower
   * @returns {{ rank: number, reason: string } | null}
   */
  function matchOf(tableName, queryLower) {
    const nameLower = tableName.toLowerCase()
    if (nameLower.startsWith(queryLower)) return { rank: 0, reason: '' }
    if (nameLower.includes(queryLower)) return { rank: 1, reason: '' }
    const tableDef = tableDefs[tableName]
    if (tableDef?.description?.toLowerCase().includes(queryLower)) return { rank: 2, reason: 'description' }
    const field = tableDef?.fields?.find((f) => f.name.toLowerCase().includes(queryLower))
    if (field) return { rank: 3, reason: `field ${field.name}` }
    const noted = tableDef?.fields?.find((f) => f.note.toLowerCase().includes(queryLower))
    if (noted) return { rank: 4, reason: `note on field ${noted.name}` }
    return null
  }

  $: query = searchQuery.trim()
  $: searching = query.length >= 2
  $: found = searching
    ? allTableNames
        .map((name) => ({ name, ...matchOf(name, query.toLowerCase()) }))
        .filter((row) => row.rank !== undefined)
        .sort((a, b) => a.rank - b.rank)
    : allTableNames.map((name) => ({ name, rank: 0, reason: '' }))
  $: rows = moduleFilter === 'All' ? found : found.filter((row) => moduleOf(row.name) === moduleFilter)
  $: counts = found.reduce((sum, row) => {
    const mod = moduleOf(row.name)
    if (mod) sum[mod] = (sum[mod] ?? 0) + 1
    return sum
  }, { All: found.length })
</script>

<svelte:head>
  <title>Table Reference · FnO Navigator</title>
</svelte:head>

<header>
  <h1>Tables</h1>
  <p class="lede">What each table holds, its fields, and the process stages that use it.</p>
</header>

<div class="with-rail">
  <div class="rail">
    <p class="field-label" id="module-label">Module</p>
    <div class="modules" role="group" aria-labelledby="module-label">
      {#each moduleOptions as moduleOption}
        <button
          type="button"
          data-module={moduleOption !== 'All' ? moduleOption : undefined}
          aria-pressed={moduleFilter === moduleOption}
          on:click={() => (moduleFilter = moduleOption)}
        >
          {#if moduleOption !== 'All'}<i class="line-dot"></i>{/if}
          <span>{moduleOption}</span>
          <small>{counts[moduleOption] ?? 0}</small>
        </button>
      {/each}
    </div>
  </div>

  <div>
    <label class="field-label" for="table-search">Search by table, field or description</label>
    <input
      id="table-search"
      class="input"
      type="search"
      placeholder="Table name, field name or a word like exchange rate"
      autocomplete="off"
      spellcheck="false"
      bind:value={searchQuery}
    />

    {#if rows.length}
      <p class="count" role="status">
        {rows.length} table{rows.length !== 1 ? 's' : ''}{moduleFilter !== 'All' ? ` in ${moduleFilter}` : ''}{searching ? ` for “${query}”` : ''}
      </p>
      <ul class="rows">
        {#each rows as { name, reason } (name)}
          {@const mod = moduleOf(name)}
          {@const usages = tableUsageIndex[name] ?? []}
          <li data-module={mod}>
            <div class="name">
              <a href={tableHref(name)} class="mono"><CodeName {name} /></a>
              {#if mod}<span class="line-name" title={tableDefs[name]?.module}>{mod}</span>{/if}
            </div>
            <div>
              {#if tableDefs[name]}<p>{tableDefs[name].description}</p>{/if}
              {#if reason}<p class="mini">Found in the {reason}</p>{/if}
              {#if searching && usages.length}
                <p class="usages">
                  {#each usages as usage}
                    <a href="/flow/{usage.flowId}/{usage.stageId}">{usage.flowTitle}: {usage.stageTitle}</a>
                  {/each}
                </p>
              {/if}
            </div>
            <p class="mini use">{usages.length ? `Used in ${usages.length} stage${usages.length !== 1 ? 's' : ''}` : 'Reference only'}</p>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="empty" role="status">
        <p>No table matches “{query}”{moduleFilter !== 'All' ? ` in ${moduleFilter}` : ''}.</p>
        {#if found.length}
          <button type="button" class="btn" on:click={() => (moduleFilter = 'All')}>
            Show {found.length} in all modules
          </button>
        {/if}
      </div>
    {/if}
    <p class="report">
      <a
        target="_blank"
        rel="noopener"
        href={missingTableIssueUrl(searching ? query : '<table name>', `/tables (${$page.url.href})`)}
      >Can't find it? Report a missing table</a>
    </p>
  </div>
</div>

<ScrollTop />

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 18px;
    margin-bottom: 16px;
  }
  .modules {
    display: grid;
  }
  .modules button {
    display: flex;
    align-items: center;
    gap: 11px;
    min-height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r);
    background: none;
    text-align: left;
  }
  .modules button:first-child {
    padding-left: 33px;
  }
  .modules button:hover {
    background: var(--clr-surface);
  }
  .modules button[aria-pressed='true'] {
    background: var(--clr-surface-raised);
    font-weight: 700;
  }
  .modules small {
    margin-left: auto;
    color: var(--clr-text-muted);
    font-size: 13px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  .count {
    margin: 10px 0 6px;
    color: var(--clr-text-muted);
  }
  .rows {
    list-style: none;
  }
  .rows li {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 250px) minmax(0, 1fr) 106px;
    gap: 2px 24px;
    padding: 8px 12px;
    margin: 0 -12px;
    border-top: 1px solid var(--clr-border-subtle);
    content-visibility: auto;
    contain-intrinsic-size: auto 60px;
    font-size: 14px;
  }
  .rows li:hover {
    background: var(--clr-surface);
  }
  .name a {
    text-decoration: none;
  }
  /* the whole row opens the table */
  .name a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .name .line-name {
    display: flex;
    margin-top: 1px;
    color: var(--clr-text-muted);
    font-size: 13px;
    font-weight: 400;
  }
  .use {
    text-align: right;
  }
  .usages {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
    margin-top: 3px;
  }
  .usages a {
    position: relative;
    z-index: 1;
  }
  .empty {
    display: grid;
    justify-items: start;
    gap: 14px;
    margin-top: 12px;
    padding: 16px;
    border-radius: 8px;
    background: var(--clr-surface);
  }
  .report {
    margin-top: 22px;
  }

  @media (max-width: 960px) {
    header {
      margin-bottom: 20px;
    }
    .rail .field-label {
      display: none;
    }
    .modules {
      display: flex;
      gap: 8px;
      margin: 0 -16px;
      padding: 2px 16px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .modules button,
    .modules button:first-child {
      flex: none;
      min-height: 44px;
      padding: 0 13px;
      border: 1px solid var(--clr-border);
    }
  }
  @media (max-width: 720px) {
    .rows li {
      grid-template-columns: minmax(0, 1fr);
    }
    .name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 2px 14px;
    }
    .name .line-name {
      margin-top: 0;
    }
    .rows li {
      padding-block: 12px;
      font-size: 15px;
    }
    .use {
      text-align: left;
    }
    .usages {
      gap: 0;
      flex-direction: column;
    }
    .usages a {
      padding: 9px 0;
    }
  }
</style>
