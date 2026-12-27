<script>
  import { onMount, tick } from 'svelte'
  import RelationGraph from '$lib/components/RelationGraph.svelte'
  import { fkLoadState, loadFkMap, getFkEdgesBetween } from '$lib/stores/fkMap'
  import { tableHref } from '$lib/tablePages'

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
  $: currentIndex = navStages.findIndex((stageItem) => stageItem.id === stage.id)

  // Array order puts branches next to unrelated stages (returns|payment,
  // payment|collections). Only flow.edges knows which pairs are real steps.
  $: edgeSet = new Set((flow.edges ?? []).map((e) => `${e.from}>${e.to}`))

  let pipelineEl
  $: if (pipelineEl && stage && filteredStages) centreActiveStage(pipelineEl)
  async function centreActiveStage(strip) {
    await tick()
    const active = strip.querySelector('[aria-current="page"]')
    if (!active) return
    const offset = active.getBoundingClientRect().left - strip.getBoundingClientRect().left
    strip.scrollLeft += offset - (strip.clientWidth - active.clientWidth) / 2
  }

  // ── Stage relation graph ────────────────────────────────────────────────────

  $: stageRelations = stage.relations ?? []

  // Auto-detect FK connections between tables listed in this stage
  onMount(() => { loadFkMap() })
  $: schemaStageEdges = $fkLoadState === 'ready' ? getFkEdgesBetween(stage.tables) : []

  // Remove schema edges that duplicate hand-written relations
  $: manualStagePairs = new Set(stageRelations.map((r) => `${r.from}|${r.to}`))
  $: newSchemaEdges = schemaStageEdges.filter((e) => !manualStagePairs.has(`${e.from}|${e.to}`))

  // Combined for graph: manual relations take visual precedence
  $: allStageEdges = [...stageRelations, ...newSchemaEdges]

  // Pick most-connected table as graph hub (prefer manual-relation tables)
  $: graphHub = (() => {
    if (!allStageEdges.length) return null
    // @type {Record<string, number>}
    const connectionCount = {}
    for (const relation of allStageEdges) {
      connectionCount[relation.from] = (connectionCount[relation.from] ?? 0) + 1
      connectionCount[relation.to] = (connectionCount[relation.to] ?? 0) + 1
    }
    return Object.entries(connectionCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  })()
</script>

<svelte:head>
  <title>{flow.title} — {stage.title} · FnO Navigator</title>
</svelte:head>

<header class="flow-header" data-module={flow.module}>
  <div class="flow-header-main">
    <div class="flow-meta">
      <span class="module-badge" data-module={flow.module}>{flow.module}</span>
      <span class="eyebrow">{flow.title}</span>
    </div>
    <h2 class="stage-heading">
      {stage.title}
      {#if stage.optional}<span class="optional-badge" title="Optional branch — not on the happy path">optional</span>{/if}
    </h2>
    <p class="lede">{stage.description}</p>
    <div class="chips">
      {#each stage.roles as role}
        <span class="chip" title="Business role">{role}</span>
      {/each}
    </div>
  </div>
  <div class="controls">
    <label>
      Filter by role
      <select bind:value={roleFilter}>
        {#each flowRoles as role}
          <option value={role}>{role}</option>
        {/each}
      </select>
    </label>
    {#if currentIndex > 0}
      <a
        href="/flow/{flow.id}/{navStages[currentIndex - 1].id}"
        class="step-nav-btn"
        aria-label="Previous stage"
      >← Prev</a>
    {/if}
    {#if currentIndex < navStages.length - 1}
      <a
        href="/flow/{flow.id}/{navStages[currentIndex + 1].id}"
        class="step-nav-btn"
        aria-label="Next stage"
      >Next →</a>
    {/if}
  </div>
</header>

<nav class="stage-pipeline" aria-label="Flow stages" bind:this={pipelineEl}>
  {#if filteredStages.length === 0}
    <div class="mini">No stages match this role.</div>
  {:else}
    {#each filteredStages as stageItem, i}
      {@const nextStage = filteredStages[i + 1]}
      {@const linked = nextStage ? edgeSet.has(`${stageItem.id}>${nextStage.id}`) : false}
      <div class="pipeline-step">
        <a
          href="/flow/{flow.id}/{stageItem.id}"
          class="pipeline-node"
          class:active={stage.id === stageItem.id}
          aria-current={stage.id === stageItem.id ? 'page' : undefined}
          title="{stageItem.title}"
        >
          <span class="step-num">
            {stageItem.optional ? 'Optional' : `Step ${filteredStages.slice(0, i + 1).filter((x) => !x.optional).length}`}
          </span>
          <span class="step-title">{stageItem.title}</span>
          <span class="pill" style="font-size:10px;padding:2px 6px;">{stageItem.roles.join(', ')}</span>
        </a>
        <div
          class="pipeline-arrow"
          class:hidden={!nextStage}
          class:branch={linked && nextStage.optional}
          class:gap={nextStage && !linked}
          aria-hidden="true"
        >{!nextStage ? '' : linked ? (nextStage.optional ? '↳' : '→') : '·'}</div>
      </div>
    {/each}
  {/if}
</nav>

<div class="stage-content">
  <!-- ── Right: Process context ── -->
  <aside class="stage-aside">
    <div class="aside-card">
      <div class="card-label">D365FO Navigation</div>
      {#if stage.menuPaths.length}
        <ul>
          {#each stage.menuPaths as menuPath}
            <li class="mini">{menuPath}</li>
          {/each}
        </ul>
      {:else}
        <p class="mini" style="margin-top:6px;">—</p>
      {/if}
    </div>

    {#if stage.prerequisites.length}
      <div class="aside-card">
        <div class="card-label">Prerequisites</div>
        <ul>
          {#each stage.prerequisites as prerequisite}
            <li class="mini">{prerequisite}</li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if stage.pitfalls.length}
      <div class="aside-card aside-pitfalls" id="pitfalls">
        <div class="card-label">⚠ Common Pitfalls</div>
        <ul>
          {#each stage.pitfalls as pitfall}
            <li class="mini">{pitfall}</li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if stage.impact && (stage.impact.creates?.length || stage.impact.doesNot?.length)}
      <div class="aside-card aside-impact">
        <div class="card-label">Posting Impact</div>
        {#if stage.impact.creates?.length}
          <div class="impact-row">
            <span class="impact-key impact-creates">Creates</span>
            <ul>
              {#each stage.impact.creates as tableName}
                <li class="mini"><a href={tableHref(tableName)} class="impact-table">{tableName}</a></li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if stage.impact.doesNot?.length}
          <div class="impact-row">
            <span class="impact-key impact-doesnot">Does not create</span>
            <ul>
              {#each stage.impact.doesNot as tableName}
                <li class="mini"><a href={tableHref(tableName)} class="impact-table">{tableName}</a></li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    {/if}

    {#if stage.docs.length}
      <div class="aside-card">
        <div class="card-label">Learn More</div>
        <ul>
          {#each stage.docs as docLink}
            <li>
              <a href={docLink.url} target="_blank" rel="noreferrer" class="mini">{docLink.title} ↗</a>
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if stage.approvals?.length}
      <div class="aside-card">
        <div class="card-label">Approvals</div>
        <ul>
          {#each stage.approvals as approval}
            <li class="mini">{approval}</li>
          {/each}
        </ul>
      </div>
    {/if}
  </aside>

  <!-- ── Left: Technical reference ── -->
  <div class="stage-main">
    {#if stageRelations.length || newSchemaEdges.length}
      <section class="stage-section">
        <h4 class="section-label">
          Table Relations
          {#if newSchemaEdges.length}
            <span class="schema-count">{stageRelations.length} documented + {newSchemaEdges.length} schema FK</span>
          {/if}
        </h4>
        {#if graphHub}
          <div style="margin-bottom: 14px;">
            <RelationGraph tableName={graphHub} relations={allStageEdges} />
          </div>
        {/if}

        {#if stageRelations.length}
          <div class="rel-card-list">
            {#each stageRelations as rel}
              <div class="rel-card">
                <div class="rel-card-header">
                  <a href={tableHref(rel.from)} class="rel-table">{rel.from}</a>
                  <span class="rel-dir">→</span>
                  <a href={tableHref(rel.to)} class="rel-table">{rel.to}</a>
                </div>
                {#if rel.fields?.length}
                  <div class="rel-fields-row">
                    {#each rel.fields as fieldLabel}
                      <code class="rel-field">{fieldLabel}</code>
                    {/each}
                  </div>
                {/if}
                {#if rel.badge}
                  <p class="rel-badge">{rel.badge}</p>
                {/if}
                {#if rel.note}
                  <p class="rel-note">{rel.note}</p>
                {/if}
              </div>
            {/each}
          </div>
        {/if}

        {#if newSchemaEdges.length}
          <details class="schema-fk-section">
            <summary class="schema-fk-label">{newSchemaEdges.length} more links auto-detected from FK schema</summary>
            <div class="rel-card-list">
              {#each newSchemaEdges as rel}
                <div class="rel-card schema-rel-card">
                  <div class="rel-card-header">
                    <a href={tableHref(rel.from)} class="rel-table">{rel.from}</a>
                    <span class="rel-dir">→</span>
                    <a href={tableHref(rel.to)} class="rel-table">{rel.to}</a>
                  </div>
                  {#if rel.fields?.length}
                    <div class="rel-fields-row">
                      <code class="rel-field">{rel.fields[0]}</code>
                    </div>
                  {/if}
                  {#if rel.badge}
                    <p class="rel-badge">{rel.badge}</p>
                  {/if}
                </div>
              {/each}
            </div>
          </details>
        {/if}
      </section>
    {/if}

    <section class="stage-section">
      <h4 class="section-label">Tables &amp; Entities</h4>
      {#if stage.tables.length}
        <div class="table-chips">
          {#each stage.tables as tableName}
            <a href={tableHref(tableName)} class="table-chip">{tableName}</a>
          {/each}
        </div>
      {:else}
        <p class="mini">None documented yet.</p>
      {/if}
    </section>

    {#if !stageRelations.length && !newSchemaEdges.length && $fkLoadState !== 'loading'}
      <div class="empty" style="font-size:13px; padding: 12px 0;">
        No table relations mapped yet for this stage.
      </div>
    {/if}
  </div>
</div>

<style>
  /* clears the fixed top bar on phones when a search result jumps here */
  .aside-pitfalls { scroll-margin-top: 80px; }

  .impact-row {
    margin-bottom: 10px;
  }
  .impact-row:last-child {
    margin-bottom: 0;
  }
  .impact-row ul {
    margin: 4px 0 0;
    padding-left: 16px;
  }
  .impact-key {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .impact-creates {
    color: var(--clr-green);
  }
  .impact-doesnot {
    color: var(--clr-text-faint);
  }
  .impact-table {
    font-family: 'Cascadia Code', 'Fira Code', 'Consolas', monospace;
    overflow-wrap: anywhere;
  }

  .schema-count {
    font-size: 11px;
    font-weight: 400;
    color: var(--clr-text-faint);
    margin-left: 8px;
    vertical-align: middle;
  }

  .schema-fk-section {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid var(--clr-border-subtle);
  }

  .schema-fk-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--clr-text-muted);
    min-height: 32px;
    line-height: 32px;
    cursor: pointer;
  }
  .schema-fk-label:hover {
    color: var(--clr-text);
  }
  @media (max-width: 900px) {
    .schema-fk-label {
      min-height: 44px;
      line-height: 44px;
    }
  }

  .schema-rel-card {
    opacity: 0.6;
    border-style: dashed;
  }

  .schema-rel-card:hover {
    opacity: 1;
  }
  .step-nav-btn {
    font-size: 12px;
    color: var(--clr-text-muted);
    text-decoration: none;
    padding: 6px 10px;
    border: 1px solid var(--clr-border-subtle);
    border-radius: var(--r-sm, 6px);
    transition: all 0.15s;
  }
  .step-nav-btn:hover {
    border-color: var(--clr-border-accent);
    color: var(--clr-text);
  }
</style>
