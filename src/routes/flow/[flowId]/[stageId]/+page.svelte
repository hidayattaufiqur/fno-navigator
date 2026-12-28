<script>
  import { onMount } from 'svelte'
  import { goto, afterNavigate } from '$app/navigation'
  import { flows } from '$lib/data/flows'
  import CodeName from '$lib/components/CodeName.svelte'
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

  // The first sentence says what the step does; the rest is detail
  $: lead = stage.description.match(/^.+?[.!?](?=\s+[A-Z])/)?.[0] ?? stage.description
  $: rest = stage.description.slice(lead.length)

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
  $: optionalLabel = (item) => {
    const from = flow.edges.find((e) => e.to === item.id)?.from
    const before = flow.stages.find((s) => s.id === from)
    return before ? `Optional, after ${before.title}` : 'Optional'
  }

  $: mainStages = flow.stages.filter((s) => !s.optional)
  $: position = stage.optional ? optionalLabel(stage) : `Step ${mainStages.indexOf(stage) + 1} of ${mainStages.length}`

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

  // The diagram shows the described joins; the schema fills in only where nothing is described
  $: drawnRelations = stageRelations.length ? stageRelations : newSchemaEdges

  // The diagram starts at the most connected table
  $: graphHub = (() => {
    if (!drawnRelations.length) return null
    // @type {Record<string, number>}
    const connectionCount = {}
    for (const relation of drawnRelations) {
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
                <span>{item.title}{#if item.optional}<small>{optionalLabel(item)}</small>{/if}</span>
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
      <h1>{stage.title}</h1>
      <p class="facts"><span class="position">{position}</span>{#if stage.roles.length}<span>Done by {stage.roles.join(', ')}</span>{/if}</p>
      <p class="lede"><strong>{lead}</strong>{rest}</p>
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

    <div class="overview">
      <div class="info">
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

        {#if stage.impact && (stage.impact.creates?.length || stage.impact.doesNot?.length)}
          <section aria-labelledby="impact-title">
            <h2 id="impact-title">What it writes</h2>
            <div class="pairs">
            {#if stage.impact.creates?.length}
              <div>
              <h3>Creates rows in</h3>
              <ul class="tables">
                {#each stage.impact.creates as tableName}
                  <li class="yes"><a href={tableHref(tableName)} class="mono"><CodeName name={tableName} /></a></li>
                {/each}
              </ul>
              </div>
            {/if}
            {#if stage.impact.doesNot?.length}
              <div>
              <h3>Does not create</h3>
              <ul class="tables">
                {#each stage.impact.doesNot as tableName}
                  <li class="no"><a href={tableHref(tableName)} class="mono"><CodeName name={tableName} /></a></li>
                {/each}
              </ul>
              </div>
            {/if}
            </div>
          </section>
        {/if}

        <div class="pairs">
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

      <div class="picture">
        {#if graphHub}
          <section aria-labelledby="diagram-title">
            <h2 id="diagram-title">How the tables connect</h2>
            {#key stage}<RelationGraph tableName={graphHub} relations={drawnRelations} />{/key}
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
    </div>

    {#if stageRelations.length || newSchemaEdges.length}
      <section class="section" aria-labelledby="relations-title">
        <h2 id="relations-title">The joins, field by field</h2>
        <p class="mini">
          {stageRelations.length} documented {stageRelations.length === 1 ? 'relation' : 'relations'}{#if moreJoins.length}, {moreJoins.length} more from the public foreign key data{/if}.
        </p>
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

  /* ── The line ── */
  .stop {
    flex: none;
    width: 18px;
    height: 18px;
    border: 4px solid var(--line);
    border-radius: 50%;
    background: var(--clr-bg);
  }
  .stop.optional {
    width: 12px;
    height: 12px;
    margin: 3px;
    border-width: 3px;
    border-color: var(--line-dim);
    box-shadow: 0 0 0 4px var(--clr-bg);
  }
  .process {
    display: block;
    margin-bottom: 14px;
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
    top: 14px;
    bottom: -14px;
    left: 7px;
    width: 4px;
    background: var(--line);
  }
  .line a {
    position: relative;
    display: flex;
    gap: 11px;
    padding: 6px 6px 6px 0;
    color: var(--clr-text);
    font-size: 14px;
    line-height: 1.3;
    text-decoration: none;
  }
  .line .optional a,
  .line .optional small {
    color: var(--clr-text-faint);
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
    margin-top: 16px;
  }

  /* ── Head ── */
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 16px;
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    color: var(--clr-text-muted);
    font-size: 14px;
  }
  header .lede {
    width: 100%;
    max-width: 96ch;
    margin-top: 4px;
    color: var(--clr-text);
    font-size: 16px;
  }
  header .lede strong {
    display: block;
    margin-bottom: 2px;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.35;
  }

  .sign {
    display: flex;
    gap: 4px 20px;
    align-items: baseline;
    margin-top: 12px;
    padding: 8px 16px;
    border-left: 6px solid var(--line);
    border-radius: 4px;
    background: var(--sign-bg);
    color: var(--sign-text);
  }
  .sign h2 {
    flex: none;
    color: var(--sign-muted);
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0;
  }
  .sign ul {
    display: grid;
    gap: 2px;
    list-style: none;
  }
  .sign li {
    display: flex;
    flex-wrap: wrap;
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
    margin: 0 7px;
    color: var(--sign-muted);
  }

  /* ── The answers and the picture, side by side ── */
  .overview {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 5fr);
    gap: 20px 24px;
    align-items: start;
    margin-top: 16px;
  }
  .overview h2 {
    font-size: 15px;
  }
  .info,
  .picture {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .picture h2 {
    margin-bottom: 6px;
  }
  .pitfalls {
    padding: 12px 14px 6px;
    border: 1px solid var(--clr-warning-border);
    border-radius: 8px;
    background: var(--clr-warning-bg);
  }
  .pitfalls ul {
    margin-top: 2px;
    list-style: none;
  }
  .pitfalls li {
    position: relative;
    padding: 6px 0 6px 18px;
    font-size: 14px;
    line-height: 1.42;
    overflow-wrap: anywhere;
  }
  .pitfalls li + li {
    border-top: 1px solid var(--clr-warning-border);
  }
  .pitfalls li::before {
    content: '';
    position: absolute;
    top: 13px;
    left: 1px;
    width: 7px;
    height: 7px;
    background: var(--clr-warning);
    rotate: 45deg;
  }
  /* the one a search result points to */
  .pitfalls li:target {
    margin: 0 -8px;
    padding-left: 26px;
    padding-right: 8px;
    border-radius: var(--r);
    background: var(--clr-bg);
    box-shadow: 0 0 0 2px var(--clr-warning);
  }
  .pitfalls li:target::before {
    left: 9px;
  }
  .pairs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 14px 20px;
    align-items: start;
  }
  .pairs h3 {
    margin: 2px 0;
    color: var(--clr-text-muted);
    font-size: 13px;
  }
  .tables {
    list-style: none;
  }
  .tables li {
    position: relative;
    padding: 1px 0 1px 16px;
    overflow-wrap: anywhere;
  }
  .tables li::before {
    position: absolute;
    left: 1px;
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
    font-size: 13px;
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
    gap: 2px;
    margin-top: 2px;
    padding-left: 16px;
    color: var(--clr-text-muted);
    font-size: 14px;
    line-height: 1.42;
  }

  /* ── Relations ── */
  .relations {
    margin-top: 8px;
    list-style: none;
  }
  .relations li {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 2px 24px;
    padding: 8px 0;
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
  summary {
    margin-top: 8px;
    padding: 7px 0;
    font-weight: 600;
    cursor: pointer;
  }

  .steps {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-top: 32px;
  }
  .steps a {
    padding: 9px 14px;
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    color: var(--clr-text);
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

  @media (max-width: 1240px) {
    .overview {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 960px) {
    /* the rail above already names the step */
    .position {
      display: none;
    }
    .process {
      margin-bottom: 10px;
    }
    .process .field-label {
      display: none;
    }
    .line-toggle {
      display: flex;
      align-items: center;
      gap: 14px;
      width: 100%;
      padding: 8px 14px;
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
      padding: 12px 14px 4px;
    }
    .line.open {
      display: block;
    }
    .line a {
      padding-block: 12px;
      font-size: 16px;
    }
    .line li:not(:last-child)::before {
      top: 20px;
      bottom: -20px;
    }
  }
  @media (max-width: 720px) {
    .sign {
      display: block;
      padding: 10px 14px 12px;
    }
    .pitfalls li,
    .plain {
      font-size: 15px;
    }
    .pitfalls li::before {
      top: 14px;
    }
    .tables li {
      padding-block: 0;
    }
    .tables li::before {
      top: 11px;
    }
    .tables a {
      display: block;
      padding: 12px 0;
      font-size: 14px;
    }
    .relations li {
      grid-template-columns: minmax(0, 1fr);
    }
    summary {
      padding: 11px 0;
    }
  }
</style>
