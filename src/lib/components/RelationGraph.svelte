<script>
  import { goto } from '$app/navigation'
  import { joinEdges } from '$lib/graph/joinEdges'
  import { joinLine, joinTree, nameLines } from '$lib/graph/joinTree'
  import { isDocumentedFk } from '$lib/graph/documentedFk'
  import { tableHref } from '$lib/tablePages'
  import { tableDefs } from '$lib/data/flows'
  import { canonicalModule } from '$lib/utils'

  /** `here`: the page of this table is already open, so its box is not a link */
  let { tableName, relations, here = false } = $props()

  /** @typedef {{ from: string; to: string; fields?: string[]; note?: string; source?: 'manual'|'schema' }} Relation */

  let hoveredEdge = $state.raw(/** @type {Relation | null} */ (null)) // raw: compared with the drawn joins
  let hoveredNode = $state(/** @type {string | null} */ (null))
  let focusedNode = $state(/** @type {string | null} */ (null))
  let scrollEl    = $state(/** @type {HTMLDivElement | null} */ (null))
  let boxWidth    = $state(0)

  // The picture is drawn at its real size, so text keeps these sizes on screen
  const FONT = 13
  const CHAR = 0.62 // width of one 0xProto character, as a share of the font size
  const LINE = 16
  const MARGIN = 20
  const textWidth = (text) => text.length * FONT * CHAR

  // Names break into shorter lines when the picture would not fit otherwise
  const WIDE = 19
  const NARROW = 14

  /** @param {string} name @param {number} longest */
  function nodeSize(name, longest) {
    const lines = nameLines(name, longest)
    return { lines, w: Math.max(...lines.map(textWidth)) + 24, h: lines.length * LINE + 14 }
  }
  const moduleOf = (name) => canonicalModule(tableDefs[name]?.module) ?? undefined

  let edges = $derived(joinEdges(relations, isDocumentedFk))
  let room = $derived(boxWidth - 2 * MARGIN)
  const treeOf = (longest) => joinTree(edges, tableName, (name) => nodeSize(name, longest), room)
  let fits = $derived(treeOf(WIDE).width * 0.92 <= room)
  let tree = $derived(treeOf(fits ? WIDE : NARROW))
  let names = $derived([...tree.boxes.keys()])
  let modules = $derived([...new Set(names.map(moduleOf).filter(Boolean))])

  let canvasWidth  = $derived(Math.max(boxWidth, tree.width + 2 * MARGIN))
  let canvasHeight = $derived(tree.height + 2 * MARGIN)
  let offsetX = $derived((canvasWidth - tree.width) / 2)
  // a little too wide: shrink it to fit; much too wide: keep it readable and let it scroll
  let scale = $derived(boxWidth / canvasWidth > 0.84 ? boxWidth / canvasWidth : 1)

  // Resting on a table or a line brings out what belongs to it
  let picked = $derived(hoveredNode ?? focusedNode)
  const isLit = (edge) => edge === hoveredEdge || edge.from === picked || edge.to === picked
  let litNames = $derived(new Set([picked, ...edges.filter(isLit).flatMap((edge) => [edge.from, edge.to])]))
  let someLit = $derived(Boolean(picked || hoveredEdge))

  // On a phone the picture is wider than the screen: begin at the start table
  $effect(() => {
    if (!scrollEl || !boxWidth || !tree.start) return
    const box = tree.boxes.get(tree.start)
    scrollEl.scrollLeft = box.x + offsetX - Math.max(boxWidth / 2, box.w / 2)
  })

  const linkOf = (name) => (here && name === tableName ? null : tableHref(name))
  function openTable(name) {
    const href = linkOf(name)
    if (href) goto(href)
  }
</script>

{#if names.length === 0}
  <p class="mini">
    No relation data mapped yet for this table.
  </p>
{:else}
  <div class="graph-wrap">
    <div class="scroll" bind:this={scrollEl} bind:clientWidth={boxWidth}>
    <svg
      viewBox="{-offsetX} {-MARGIN} {canvasWidth} {canvasHeight}"
      width={canvasWidth * scale}
      height={canvasHeight * scale}
      role="group"
      aria-label="Tables joined to {tree.start}"
    >
      <defs>
        <!-- context-stroke makes the arrowhead inherit the line's stroke colour -->
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
        </marker>
      </defs>

      {#each edges as edge}
        {@const line = joinLine(edge, tree.boxes)}
        <!-- Transparent wider hitbox for easier hover -->
        <path
          d={line.d} fill="none"
          stroke="transparent" stroke-width="16"
          role="presentation"
          onmouseenter={() => (hoveredEdge = edge)}
          onmouseleave={() => (hoveredEdge = null)}
        >
          <title>{edge.from} {edge.directed ? '→' : '='} {edge.to}{edge.fields?.length ? `\n${edge.fields.join('\n')}` : ''}{edge.note ? `\n${edge.note}` : ''}{edge.source === 'schema' ? '\n(from the database schema)' : ''}</title>
        </path>
        <path
          class="join"
          class:lit={isLit(edge)}
          class:dim={someLit && !isLit(edge)}
          class:schema={edge.source === 'schema'}
          d={line.d}
          marker-end={edge.directed ? 'url(#arrow)' : null}
        />
      {/each}

      {#each tree.boxes as [name, box] (name)}
        {@const href = linkOf(name)}
        {@const lines = nameLines(name, fits ? WIDE : NARROW)}
        <g
          class="node"
          class:start={name === tree.start}
          class:dim={someLit && !litNames.has(name)}
          class:near={name === picked}
          data-module={moduleOf(name)}
          transform="translate({box.x - box.w / 2}, {box.y - box.h / 2})"
          role="button"
          aria-disabled={!href}
          aria-label={href ? `View ${name} table reference` : here && name === tableName ? `${name}, this page` : `${name}, no page yet`}
          tabindex="0"
          style="cursor: {href ? 'pointer' : 'default'};"
          onclick={() => openTable(name)}
          onmouseenter={() => (hoveredNode = name)}
          onmouseleave={() => (hoveredNode = null)}
          onfocus={() => (focusedNode = name)}
          onblur={() => (focusedNode = null)}
          onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTable(name) } }}
        >
          <title>{name}</title>
          <rect width={box.w} height={box.h} rx="6" />
          {#each lines as part, i}
            <text x={box.w / 2} y={box.h / 2 + (i - (lines.length - 1) / 2) * LINE}>{part}</text>
          {/each}
        </g>
      {/each}

      <!-- The fields of the line under the pointer, drawn last, above or below its two tables -->
      {#if hoveredEdge?.fields?.length}
        {@const label = hoveredEdge.fields[0]}
        {@const w = textWidth(label) + 20}
        {@const { middle } = joinLine(hoveredEdge, tree.boxes)}
        {@const ends = [tree.boxes.get(hoveredEdge.from), tree.boxes.get(hoveredEdge.to)]}
        {@const above = Math.min(...ends.map((box) => box.y - box.h / 2)) - 34}
        {@const y = above >= 4 - MARGIN ? above : Math.max(...ends.map((box) => box.y + box.h / 2)) + 6}
        {@const x = Math.max(8 - offsetX, Math.min(canvasWidth - offsetX - w - 8, middle.x - w / 2))}
        <g transform="translate({x}, {y})" pointer-events="none">
          <rect width={w} height="28" rx="6" style="fill: var(--clr-label-bg); stroke: var(--clr-label-bd);" />
          <text x={w / 2} y="14">{label}</text>
        </g>
      {/if}
    </svg>
    </div>
    <ul class="key">
      {#if modules.length > 1}{#each modules as name}<li data-module={name}><b></b>{name}</li>{/each}{/if}
      {#if edges.some((edge) => edge.source === 'schema')}<li><i class="dashed"></i>From the database schema</li>{/if}
      <li class="hint">Rest on a line to see its fields. Click a table to open it.</li>
    </ul>
  </div>
{/if}

<style>
  .graph-wrap {
    position: relative;
    background: var(--clr-surface);
    border: 1px solid var(--clr-border);
    border-radius: 8px;
    overflow: hidden;
  }

  .scroll {
    overflow-x: auto;
  }
  svg {
    display: block;
  }
  .join {
    fill: none;
    stroke: var(--clr-text-faint);
    stroke-width: 1.5;
    pointer-events: none;
  }
  .join.schema {
    stroke-dasharray: 4 3;
  }
  .join.lit {
    stroke: var(--clr-blue);
    stroke-width: 2.25;
  }
  .dim {
    opacity: 0.3;
  }
  /* a table has the colour of its module */
  .node rect {
    fill: color-mix(in srgb, var(--line, var(--clr-text-faint)) 14%, var(--clr-bg));
    stroke: var(--line, var(--clr-text-faint));
    stroke-width: 1.5;
  }
  .node.near rect {
    fill: color-mix(in srgb, var(--line, var(--clr-text-faint)) 34%, var(--clr-bg));
    stroke-width: 2.5;
  }
  .node.start rect {
    fill: color-mix(in srgb, var(--line, var(--clr-text-faint)) 42%, var(--clr-bg));
    stroke-width: 2.5;
  }
  text {
    fill: var(--clr-text);
    font: 13px var(--mono);
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 18px;
    padding: 8px 14px;
    border-top: 1px solid var(--clr-border-subtle);
    color: var(--clr-text-muted);
    font-size: 13px;
    list-style: none;
  }
  .key li {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .key i {
    width: 24px;
    border-top: 2px solid var(--c, var(--clr-text-faint));
  }
  .key b {
    width: 14px;
    height: 10px;
    border: 1.5px solid var(--line);
    border-radius: 3px;
    background: color-mix(in srgb, var(--line) 14%, var(--clr-bg));
  }
  .key .dashed {
    border-top-style: dashed;
  }
  @media (hover: none) {
    .hint {
      display: none !important;
    }
  }
</style>
