<script>
  // Remembers per table which sections were folded or unfolded, in one key:
  //   fno:tables:collapsed:{table} → comma-separated ids ("+id" = opened by hand)
  export let table = ''
  export let sectionId = ''
  export let heading = ''
  export let startCollapsed = false

  let collapsed = startCollapsed
  $: mark = startCollapsed ? `+${sectionId}` : sectionId
  $: storageKey = `fno:tables:collapsed:${table}`

  function stored(key) {
    try {
      return (localStorage.getItem(key) ?? '').split(',').filter(Boolean)
    } catch {
      return [] // storage blocked: sections just start in their default state
    }
  }

  $: collapsed = stored(storageKey).includes(mark) !== startCollapsed

  function set(next) {
    collapsed = next
    const others = stored(storageKey).filter((id) => id !== mark)
    const ids = collapsed === startCollapsed ? others : [...others, mark]
    try {
      if (ids.length) localStorage.setItem(storageKey, ids.join(','))
      else localStorage.removeItem(storageKey)
    } catch {
      // storage blocked: the fold still works, it is just not remembered
    }
  }

  export function expand() {
    if (collapsed) set(false)
  }
</script>

<section class="detail-section" id={`section-${sectionId}`}>
  <h2>
    <button
      type="button"
      aria-expanded={!collapsed}
      aria-controls={`${sectionId}-body`}
      on:click={() => set(!collapsed)}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 5.5 8 10.5 13 5.5" /></svg>
      {heading}
    </button>
  </h2>
  {#if !collapsed}
    <div id={`${sectionId}-body`} class="section-body">
      <slot></slot>
    </div>
  {/if}
</section>

<style>
  section {
    padding: 18px 0 30px;
    border-top: 1px solid var(--clr-border-subtle);
  }
  button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    letter-spacing: inherit;
    text-align: left;
  }
  button:hover {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  svg {
    flex: none;
    fill: none;
    stroke: var(--clr-text-muted);
    stroke-width: 2;
    transition: rotate 0.15s;
  }
  button[aria-expanded='false'] svg {
    rotate: -90deg;
  }
  .section-body {
    margin-top: 10px;
  }
</style>
