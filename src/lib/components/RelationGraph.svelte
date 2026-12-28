<script>
  import { goto } from '$app/navigation'
  import { joinEdges } from '$lib/graph/joinEdges'
  import { nameLines, orbitOrder, orbitPoints } from '$lib/graph/orbitOrder'
  import { isDocumentedFk } from '$lib/graph/documentedFk'
  import { tableHref } from '$lib/tablePages'
  import { tableDefs } from '$lib/data/flows'
  import { canonicalModule } from '$lib/utils'

  let { tableName, relations } = $props()

  /** @typedef {{ from: string; to: string; fields?: string[]; note?: string; source?: 'manual'|'schema' }} Relation */
  /** @typedef {{ x: number; y: number }} Point */

  // ── Hover state ────────────────────────────────────────────────────────────

  let hoveredEdge = $state(/** @type {Relation | null} */ (null))
  let hoveredNode = $state(/** @type {string | null} */ (null))
  let focusedNode = $state(/** @type {string | null} */ (null))

  // ── Pan / zoom state ───────────────────────────────────────────────────────

  let zoom      = $state(1)
  let panX      = $state(0)
  let panY      = $state(0)
  let isDragging = $state(false)
  let hasDragged = $state(false)
  let dragStart  = $state({ x: 0, y: 0, panX: 0, panY: 0 })
  let svgEl      = $state(/** @type {SVGSVGElement | null} */ (null))
  let scrollEl   = $state(/** @type {HTMLDivElement | null} */ (null))
  let boxWidth   = $state(0)

  // The plain wheel and one finger scroll the page; Ctrl + wheel zooms.
  // Not passive, so preventDefault can stop the browser's own zoom.
  $effect(() => {
    if (!svgEl) return
    const svg = svgEl
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const rect = svg.getBoundingClientRect()
      zoomTo(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  })

  // On a phone the diagram is wider than the screen: start at the centre table
  $effect(() => {
    if (scrollEl && canvasWidth) scrollEl.scrollLeft = (scrollEl.scrollWidth - scrollEl.clientWidth) / 2
  })

  /** Zoom around a point of the picture, given as a share of its width and height. */
  function zoomTo(wanted, shareX = 0.5, shareY = 0.5) {
    const next = Math.max(0.35, Math.min(6, wanted))
    panX += shareX * canvasWidth * (1 / zoom - 1 / next)
    panY += shareY * canvasHeight * (1 / zoom - 1 / next)
    zoom = next
  }

  function startDrag(e) {
    if (e.button !== 0) return
    isDragging = true
    hasDragged = false
    dragStart  = { x: e.clientX, y: e.clientY, panX, panY }
  }
  function doDrag(e) {
    if (!isDragging || !svgEl) return
    const dx = e.clientX - dragStart.x
    const dy = e.clientY - dragStart.y
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasDragged = true
    const rect  = svgEl.getBoundingClientRect()
    const scaleX = (canvasWidth  / zoom) / rect.width
    const scaleY = (canvasHeight / zoom) / rect.height
    panX = dragStart.panX - dx * scaleX
    panY = dragStart.panY - dy * scaleY
  }
  function endDrag()   { isDragging = false }
  function openTable(name) {
    const href = tableHref(name)
    if (href) goto(href)
  }
  function resetView() { zoom = 1; panX = 0; panY = 0 }

  // ── Layout constants ────────────────────────────────────────────────────────

  // The picture is drawn at its real size, so text keeps these sizes on screen
  const FONT = 13
  const CHAR = 0.62 // width of one 0xProto character, as a share of the font size
  const LINE = 16
  const textWidth = (text) => text.length * FONT * CHAR

  /** @param {string} name */
  function nodeSize(name) {
    const lines = nameLines(name)
    return { lines, w: Math.max(...lines.map(textWidth)) + 24, h: lines.length * LINE + 14 }
  }
  const moduleOf = (name) => canonicalModule(tableDefs[name]?.module) ?? undefined

  // ── Derived graph data ─────────────────────────────────────────────────────

  let edges = $derived(joinEdges(relations, isDocumentedFk))

  // Unique satellite tables (connected, not the current one), ordered so that
  // connected tables sit next to each other on the orbit
  let satellites = $derived.by(() => {
    const names = [...new Set(relations.flatMap((rel) => [rel.from, rel.to]).filter((t) => t !== tableName))]
    const pairs = new Map(
      edges
        .filter((e) => e.from !== tableName && e.to !== tableName)
        .map((e) => [[e.from, e.to].sort().join('|'), [e.from, e.to]])
    )
    return orbitOrder(names, [...pairs.values()])
  })

  // Only the focused table's lines are drawn at full strength
  let focusTable = $derived([hoveredNode, focusedNode].find((name) => satellites.includes(name)) ?? tableName)

  // ── Canvas sizing ──────────────────────────────────────────────────────────

  let sizes = $derived(Object.fromEntries([tableName, ...satellites].map((name) => [name, nodeSize(name)])))
  let modules = $derived([...new Set([tableName, ...satellites].map(moduleOf).filter(Boolean))])
  let widest = $derived(Math.max(0, ...satellites.map((name) => sizes[name].w)))
  let tallest = $derived(Math.max(0, ...satellites.map((name) => sizes[name].h)))

  // As wide as the page gives, but never so narrow that the lines disappear
  let reach = $derived(Math.max((widest + sizes[tableName].w) / 2 + 40, Math.min(boxWidth / 2 - widest / 2 - 14, 400)))
  let orbit = $derived(orbitPoints(satellites.length, reach, widest, tallest))
  let canvasWidth  = $derived(Math.max(boxWidth, 2 * reach + widest + 28))
  let canvasHeight = $derived(orbit.bottom - orbit.top + 2 * 44)
  // a little too wide: shrink it to fit; much too wide: keep it readable and let it scroll
  let scale = $derived(boxWidth / canvasWidth > 0.84 ? boxWidth / canvasWidth : 1)
  let centerX = $derived(canvasWidth  / 2)
  let centerY = $derived(44 - orbit.top)

  let satellitePositions = $derived(
    Object.fromEntries(
      satellites.map((table, i) => {
        const { x, y } = orbit.points[i]
        const inwards = Math.sign(x) * ((widest - sizes[table].w) / 2) // the inner edges of a column line up
        return [table, { x: centerX + x - inwards, y: centerY + y }]
      })
    )
  )

  // ── Geometry helpers ────────────────────────────────────────────────────────

  /** Returns the centre point of a node.
   * @param {string} name @returns {Point} */
  function nodeCenter(name) {
    return name === tableName
      ? { x: centerX, y: centerY }
      : (satellitePositions[name] ?? { x: centerX, y: centerY })
  }

  /** Where a line towards `to` leaves the box of `name`, with a small gap for the arrowhead.
   * @param {string} name @param {Point} to @returns {Point} */
  function nodeBorderPoint(name, to) {
    const from = nodeCenter(name)
    const side = Math.sign(centerX - from.x)
    // a box in a column is always left at its inner edge, so no line runs under its neighbours
    if (name !== tableName && side) return { x: from.x + side * (sizes[name].w / 2 + 5), y: from.y }
    const halfW = sizes[name].w / 2 + 5
    const halfH = sizes[name].h / 2 + 5
    const absDx = Math.abs(to.x - from.x)
    const absDy = Math.abs(to.y - from.y)
    if (absDx === 0 && absDy === 0) return from
    const scale = Math.min(absDx > 0 ? halfW / absDx : Infinity, absDy > 0 ? halfH / absDy : Infinity)
    return { x: from.x + (to.x - from.x) * scale, y: from.y + (to.y - from.y) * scale }
  }

  /** A line to the centre is straight; one between two other tables bends around the boxes in its way. */
  function edgeLine(edge) {
    const a = nodeCenter(edge.from)
    const b = nodeCenter(edge.to)
    const bend = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    if (edge.from !== tableName && edge.to !== tableName) {
      const sameSide = (a.x - centerX) * (b.x - centerX) > 0
      if (sameSide) bend.x -= Math.sign(a.x - centerX) * (widest / 2 + 30 + Math.abs(a.y - b.y) / 4)
      else if (Math.abs(bend.y - centerY) < 60) bend.y = centerY + (bend.y < centerY ? -1 : 1) * 110
    }
    const p1 = nodeBorderPoint(edge.from, bend)
    const p2 = nodeBorderPoint(edge.to, bend)
    return {
      d: `M ${p1.x} ${p1.y} Q ${bend.x} ${bend.y} ${p2.x} ${p2.y}`,
      middle: { x: (p1.x + 2 * bend.x + p2.x) / 4, y: (p1.y + 2 * bend.y + p2.y) / 4 },
    }
  }

  // ── Edge styling helpers ───────────────────────────────────────────────────

  /**
   * Returns the SVG stroke colour for an edge.
   * Outgoing edges (focused table → other) use blue; incoming use green.
   * Edges that do not touch the focused table stay grey.
   * @param {boolean} isDirected @param {boolean} isOutgoing @param {boolean} isFocused @param {boolean} isHovered @returns {string}
   */
  function edgeColour(isDirected, isOutgoing, isFocused, isHovered) {
    if (!isFocused && !isHovered) return 'var(--clr-edge-other)'
    if (!isDirected) return isHovered ? 'var(--clr-text)' : 'var(--clr-text-faint)'
    if (isOutgoing) return isHovered ? 'var(--clr-edge-out-h)' : 'var(--clr-edge-out)'
    return isHovered ? 'var(--clr-edge-in-h)' : 'var(--clr-edge-in)'
  }

  /**
   * Returns the SVG marker ID for an edge arrowhead.
   * @param {boolean} isOutgoing @param {boolean} isHovered @returns {string}
   */
  function edgeMarker(isOutgoing, isHovered) {
    if (isOutgoing) return isHovered ? 'arr-b-h' : 'arr-b'
    return isHovered ? 'arr-g-h' : 'arr-g'
  }
</script>

{#if satellites.length === 0}
  <p class="mini">
    No relation data mapped yet for this table.
  </p>
{:else}
  <div class="graph-wrap">
    <div class="graph-zoom-controls">
      <button class="graph-zoom-btn" onclick={() => zoomTo(zoom * 1.3)} title="Zoom in" aria-label="Zoom in">+</button>
      <button class="graph-zoom-btn" onclick={() => zoomTo(zoom / 1.3)} title="Zoom out" aria-label="Zoom out">−</button>
      <button class="graph-zoom-btn" onclick={resetView} title="Reset view" aria-label="Reset view" >⟳</button>
    </div>
    <div class="scroll" bind:this={scrollEl} bind:clientWidth={boxWidth}>
    <svg
      bind:this={svgEl}
      viewBox="{panX} {panY} {canvasWidth / zoom} {canvasHeight / zoom}"
      width={canvasWidth * scale}
      height={canvasHeight * scale}
      style="cursor: {isDragging ? 'grabbing' : 'grab'};"
      role="img"
      aria-label="Table relation graph for {tableName}"
      onmousedown={startDrag}
      onmousemove={doDrag}
      onmouseup={endDrag}
      onmouseleave={endDrag}
    >
      <defs>
        <!-- context-stroke makes arrowheads inherit the line's stroke colour -->
        <marker id="arr-b"   viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
        </marker>
        <marker id="arr-b-h" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
        </marker>
        <marker id="arr-g"   viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
        </marker>
        <marker id="arr-g-h" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
        </marker>
      </defs>

      <!-- ── Edges ── -->
      {#each edges as edge}
        {@const isOutgoing = edge.from === focusTable}
        {@const isFocused = isOutgoing || edge.to === focusTable}
        {@const isSchema = edge.source === 'schema'}
        {@const line = edgeLine(edge)}
        {@const isHovered = hoveredEdge === edge}

        <!-- Transparent wider hitbox for easier hover -->
        <path
          d={line.d} fill="none"
          stroke="transparent" stroke-width="14"
          style="cursor: crosshair;"
          role="presentation"
          onmouseenter={() => (hoveredEdge = edge)}
          onmouseleave={() => (hoveredEdge = null)}
        />

        <!-- Visible line (pointer-events off — hitbox handles interaction) -->
        <path
          d={line.d} fill="none"
          style="stroke: {edgeColour(edge.directed, isOutgoing, isFocused, isHovered)}"
          stroke-width={isHovered ? 2.5 : isFocused ? 1.75 : 1.25}
          stroke-dasharray={isSchema ? '4 3' : null}
          marker-end={edge.directed ? `url(#${edgeMarker(isOutgoing, isHovered)})` : null}
          pointer-events="none"
        >
          <title>{edge.from} {edge.directed ? '→' : '='} {edge.to}{edge.fields?.length ? `\nFK: ${edge.fields.join(', ')}` : ''}{edge.note ? `\n${edge.note}` : ''}{isSchema ? '\n(from FK schema)' : ''}</title>
        </path>
      {/each}

      <!-- ── Satellite nodes ── -->
      {#each satellites as satelliteName}
        {@const pos = satellitePositions[satelliteName]}
        {@const size = sizes[satelliteName]}
        {@const isHovered = hoveredNode === satelliteName}
        <g
          class="node"
          class:near={isHovered || focusedNode === satelliteName}
          data-module={moduleOf(satelliteName)}
          transform="translate({pos.x - size.w / 2}, {pos.y - size.h / 2})"
          role="button"
          aria-disabled={!tableHref(satelliteName)}
          aria-label={tableHref(satelliteName) ? `View ${satelliteName} table reference` : `${satelliteName}, no page yet`}
          tabindex="0"
          style="cursor: {tableHref(satelliteName) ? 'pointer' : 'default'};"
          onclick={() => { if (!hasDragged) openTable(satelliteName) }}
          onmouseenter={() => (hoveredNode = satelliteName)}
          onmouseleave={() => (hoveredNode = null)}
          onfocus={() => (focusedNode = satelliteName)}
          onblur={() => (focusedNode = null)}
          onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTable(satelliteName) } }}
        >
          <title>{satelliteName}</title>
          <rect width={size.w} height={size.h} rx="6" />
          {#each size.lines as part, i}
            <text x={size.w / 2} y={size.h / 2 + (i - (size.lines.length - 1) / 2) * LINE}>{part}</text>
          {/each}
        </g>
      {/each}

      <!-- ── Centre node (current table) ── -->
      <g
        class="node centre"
        data-module={moduleOf(tableName)}
        transform="translate({centerX - sizes[tableName].w / 2}, {centerY - sizes[tableName].h / 2})"
        role="presentation"
      >
        <rect width={sizes[tableName].w} height={sizes[tableName].h} rx="6" />
        {#each sizes[tableName].lines as part, i}
          <text x={sizes[tableName].w / 2} y={sizes[tableName].h / 2 + (i - (sizes[tableName].lines.length - 1) / 2) * LINE}>{part}</text>
        {/each}
      </g>

      <!-- ── The fields of the line under the pointer, drawn last so that nothing covers them ── -->
      {#if hoveredEdge?.fields?.length}
        {@const label = hoveredEdge.fields[0]}
        {@const w = textWidth(label) + 20}
        {@const { middle } = edgeLine(hoveredEdge)}
        {@const x = Math.max(8, Math.min(canvasWidth - w - 8, middle.x - w / 2))}
        <g transform="translate({x}, {middle.y - 14})" pointer-events="none">
          <rect width={w} height="28" rx="6" style="fill: var(--clr-label-bg); stroke: var(--clr-label-bd);" />
          <text x={w / 2} y="14">{label}</text>
        </g>
      {/if}
    </svg>
    </div>
    <ul class="key">
      {#each modules as name}<li data-module={name}><b></b>{name}</li>{/each}
      <li><i style="--c: var(--clr-edge-out-h)"></i>Points to</li>
      <li><i style="--c: var(--clr-edge-in-h)"></i>Is pointed to by</li>
      <li><i class="dashed"></i>From the database schema</li>
      <li><i></i>No arrow: direction not documented</li>
      <li class="hint">Click a table to open it. Rest on a line to see its fields.</li>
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
  .node.centre rect {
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

  .graph-zoom-controls {
    position: absolute;
    top: 8px;
    right: 8px;
    display: flex;
    gap: 4px;
    z-index: 10;
  }

  .graph-zoom-btn {
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--clr-surface-raised);
    border: 1px solid var(--clr-border);
    border-radius: var(--r);
    color: var(--clr-text-muted);
    font-size: 15px;
    cursor: pointer;
    font-family: inherit;
    line-height: 1;
    transition: border-color 0.1s, color 0.1s;
    user-select: none;
  }

  @media (max-width: 720px) {
    .graph-zoom-btn {
      width: 44px;
      height: 44px;
    }
  }

  .graph-zoom-btn:hover {
    border-color: var(--clr-border-accent);
    color: var(--clr-text);
  }
</style>
