<script>
  import { goto } from '$app/navigation'
  import { siteSearch } from '$lib/siteSearch'

  let { id, floating = false, onpick = () => {} } = $props()

  const EXAMPLES = ['no picking work', 'negative stock', 'vendor payment', 'SalesLine']

  let text = $state('')
  let active = $state(0)
  let open = $state(false)
  let input

  let groups = $derived(siteSearch(text))
  let hits = $derived(groups.flatMap((group) => group.hits))
  let showResults = $derived(text.trim() !== '' && (open || !floating))

  export function focus() {
    input.focus()
    input.select()
  }

  function pick() {
    open = false
    text = ''
    onpick()
  }

  function onkeydown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!hits.length) return
      e.preventDefault()
      open = true
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length
      document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter' && hits[active]) {
      e.preventDefault()
      const { href } = hits[active]
      pick()
      goto(href)
    } else if (e.key === 'Escape' && text) {
      e.preventDefault()
      text = ''
    }
  }

  function tryExample(example) {
    text = example
    active = 0
    open = true
    input.focus()
  }

  const parts = (title) => {
    const at = title.toLowerCase().indexOf(text.trim().toLowerCase())
    return at < 0 ? [title, '', ''] : [title.slice(0, at), title.slice(at, at + text.trim().length), title.slice(at + text.trim().length)]
  }
</script>

<div
  class="search"
  class:floating
  role="search"
  onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) open = false }}
>
  <div class="box">
    <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.75" /><path d="m13 13 4.5 4.5" /></svg>
    <input
      {id}
      bind:this={input}
      bind:value={text}
      oninput={() => { active = 0; open = true }}
      onfocus={() => (open = true)}
      {onkeydown}
      type="text"
      role="combobox"
      placeholder="Table, stage or problem"
      aria-label="Search processes, stages, menu paths, tables and problems"
      aria-expanded={showResults && hits.length > 0}
      aria-controls="{id}-results"
      aria-activedescendant={showResults && hits.length ? `${id}-${active}` : undefined}
      autocomplete="off"
      spellcheck="false"
    />
    {#if text}
      <button type="button" class="clear" onclick={() => { text = ''; input.focus() }} aria-label="Clear search">✕</button>
    {/if}
  </div>

  {#if showResults}
    <div class="results" id="{id}-results" role="listbox" aria-label="Search results">
      {#each groups as group, g}
        {@const before = groups.slice(0, g).reduce((n, other) => n + other.hits.length, 0)}
        <div role="group" aria-label={group.label}>
          <div class="group" aria-hidden="true">{group.label}</div>
          {#each group.hits as hit, i}
            {@const n = before + i}
            {@const [start, match, rest] = parts(hit.title)}
            <a
              id="{id}-{n}"
              href={hit.href}
              class="hit"
              class:active={n === active}
              role="option"
              aria-selected={n === active}
              tabindex="-1"
              data-module={hit.module}
              onmousemove={() => (active = n)}
              onclick={pick}
            >
              <span class="line-dot" class:table={hit.mono}></span>
              <span class="hit-text">
                <span class:mono={hit.mono}>{start}<mark>{match}</mark>{rest}</span>
                <small>{hit.detail}</small>
              </span>
            </a>
          {/each}
          {#if group.more > 0}<p class="more">{group.more} more. Keep typing to narrow it down.</p>{/if}
        </div>
      {:else}
        <p class="none">Nothing matches “{text.trim()}”. Try a table name, a stage, or fewer words.</p>
      {/each}
    </div>
  {:else if !text.trim()}
    <p class="examples">
      Try
      {#each EXAMPLES as example}
        <button type="button" onclick={() => tryExample(example)}>{example}</button>
      {/each}
    </p>
  {/if}
</div>

<style>
  .search {
    position: relative;
  }
  .box {
    position: relative;
  }
  .box svg {
    position: absolute;
    left: 18px;
    top: 50%;
    width: 22px;
    translate: 0 -50%;
    fill: none;
    stroke: var(--clr-text-muted);
    stroke-width: 2;
    stroke-linecap: round;
    pointer-events: none;
  }
  input {
    width: 100%;
    height: 60px;
    padding: 0 52px 0 54px;
    border: 2px solid var(--clr-text);
    border-radius: 8px;
    background: var(--clr-bg);
    font-size: 19px;
  }
  input::placeholder {
    color: var(--clr-text-faint);
    opacity: 1;
  }
  input:focus {
    outline: 3px solid var(--clr-border-accent);
    outline-offset: 1px;
  }
  .clear {
    position: absolute;
    right: 8px;
    top: 50%;
    width: 44px;
    height: 44px;
    translate: 0 -50%;
    border: 0;
    background: none;
    color: var(--clr-text-muted);
  }
  .examples {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    margin-top: 14px;
    color: var(--clr-text-muted);
    font-size: 15px;
  }
  .examples button {
    min-height: 34px;
    padding: 0 11px;
    border: 1px solid var(--clr-border);
    border-radius: var(--r);
    background: none;
    color: var(--clr-text);
  }
  .examples button:hover {
    border-color: var(--clr-text-muted);
    background: var(--clr-surface);
  }

  .results {
    margin-top: 10px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .floating .results {
    position: absolute;
    z-index: 40;
    left: 0;
    right: 0;
    max-height: min(560px, 62vh);
    padding: 6px;
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    background: var(--clr-bg);
    box-shadow: var(--shadow);
  }
  .group {
    padding: 12px 12px 4px;
    color: var(--clr-text-muted);
    font-size: 14px;
    font-weight: 600;
  }
  .hit {
    display: flex;
    gap: 12px;
    padding: 9px 12px;
    border-radius: var(--r);
    color: var(--clr-text);
    text-decoration: none;
  }
  .hit.active {
    background: var(--clr-accent-tint);
  }
  .hit .line-dot {
    margin-top: 6px;
  }
  .hit .line-dot.table {
    border-radius: 3px;
    border-width: 2px;
  }
  .hit-text {
    min-width: 0;
    line-height: 1.4;
  }
  .hit small {
    display: block;
    overflow: hidden;
    color: var(--clr-text-muted);
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  mark {
    background: none;
    color: inherit;
    font-weight: 700;
    text-decoration: underline;
    text-decoration-color: var(--clr-border-accent);
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  .more,
  .none {
    padding: 6px 12px 10px;
    color: var(--clr-text-muted);
    font-size: 14px;
  }
  .none {
    padding: 18px 12px;
    font-size: 16px;
  }
  @media (max-width: 720px) {
    input {
      height: 54px;
      font-size: 17px;
    }
    .examples button {
      min-height: 44px;
    }
  }
</style>
