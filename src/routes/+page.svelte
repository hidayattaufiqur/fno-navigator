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
  <h1>Find your way in D365 Finance &amp; Operations</h1>
  <p class="lede">See where a process step lives, what it posts, what goes wrong, and which tables are behind it.</p>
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
        <h3><a href="/flow/{flow.id}/{flow.stages[0].id}">{flow.title}</a></h3>
        <p class="module">{flow.module}</p>
        <p class="mini">{flow.summary}</p>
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
    max-width: 800px;
    padding: 28px 0 48px;
  }
  h1 {
    font-size: clamp(32px, 4.6vw, 52px);
    line-height: 1.06;
  }
  .lede {
    margin: 16px 0 28px;
    font-size: 19px;
  }

  .map-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px 24px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--clr-border-subtle);
  }
  .key {
    display: flex;
    gap: 20px;
    color: var(--clr-text-muted);
    font-size: 14px;
  }
  .key span {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .key .stop {
    --line: var(--clr-text-muted);
    position: static;
  }

  article {
    padding: 24px 0 22px;
    border-bottom: 1px solid var(--clr-border-subtle);
  }
  h3 {
    font-size: 19px;
    font-weight: 700;
  }
  h3 a {
    color: var(--clr-text);
    text-decoration: none;
  }
  h3 a:hover {
    text-decoration: underline;
  }
  .name {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 14px;
    margin-bottom: 18px;
  }
  .module {
    color: var(--mod-clr);
    font-size: 15px;
    font-weight: 600;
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
    top: 8px;
    left: 8px;
    right: -8px;
    height: 6px;
    background: var(--line);
  }
  li a {
    position: relative;
    display: block;
    height: 100%;
    padding: 32px 14px 4px 0;
    color: var(--clr-text);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.28;
    text-decoration: none;
    overflow-wrap: break-word;
  }
  li.optional a {
    color: var(--clr-text-muted);
    font-weight: 400;
  }
  .stop {
    position: absolute;
    top: 0;
    left: 0;
    width: 22px;
    height: 22px;
    border: 5px solid var(--line);
    border-radius: 50%;
    background: var(--clr-bg);
    transition: background 0.12s;
  }
  .stop.optional {
    top: 4px;
    left: 4px;
    width: 14px;
    height: 14px;
    border-width: 3px;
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
    gap: 16px;
    margin-top: 48px;
  }
  .tools a {
    padding: 22px 24px;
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
    margin-bottom: 4px;
    font-size: 19px;
  }
  .tools span {
    color: var(--clr-text-muted);
  }

  @media (max-width: 960px) {
    header {
      padding: 12px 0 36px;
    }
    article {
      padding: 20px 0 14px;
    }
    /* swipe along the line; the cut-off stop shows there is more */
    ol {
      margin: 0 -16px;
      padding: 0 16px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    li {
      flex: 0 0 128px;
    }
    .tools {
      grid-template-columns: 1fr;
    }
  }
</style>
