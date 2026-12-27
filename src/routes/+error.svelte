<script>
  import { page } from '$app/stores'
  import { missingTableIssueUrl } from '$lib/utils'
  import SiteSearch from '$lib/components/SiteSearch.svelte'

  $: errPath = $page.url.pathname
  $: missingName =
    $page.status === 404 && errPath.startsWith('/tables/') ? (errPath.split('/')[2] ?? '') : ''
  $: issueUrl =
    missingName !== ''
      ? missingTableIssueUrl(missingName, `/tables/${missingName} (${$page.url.href})`)
      : ''
</script>

<svelte:head>
  <title>{$page.status} · FnO Navigator</title>
</svelte:head>

<div class="error-page">
  <h1>{missingName ? `No page for ${missingName}` : $page.status === 404 ? 'This page does not exist' : 'Something went wrong'}</h1>
  <p class="lede">
    {#if missingName}
      The table is not in this reference yet. Check the spelling, or search for it here.
    {:else if $page.status === 404}
      The address may be old or mistyped. Search for what you need here.
    {:else}
      {$page.error?.message}
    {/if}
  </p>
  {#if $page.status === 404}
    <SiteSearch id="error-search" floating />
  {/if}
  <div class="actions">
    <a href="/" class="btn">All processes</a>
    <a href="/tables" class="btn">All tables</a>
    {#if issueUrl !== ''}
      <a class="btn" target="_blank" rel="noopener" href={issueUrl}>Report missing table</a>
    {/if}
  </div>
</div>

<style>
  .error-page {
    display: grid;
    gap: 18px;
    max-width: 720px;
    padding-top: 28px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
</style>
