<script>
  import '../app.css'
  import { onMount } from 'svelte'
  import { page } from '$app/state'
  import { afterNavigate } from '$app/navigation'
  import SiteSearch from '$lib/components/SiteSearch.svelte'

  let { children } = $props()

  const NAV = [
    { href: '/', label: 'Processes', icon: 'M4 5h12M4 10h12M4 15h12', here: (path) => path === '/' || path.startsWith('/flow') },
    { href: '/tables', label: 'Tables', icon: 'M3 4h14v12H3zM3 8.5h14M8 8.5V16', here: (path) => path.startsWith('/tables') },
    { href: '/find', label: 'Find a path', icon: 'M5 4v5a3 3 0 0 0 3 3h7m-3-3 3 3-3 3', here: (path) => path.startsWith('/find') },
  ]

  let isLight = $state(false)
  let dialog
  let search = $state()

  onMount(() => {
    isLight = document.documentElement.classList.contains('light')
    const splash = document.getElementById('splash')
    splash?.classList.add('out')
    setTimeout(() => splash?.remove(), 260)
  })

  afterNavigate(() => dialog.close())

  function toggleTheme() {
    isLight = !isLight
    document.documentElement.classList.toggle('light', isLight)
    localStorage.setItem('theme', isLight ? 'light' : 'dark')
  }

  function openSearch() {
    const onPage = document.getElementById('home-search')
    if (onPage) {
      onPage.scrollIntoView({ block: 'center' })
      onPage.focus()
      return
    }
    if (!dialog.open) dialog.showModal()
    search.focus()
  }

  function onkeydown(e) {
    const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, textarea, select, [contenteditable]')
    const ctrlK = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)
    if (!slash && !ctrlK) return
    e.preventDefault()
    openSearch()
  }
</script>

<svelte:window {onkeydown} />

{#snippet links()}
  {#each NAV as { href, label, icon, here }}
    <a {href} aria-current={here(page.url.pathname) ? 'page' : undefined}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d={icon} /></svg>
      {label}
    </a>
  {/each}
{/snippet}

<a class="skip" href="#content">Skip to content</a>

<header class="bar">
  <div class="bar-in">
    <a href="/" class="brand" aria-label="FnO Navigator, home">
      <svg viewBox="8 6 48 52" aria-hidden="true">
        <path class="crossing" d="M13 35H51" />
        <path d="M29 53V21C29 14.5 32.5 11 39 11H45" />
        <circle cx="29" cy="35" r="7.5" />
      </svg>
      FnO Navigator
    </a>
    <nav class="top-nav" aria-label="Main">{@render links()}</nav>
    <button type="button" class="open-search" onclick={openSearch} aria-label="Search">
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.75" /><path d="m13 13 4.5 4.5" /></svg>
      <span>Search</span>
      <kbd>/</kbd>
    </button>
    <button type="button" class="theme" onclick={toggleTheme} aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {#if isLight}
          <path d="M16.5 11.6A6.8 6.8 0 0 1 8.4 3.5a6.8 6.8 0 1 0 8.1 8.1Z" />
        {:else}
          <circle cx="10" cy="10" r="3.4" /><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4" />
        {/if}
      </svg>
    </button>
  </div>
</header>

<main class="page" id="content" tabindex="-1">
  {@render children()}
</main>

<nav class="bottom-nav" aria-label="Main">{@render links()}</nav>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-label="Search" onclick={(e) => { if (e.target === dialog) dialog.close() }}>
  <div class="dialog-in">
    <SiteSearch id="site-search" bind:this={search} onpick={() => dialog.close()} />
  </div>
</dialog>

<style>
  .skip {
    position: absolute;
    z-index: 100;
    left: 12px;
    top: -60px;
    padding: 10px 16px;
    border-radius: var(--r);
    background: var(--btn-bg);
    color: var(--btn-text);
  }
  .skip:focus {
    top: 10px;
  }
  main:focus {
    outline: none;
  }
  svg {
    width: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    flex: none;
  }
  .bar {
    position: sticky;
    z-index: 50;
    top: 0;
    height: var(--bar-h);
    border-bottom: 1px solid var(--clr-border-subtle);
    background: var(--clr-bg);
  }
  .bar-in {
    display: flex;
    align-items: center;
    gap: 14px;
    max-width: 1480px;
    height: 100%;
    margin: 0 auto;
    padding: 0 28px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-right: 18px;
    color: var(--clr-text);
    font-size: 17px;
    font-weight: 700;
    letter-spacing: -0.01em;
    text-decoration: none;
    white-space: nowrap;
  }
  .brand svg {
    width: 27px;
    stroke-width: 7;
  }
  .brand .crossing {
    stroke: #2f86eb;
  }
  .brand circle {
    fill: var(--clr-bg);
    stroke-width: 5;
  }
  .top-nav {
    display: flex;
    align-self: stretch;
    gap: 4px;
    margin-right: auto;
  }
  .top-nav a {
    display: flex;
    align-items: center;
    padding: 0 14px;
    border-bottom: 3px solid transparent;
    border-top: 3px solid transparent;
    color: var(--clr-text-muted);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  .top-nav svg {
    display: none;
  }
  .top-nav a:hover {
    color: var(--clr-text);
  }
  .top-nav a[aria-current] {
    border-bottom-color: var(--clr-text);
    color: var(--clr-text);
  }
  .open-search,
  .theme {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    border: 1px solid var(--clr-border);
    border-radius: var(--r);
    background: var(--clr-bg);
    color: var(--clr-text-muted);
  }
  .open-search {
    width: 260px;
    padding: 0 10px 0 12px;
  }
  .theme {
    justify-content: center;
    width: 34px;
  }
  .open-search:hover,
  .theme:hover {
    border-color: var(--clr-text-muted);
    color: var(--clr-text);
  }
  kbd {
    margin-left: auto;
    padding: 0 8px;
    border: 1px solid var(--clr-border);
    border-radius: 4px;
    font: 14px/22px var(--mono);
  }
  .bottom-nav {
    display: none;
  }

  dialog {
    width: min(720px, calc(100vw - 24px));
    max-width: none;
    max-height: none;
    margin: 10vh auto 0;
    padding: 0;
    border: 1px solid var(--clr-border);
    border-radius: 10px;
    background: var(--clr-bg);
    color: var(--clr-text);
    box-shadow: var(--shadow);
  }
  dialog::backdrop {
    background: rgba(8, 10, 12, 0.6);
  }
  .dialog-in {
    padding: 14px;
  }
  dialog :global(.results) {
    max-height: calc(76vh - 100px);
  }

  @media (max-width: 720px) {
    .bar-in {
      gap: 10px;
      padding: 0 12px 0 16px;
    }
    .brand {
      margin-right: auto;
    }
    .top-nav,
    .open-search span,
    kbd {
      display: none;
    }
    .open-search,
    .theme {
      justify-content: center;
      width: 44px;
      height: 44px;
      padding: 0;
    }
    .bottom-nav {
      position: fixed;
      z-index: 50;
      inset: auto 0 0;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      padding-bottom: env(safe-area-inset-bottom, 0);
      border-top: 1px solid var(--clr-border-subtle);
      background: var(--clr-bg);
    }
    .bottom-nav a {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      padding: 9px 0 8px;
      border-top: 3px solid transparent;
      color: var(--clr-text-muted);
      font-size: 13px;
      font-weight: 600;
      line-height: 1.2;
      text-decoration: none;
    }
    .bottom-nav a[aria-current] {
      border-top-color: var(--clr-text);
      color: var(--clr-text);
    }
    dialog {
      margin-top: 8px;
    }
    .dialog-in {
      padding: 10px;
    }
  }
</style>
