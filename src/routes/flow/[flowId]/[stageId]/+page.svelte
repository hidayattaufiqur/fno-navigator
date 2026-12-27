<script>
  import { onMount } from 'svelte'
  import { goto, afterNavigate } from '$app/navigation'
  import { flows } from '$lib/data/flows'
  import RelationGraph from '$lib/components/RelationGraph.svelte'
  import { fkLoadState, loadFkMap, getFkEdgesBetween } from '$lib/stores/fkMap'
  import { tableHref } from '$lib/tablePages'
  import { schemaOnlyJoins } from '$lib/graph/joinEdges'
  import { isDocumentedFk } from '$lib/graph/documentedFk'

  // @type {import('./$types').PageData}
  export let data

  let roleFilter = 'All'

  $: flow = data.flow
  $: stage = data.stage

  // Only reset role filter when navigating to a *different* flow
  let activeFlowId = ''
  $: {
    if (flow && flow.id !== activeFlowId) {
      roleFilter = 'All'
      activeFlowId = flow.id
    }
  }

  $: flowRoles = ['All', ...new Set(flow.stages.flatMap((stage) => stage.roles))]

  $: filteredStages =
    roleFilter === 'All'
      ? flow.stages
      : flow.stages.filter((stage) => stage.roles.includes(roleFilter))

  // Prev/Next follows the happy path: optional branches are skipped unless you
  // are standing on one, so the buttons never imply a return or a dunning run
  // happens on every sale.
  $: navStages = stage.optional ? filteredStages : filteredStages.filter((s) => !s.optional)
  $: here = flow.stages.indexOf(stage)
  $: previous = navStages.filter((s) => flow.stages.indexOf(s) < here).at(-1)
  $: next = navStages.find((s) => flow.stages.indexOf(s) > here)

  // the list order puts a branch next to stages it does not follow; flow.edges knows
  $: branchOf = Object.fromEntries(
    flow.stages.filter((s) => s.optional).map((s) => {
      const from = flow.edges.find((e) => e.to === s.id)?.from
      return [s.id, flow.stages.find((x) => x.id === from)?.title]
    }),
  )

  $: mainStages = flow.stages.filter((s) => !s.optional)
  $: position = stage.optional ? `Optional, after ${branchOf[stage.id]}` : `Step ${mainStages.indexOf(stage) + 1} of ${mainStages.length}`

  // phones show the line of stages only when asked
  let lineOpen = false
  afterNavigate(() => { lineOpen = false })

  // ── Stage relation graph ────────────────────────────────────────────────────

  $: stageRelations = stage.relations ?? []

  // Auto-detect FK connections between tables listed in this stage
  onMount(() => { loadFkMap() })
  $: schemaStageEdges = $fkLoadState === 'ready' ? getFkEdgesBetween(stage.tables) : []

  // Remove schema edges that duplicate hand-written relations
  $: manualStagePairs = new Set(stageRelations.map((r) => `${r.from}|${r.to}`))
  $: newSchemaEdges = schemaStageEdges.filter((e) => !manualStagePairs.has(`${e.from}|${e.to}`))

  $: moreJoins = schemaOnlyJoins(schemaStageEdges, stageRelations, isDocumentedFk)

  // Combined for graph: manual relations take visual precedence
  $: allStageEdges = [...stageRelations, ...newSchemaEdges]

  // The most connected table is the hub; documented relations decide when there are any
  $: graphHub = (() => {
    if (!allStageEdges.length) return null
    // @type {Record<string, number>}
    const connectionCount = {}
    for (const relation of stageRelations.length ? stageRelations : allStageEdges) {
      connectionCount[relation.from] = (connectionCount[relation.from] ?? 0) + 1
      connectionCount[relation.to] = (connectionCount[relation.to] ?? 0) + 1
    }
    return Object.entries(connectionCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  })()
</script>

<svelte:head>
  <title>{flow.title} — {stage.title} · FnO Navigator</title>
</svelte:head>

<div class="with-rail" data-module={flow.module}>
  <aside class="rail">
    <label class="process">
      <span class="field-label">Process</span>
      <select value={flow.id} on:change={(e) => goto(`/flow/${e.currentTarget.value}`)}>
        {#each flows as option}
          <option value={option.id}>{option.title}</option>
        {/each}
      </select>
    </label>

    <button type="button" class="line-toggle" aria-expanded={lineOpen} aria-controls="stage-line" on:click={() => (lineOpen = !lineOpen)}>
      <i class="stop" class:optional={stage.optional}></i>
      <span><small>{position}</small>{stage.title}</span>
      <span class="chevron" aria-hidden="true">{lineOpen ? '▴' : '▾'}</span>
    </button>

    <nav id="stage-line" class="line" class:open={lineOpen} aria-label="Stages of {flow.title}">
      {#if filteredStages.length === 0}
        <p class="mini">No stages match this role.</p>
      {:else}
        <ol>
          {#each filteredStages as item (item.id)}
            <li class:optional={item.optional}>
              <a href="/flow/{flow.id}/{item.id}" aria-current={item.id === stage.id ? 'page' : undefined}>
                <i class="stop" class:optional={item.optional}></i>
                <span>{item.title}{#if item.optional}<small>Optional, after {branchOf[item.id]}</small>{/if}</span>
              </a>
            </li>
          {/each}
        </ol>
      {/if}
      {#if flowRoles.length > 2}
        <label class="role">
          <span class="field-label">Show stages for</span>
          <select bind:value={roleFilter}>
            {#each flowRoles as role}
              <option value={role}>{role === 'All' ? 'Everyone' : role}</option>
            {/each}
          </select>
        </label>
      {/if}
    </nav>
  </aside>

  <div class="stage">
    <header>
      <p class="where"><span class="line-name">{flow.title}</span> <span class="position">{position}</span></p>
      <h1>{stage.title}</h1>
      <p class="lede">{stage.description}</p>
      {#if stage.roles.length}<p class="roles">Done by {stage.roles.join(', ')}</p>{/if}
    </header>

    {#if stage.menuPaths.length}
      <section class="sign" aria-labelledby="where-title">
        <h2 id="where-title">Where to find it</h2>
        <ul>
          {#each stage.menuPaths as menuPath}
            <li>
              {#each menuPath.split(' > ') as part, i}
                {#if i > 0}<span class="sep" aria-hidden="true">›</span><span class="sr"> then </span>{/if}<span class="part">{part}</span>
              {/each}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <div class="answers">
      <div class="first">
        {#if stage.pitfalls.length}
          <section class="pitfalls" id="pitfalls" aria-labelledby="pitfalls-title">
            <h2 id="pitfalls-title">What goes wrong here</h2>
            <ul>
              {#each stage.pitfalls as pitfall, i}
                <li id="pitfall-{i + 1}">{pitfall}</li>
              {/each}
            </ul>
          </section>
        {/if}

        <section aria-labelledby="tables-title">
          <h2 id="tables-title">Tables in this stage</h2>
          {#if stage.tables.length}
            <ul class="table-chips">
              {#each stage.tables as tableName}
                <li><a href={tableHref(tableName)} class="table-chip">{tableName}</a></li>
              {/each}
            </ul>
          {:else}
            <p class="mini">None documented yet.</p>
          {/if}
        </section>
      </div>

      <div class="side">
        {#if stage.impact && (stage.impact.creates?.length || stage.impact.doesNot?.length)}
          <section aria-labelledby="impact-title">
            <h2 id="impact-title">What it writes</h2>
            {#if stage.impact.creates?.length}
              <h3>Creates rows in</h3>
              <ul class="tables">
                {#each stage.impact.creates as tableName}
                  <li class="yes"><a href={tableHref(tableName)} class="mono">{tableName}</a></li>
                {/each}
              </ul>
            {/if}
            {#if stage.impact.doesNot?.length}
              <h3>Does not create</h3>
              <ul class="tables">
                {#each stage.impact.doesNot as tableName}
                  <li class="no"><a href={tableHref(tableName)} class="mono">{tableName}</a></li>
                {/each}
              </ul>
            {/if}
          </section>
        {/if}

        {#if stage.prerequisites.length}
          <section aria-labelledby="before-title">
            <h2 id="before-title">Needed first</h2>
            <ul class="plain">
              {#each stage.prerequisites as prerequisite}<li>{prerequisite}</li>{/each}
            </ul>
          </section>
        {/if}

        {#if stage.approvals?.length}
          <section aria-labelledby="approvals-title">
            <h2 id="approvals-title">Approvals</h2>
            <ul class="plain">
              {#each stage.approvals as approval}<li>{approval}</li>{/each}
            </ul>
          </section>
        {/if}

        {#if stage.docs.length}
          <section aria-labelledby="docs-title">
            <h2 id="docs-title">Microsoft Learn</h2>
            <ul class="plain">
              {#each stage.docs as docLink}
                <li><a href={docLink.url} target="_blank" rel="noreferrer">{docLink.title}</a></li>
              {/each}
            </ul>
          </section>
        {/if}
      </div>
    </div>

    {#if stageRelations.length || newSchemaEdges.length}
      <section class="section" aria-labelledby="relations-title">
        <h2 id="relations-title">How they connect</h2>
        <p class="mini">
          {stageRelations.length} documented {stageRelations.length === 1 ? 'relation' : 'relations'}{#if moreJoins.length}, {moreJoins.length} more from the public foreign key data{/if}.
        </p>
        {#if graphHub}
          <RelationGraph tableName={graphHub} relations={allStageEdges} />
        {/if}

        {#if stageRelations.length}
          <ul class="relations">
            {#each stageRelations as rel}
              <li>
                <p class="pair"><a href={tableHref(rel.from)}>{rel.from}</a> <span aria-label="to">→</span> <a href={tableHref(rel.to)}>{rel.to}</a></p>
                <div>
                  {#each rel.fields ?? [] as fieldLabel}<code>{fieldLabel}</code>{/each}
                  {#if rel.badge}<p class="condition">{rel.badge}</p>{/if}
                  {#if rel.note}<p>{rel.note}</p>{/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}

        {#if moreJoins.length}
          <details>
            <summary>{moreJoins.length} more {moreJoins.length === 1 ? 'relation' : 'relations'} from the public foreign key data</summary>
            <ul class="relations">
              {#each moreJoins as rel}
                <li>
                  <p class="pair"><a href={tableHref(rel.from)}>{rel.from}</a> {#if rel.directed}<span aria-label="to">→</span>{:else}and{/if} <a href={tableHref(rel.to)}>{rel.to}</a></p>
                  <div>
                    {#each rel.fields as fieldLabel}<code>{fieldLabel}</code>{/each}
                    {#if rel.badge}<p class="condition">{rel.badge}</p>{/if}
                  </div>
                </li>
              {/each}
            </ul>
          </details>
        {/if}
      </section>
    {:else if $fkLoadState !== 'loading'}
      <p class="mini section">No table relations mapped yet for this stage.</p>
    {/if}

    <nav class="steps" aria-label="Previous and next stage">
      {#if previous}
        <a href="/flow/{flow.id}/{previous.id}"><small>Previous</small>{previous.title}</a>
      {/if}
      {#if next}
        <a href="/flow/{flow.id}/{next.id}" class="next"><small>Next</small>{next.title}</a>
      {/if}
    </nav>
  </div>
</div>

<style>
  small {
    display: block;
    color: var(--clr-text-muted);
    font-size: 14px;
    font-weight: 400;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* ── The line ── */
  .stop {
    flex: none;
    width: 22px;
    height: 22px;
    border: 5px solid var(--line);
    border-radius: 50%;
    background: var(--clr-bg);
  }
  .stop.optional {
    width: 14px;
    height: 14px;
    margin: 4px;
    border-width: 3px;
  }
  .process {
    display: block;
    margin-bottom: 22px;
  }
  .process select {
    font-weight: 700;
  }
  .line ol {
    list-style: none;
  }
  .line li {
    position: relative;
  }
  .line li:not(:last-child)::before {
    content: '';
    position: absolute;
    top: 20px;
    bottom: -20px;
    left: 8px;
    width: 6px;
    background: var(--line);
  }
  .line a {
    position: relative;
    display: flex;
    gap: 14px;
    padding: 9px 8px 9px 0;
    color: var(--clr-text);
    line-height: 1.35;
    text-decoration: none;
  }
  .line .optional a {
    color: var(--clr-text-muted);
  }
  .line a:hover span {
    text-decoration: underline;
  }
  .line a[aria-current] {
    color: var(--clr-text);
    font-weight: 700;
  }
  .line a[aria-current] .stop {
    background: var(--clr-text);
  }
  .line-toggle {
    display: none;
  }
  .role {
    display: block;
    margin-top: 22px;
  }

  /* ── Head ── */
  .where {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-bottom: 10px;
  }
  .where .line-name {
    color: var(--mod-clr);
  }
  .position,
  .roles {
    color: var(--clr-text-muted);
  }
  header .lede {
    margin-top: 12px;
  }
  .roles {
    margin-top: 10px;
  }

  .sign {
    margin-top: 28px;
    padding: 18px 24px 20px;
    border-left: 8px solid var(--line);
    border-radius: 4px;
    background: var(--sign-bg);
    color: var(--sign-text);
  }
  .sign h2 {
    margin-bottom: 8px;
    color: var(--sign-muted);
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0;
  }
  .sign ul {
    display: grid;
    gap: 6px;
    list-style: none;
  }
  .sign li {
    display: flex;
    flex-wrap: wrap;
    font-size: 18px;
    line-height: 1.4;
  }
  .part {
    color: var(--sign-muted);
  }
  .part:last-child {
    color: var(--sign-text);
    font-weight: 700;
  }
  .sep {
    margin: 0 9px;
    color: var(--sign-muted);
  }

  /* ── Answers ── */
  .answers {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 290px;
    gap: 28px 44px;
    align-items: start;
    margin-top: 28px;
  }
  .pitfalls {
    padding: 22px 24px 12px;
    border: 1px solid var(--clr-warning-border);
    border-radius: 8px;
    background: var(--clr-warning-bg);
  }
  .pitfalls ul {
    margin-top: 6px;
    list-style: none;
  }
  .pitfalls li {
    position: relative;
    padding: 12px 0 12px 26px;
    overflow-wrap: anywhere;
  }
  .pitfalls li + li {
    border-top: 1px solid var(--clr-warning-border);
  }
  .pitfalls li::before {
    content: '';
    position: absolute;
    top: 19px;
    left: 2px;
    width: 10px;
    height: 10px;
    background: var(--clr-warning);
    rotate: 45deg;
  }
  /* the one a search result points to */
  .pitfalls li:target {
    margin: 0 -14px;
    padding-left: 40px;
    padding-right: 14px;
    border-radius: var(--r);
    background: var(--clr-bg);
    box-shadow: 0 0 0 2px var(--clr-warning);
  }
  .pitfalls li:target::before {
    left: 16px;
  }
  .first {
    display: grid;
    gap: 32px;
    min-width: 0;
  }
  .first .table-chips {
    margin-top: 12px;
  }
  .side {
    display: grid;
    gap: 26px;
  }
  .side h2 {
    font-size: 18px;
  }
  .side h3 {
    margin: 10px 0 4px;
    color: var(--clr-text-muted);
    font-size: 15px;
  }
  .tables {
    list-style: none;
  }
  .tables li {
    position: relative;
    padding: 3px 0 3px 24px;
  }
  .tables li::before {
    position: absolute;
    left: 2px;
    font-weight: 700;
  }
  .yes::before {
    content: '+';
    color: var(--clr-green);
  }
  .no::before {
    content: '–';
    color: var(--clr-text-faint);
  }
  .tables a {
    font-size: 15px;
    text-decoration: none;
  }
  .tables a:hover {
    text-decoration: underline;
  }
  .no a {
    color: var(--clr-text-muted);
  }
  .plain {
    display: grid;
    gap: 6px;
    margin-top: 6px;
    padding-left: 18px;
    color: var(--clr-text-muted);
  }

  /* ── Relations ── */
  .relations {
    margin-top: 20px;
    list-style: none;
  }
  .relations li {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 4px 28px;
    padding: 14px 0;
    border-top: 1px solid var(--clr-border-subtle);
  }
  .relations li > div {
    color: var(--clr-text-muted);
  }
  .pair {
    font-family: var(--mono);
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .pair a {
    text-decoration: none;
  }
  .pair a:hover {
    text-decoration: underline;
  }
  .relations code {
    display: block;
    color: var(--clr-text);
    overflow-wrap: anywhere;
  }
  .condition {
    color: var(--clr-warning);
  }
  summary {
    min-height: 44px;
    margin-top: 16px;
    line-height: 44px;
    font-weight: 600;
    cursor: pointer;
  }

  .steps {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-top: 60px;
  }
  .steps a {
    padding: 16px 20px;
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    color: var(--clr-text);
    font-size: 18px;
    font-weight: 700;
    text-decoration: none;
  }
  .steps a:hover {
    border-color: var(--clr-text-muted);
    background: var(--clr-surface);
  }
  .steps .next {
    grid-column: 2;
    text-align: right;
  }

  @media (max-width: 1180px) {
    .answers {
      grid-template-columns: minmax(0, 1fr);
    }
    .side {
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    }
  }
  @media (max-width: 960px) {
    /* the rail above already names the process and the step */
    .where {
      display: none;
    }
    .process {
      margin-bottom: 12px;
    }
    .process .field-label {
      display: none;
    }
    .line-toggle {
      display: flex;
      align-items: center;
      gap: 14px;
      width: 100%;
      padding: 10px 14px;
      border: 1px solid var(--clr-border);
      border-radius: var(--r);
      background: none;
      font-weight: 700;
      line-height: 1.3;
      text-align: left;
    }
    .chevron {
      margin-left: auto;
    }
    .line {
      display: none;
      padding: 14px 14px 6px;
    }
    .line.open {
      display: block;
    }
    .line a {
      padding-block: 11px;
    }
    .line li:not(:last-child)::before {
      top: 22px;
      bottom: -22px;
    }
  }
  @media (max-width: 720px) {
    .sign {
      margin-top: 22px;
      padding: 14px 16px 16px;
    }
    .sign li {
      font-size: 17px;
    }
    .sep {
      margin: 0 6px;
    }
    .pitfalls {
      padding: 18px 16px 8px;
    }
    .side {
      grid-template-columns: minmax(0, 1fr);
    }
    .tables li {
      padding-block: 8px;
    }
    .relations li {
      grid-template-columns: minmax(0, 1fr);
    }
    .steps {
      gap: 10px;
    }
    .steps a {
      padding: 12px 14px;
      font-size: 16px;
    }
  }
</style>
