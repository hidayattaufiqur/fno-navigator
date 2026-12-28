<script>
  import { flows, allTableNames } from '$lib/data/flows'
  import SiteSearch from '$lib/components/SiteSearch.svelte'

  const stageCount = flows.reduce((sum, flow) => sum + flow.stages.length, 0)
</script>

<svelte:head>
  <title>FnO Navigator</title>
  <meta name="description" content="Dynamics 365 Finance & Operations processes, the tables behind them, and how those tables connect." />
</svelte:head>

<header>
  <div>
    <h1>Find your way in D365 Finance &amp; Operations</h1>
    <p class="lede">See where a process step lives, what it posts, what goes wrong, and which tables are behind it.</p>
  </div>
  <SiteSearch id="home-search" floating />
</header>

<section class="map" aria-labelledby="map-title">
  <div class="map-head">
    <h2 id="map-title">{flows.length} processes, {stageCount} stages</h2>
    <p class="key" aria-hidden="true">
      <span><i class="stop"></i> Main step</span>
      <span><i class="stop optional"></i> Optional step</span>
    </p>
  </div>

  {#each flows as flow}
    <article data-module={flow.module}>
      <div class="name">
        <h3><a href="/flow/{flow.id}/{flow.stages[0].id}">{flow.title}</a> <span class="module">{flow.module}</span></h3>
        <p class="mini" title={flow.summary}>{flow.summary}</p>
      </div>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <ol aria-label="Stages of {flow.title}">
        {#each flow.stages as stage}
          <li class:optional={stage.optional}>
            <a href="/flow/{flow.id}/{stage.id}">
              <i class="stop" class:optional={stage.optional}></i>
              <span>{stage.title}{#if stage.optional}<span class="sr">, optional</span>{/if}</span>
            </a>
          </li>
        {/each}
      </ol>
    </article>
  {/each}
</section>

<section class="tools" aria-label="Tools">
  <a href="/tables">
    <strong>Look up a table</strong>
    <span>Fields, relations and the stages that use it, for {allTableNames.length} tables.</span>
  </a>
  <a href="/find">
    <strong>Find a path between two tables</strong>
    <span>See which joins connect them, field by field, and copy the X++.</span>
  </a>
</section>

<style>
  header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px 48px;
    align-items: start;
    margin-bottom: 26px;
  }
  .lede {
    margin-top: 6px;
  }

  .map-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px 24px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--clr-border-subtle);
  }
  .key {
    display: flex;
    gap: 18px;
    color: var(--clr-text-muted);
    font-size: 13px;
  }
  .key span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .key .stop {
    --line: var(--clr-text-muted);
    --line-dim: color-mix(in srgb, var(--clr-text-muted) 38%, var(--clr-bg));
    position: static;
  }

  article {
    display: grid;
    grid-template-columns: 290px minmax(0, 1fr);
    gap: 28px;
    padding: 12px 0 10px;
    border-bottom: 1px solid var(--clr-border-subtle);
  }
  h3 {
    font-size: 16px;
    font-weight: 700;
  }
  h3 a {
    color: var(--clr-text);
    text-decoration: none;
  }
  h3 a:hover {
    text-decoration: underline;
  }
  .module {
    margin-left: 6px;
    color: var(--mod-clr);
    font-size: 13px;
    font-weight: 600;
  }
  .name .mini {
    display: -webkit-box;
    margin-top: 2px;
    overflow: hidden;
    line-height: 1.35;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  ol {
    display: flex;
    list-style: none;
  }
  li {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
  }
  /* the line itself runs from stop to stop */
  li:not(:last-child)::before {
    content: '';
    position: absolute;
    top: 7px;
    left: 9px;
    right: -9px;
    height: 4px;
    background: var(--line);
  }
  li a {
    position: relative;
    display: block;
    height: 100%;
    padding: 23px 12px 2px 0;
    color: var(--clr-text);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.25;
    text-decoration: none;
    overflow-wrap: break-word;
  }
  li.optional a {
    color: var(--clr-text-faint);
    font-weight: 400;
  }
  .stop {
    position: absolute;
    top: 0;
    left: 0;
    width: 18px;
    height: 18px;
    border: 4px solid var(--line);
    border-radius: 50%;
    background: var(--clr-bg);
    transition: background 0.12s;
  }
  /* smaller, faded, and the line stops short of it: visible without reading */
  .stop.optional {
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    border-width: 3px;
    border-color: var(--line-dim);
    box-shadow: 0 0 0 4px var(--clr-bg);
  }
  li a:hover,
  li a:focus-visible {
    color: var(--clr-text);
    text-decoration: underline;
  }
  li a:hover .stop,
  li a:focus-visible .stop {
    background: var(--clr-text);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .tools {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-top: 24px;
  }
  .tools a {
    padding: 12px 16px;
    border-radius: 8px;
    background: var(--clr-surface);
    color: var(--clr-text);
    text-decoration: none;
  }
  .tools a:hover {
    background: var(--clr-surface-raised);
  }
  .tools strong {
    display: block;
  }
  .tools span {
    color: var(--clr-text-muted);
    font-size: 14px;
  }

  @media (max-width: 1280px) {
    article {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }
  }
  @media (max-width: 960px) {
    header,
    .tools {
      grid-template-columns: minmax(0, 1fr);
    }
    article {
      gap: 12px;
      padding: 16px 0 12px;
    }
    /* swipe along the line; the cut-off stop shows there is more */
    ol {
      margin: 0 -16px;
      padding: 0 16px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    li {
      flex: 0 0 122px;
    }
    li a {
      min-height: 60px;
    }
  }
</style>
