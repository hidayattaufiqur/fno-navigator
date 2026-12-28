<script>
  import { flows, allTableNames } from '$lib/data/flows'
  import SiteSearch from '$lib/components/SiteSearch.svelte'

  const stageCount = flows.reduce((sum, flow) => sum + flow.stages.length, 0)

  function steps(flow) {
    const optional = flow.stages.filter((stage) => stage.optional).length
    const main = flow.stages.length - optional
    return `${main} step${main !== 1 ? 's' : ''}${optional ? `, ${optional} optional` : ''}`
  }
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

<section aria-labelledby="processes-title">
  <h2 id="processes-title">Processes <span>{flows.length} processes, {stageCount} stages</span></h2>
  <ul class="cards">
    {#each flows as flow}
      <li data-module={flow.module}>
        <a href="/flow/{flow.id}/{flow.stages[0].id}">
          <span class="module">{flow.module}</span>
          <strong>{flow.title}</strong>
          <span class="summary">{flow.summary}</span>
          <span class="steps">{steps(flow)}</span>
        </a>
      </li>
    {/each}
  </ul>
</section>

<section aria-labelledby="tools-title">
  <h2 id="tools-title">Tables</h2>
  <ul class="cards tools">
    <li>
      <a href="/tables">
        <strong>Look up a table</strong>
        <span class="summary">Fields, relations and the stages that use it, for {allTableNames.length} tables.</span>
      </a>
    </li>
    <li>
      <a href="/find">
        <strong>Find a path between two tables</strong>
        <span class="summary">See which joins connect them, field by field, and copy the X++.</span>
      </a>
    </li>
  </ul>
</section>

<style>
  header {
    max-width: 760px;
    margin: 14px 0 30px;
  }
  .lede {
    margin: 6px 0 16px;
  }
  section + section {
    margin-top: 26px;
  }
  h2 {
    margin-bottom: 10px;
  }
  h2 span {
    margin-left: 8px;
    color: var(--clr-text-muted);
    font-size: 13px;
    font-weight: 400;
    letter-spacing: 0;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
    list-style: none;
  }
  .cards.tools {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .cards a {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    height: 100%;
    padding: 14px 16px;
    border: 1px solid var(--clr-border-subtle);
    border-top: 3px solid var(--line, var(--clr-border));
    border-radius: 8px;
    background: var(--clr-surface);
    color: var(--clr-text);
    text-decoration: none;
    transition: background 0.12s, border-color 0.12s;
  }
  .cards a:hover {
    border-color: var(--line, var(--clr-text-muted));
    background: var(--clr-surface-raised);
  }
  .module {
    margin-bottom: 8px;
    padding: 0 8px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--line) 16%, var(--clr-bg));
    color: var(--mod-clr);
    font-size: 13px;
    font-weight: 600;
    line-height: 22px;
  }
  strong {
    font-size: 17px;
    line-height: 1.3;
  }
  .summary {
    margin-top: 4px;
    color: var(--clr-text-muted);
    font-size: 14px;
    line-height: 1.45;
  }
  .steps {
    margin-top: auto;
    padding-top: 12px;
    color: var(--clr-text-muted);
    font-size: 13px;
  }

  @media (max-width: 1180px) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 720px) {
    header {
      margin: 0 0 24px;
    }
    .cards,
    .cards.tools {
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }
  }
</style>
