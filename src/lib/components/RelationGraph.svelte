<script>
  import { goto } from '$app/navigation'
  import { joinEdges } from '$lib/graph/joinEdges'
  import { orbitOrder, orbitPoints } from '$lib/graph/orbitOrder'
  import { isDocumentedFk } from '$lib/graph/documentedFk'
  import { tableHref } from '$lib/tablePages'

  /** @type {string} */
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

  /** Width / height of satellite (non-centre) nodes, in SVG units */
  const SATELLITE_NODE_W = 124
  const SATELLITE_NODE_H = 28

  /** Width / height of the centre (current-table) node */
  const CENTER_NODE_W = 150
  const CENTER_NODE_H = 34

  /** Minimum orbit radius from centre to satellite centres */
  const MIN_ORBIT_RADIUS = 200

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

  // Scale orbit radius up as more satellites are added
  let orbitRadius = $derived(
    satellites.length <= 4 ? MIN_ORBIT_RADIUS :
    satellites.length <= 8 ? MIN_ORBIT_RADIUS + 45 :
                             MIN_ORBIT_RADIUS + 90
  )
  let orbit = $derived(orbitPoints(satellites.length, orbitRadius, SATELLITE_NODE_W + 10, SATELLITE_NODE_H + 4))
  let canvasWidth  = $derived(Math.max(520, 2 * orbit.radiusX + 240))
  let canvasHeight = $derived(Math.max(360, 2 * orbit.radiusY + 100))
  let centerX = $derived(canvasWidth  / 2)
  let centerY = $derived(canvasHeight / 2)

  let satellitePositions = $derived(
    Object.fromEntries(
      satellites.map((table, i) => [table, { x: centerX + orbit.points[i].x, y: centerY + orbit.points[i].y }])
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

  /** Returns the border point of node `name` in the direction of node `toward`,
   *  with a gap so arrowheads clear the node border visually.
   * @param {string} name @param {string} toward @returns {Point} */
  function nodeBorderPoint(name, toward) {
    const from = nodeCenter(name)
    const to   = nodeCenter(toward)
    const isCenter = name === tableName
    // 12px gap: arrowheads are ~5px deep; extra margin prevents visual overlap
    const halfW = (isCenter ? CENTER_NODE_W : SATELLITE_NODE_W) / 2 + 12
    const halfH = (isCenter ? CENTER_NODE_H : SATELLITE_NODE_H) / 2 + 12
    const dx = to.x - from.x
    const dy = to.y - from.y
    const absDx = Math.abs(dx)
    const absDy = Math.abs(dy)
    if (absDx === 0 && absDy === 0) return from
    const scale = Math.min(absDx > 0 ? halfW / absDx : Infinity, absDy > 0 ? halfH / absDy : Infinity)
    return { x: from.x + dx * scale, y: from.y + dy * scale }
  }

  /** Truncates a string with an ellipsis if it exceeds `max` characters.
   * @param {string} text @param {number} [max] @returns {string} */
  function truncate(text, max = 16) {
    return text.length <= max ? text : text.slice(0, max - 1) + '…'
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
    <div class="scroll" bind:this={scrollEl}>
    <svg
      bind:this={svgEl}
      viewBox="{panX} {panY} {canvasWidth / zoom} {canvasHeight / zoom}"
      style="--w: {canvasWidth}px; cursor: {isDragging ? 'grabbing' : 'grab'};"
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
        {@const p1 = nodeBorderPoint(edge.from, edge.to)}
        {@const p2 = nodeBorderPoint(edge.to, edge.from)}
        {@const isHovered = hoveredEdge === edge}

        <!-- Transparent wider hitbox for easier hover -->
        <line
          x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y}
          stroke="transparent" stroke-width="14"
          style="cursor: crosshair;"
          role="presentation"
          onmouseenter={() => (hoveredEdge = edge)}
          onmouseleave={() => (hoveredEdge = null)}
        />

        <!-- Visible line (pointer-events off — hitbox handles interaction) -->
        <line
          x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y}
          style="stroke: {edgeColour(edge.directed, isOutgoing, isFocused, isHovered)}"
          stroke-width={isHovered ? 1.5 : 1}
          stroke-dasharray={isSchema ? '4 3' : null}
          marker-end={edge.directed ? `url(#${edgeMarker(isOutgoing, isHovered)})` : null}
          pointer-events="none"
        >
          <title>{edge.from} {edge.directed ? '→' : '='} {edge.to}{edge.fields?.length ? `\nFK: ${edge.fields.join(', ')}` : ''}{edge.note ? `\n${edge.note}` : ''}{isSchema ? '\n(from FK schema)' : ''}</title>
        </line>
      {/each}

      <!-- ── FK field label on hovered edge ── -->
      {#if hoveredEdge?.fields?.length}
        {@const p1 = nodeBorderPoint(hoveredEdge.from, hoveredEdge.to)}
        {@const p2 = nodeBorderPoint(hoveredEdge.to, hoveredEdge.from)}
        {@const mx = (p1.x + p2.x) / 2}
        {@const my = (p1.y + p2.y) / 2}
        {@const label = hoveredEdge.fields[0]}
        {@const labelWidth = label.length * 8.5 + 22}
        {@const padding = 8}
        {@const rx = Math.max(padding, Math.min(canvasWidth - labelWidth - padding, mx - labelWidth / 2))}
        {@const ry = my - 12}
        {@const rh = 24}
        <rect
          x={rx} y={ry}
          width={labelWidth} height={rh} rx="6"
          style="fill: var(--clr-label-bg); stroke: var(--clr-label-bd);"
          stroke-width="1"
          pointer-events="none"
        />
        <text
          x={rx + labelWidth / 2} y={ry + rh / 2}
          text-anchor="middle"
          dominant-baseline="central"
          fill="var(--clr-text)"
          font-size="10.5"
          font-family="var(--mono)"
          pointer-events="none">{label}</text>
      {/if}

      <!-- ── Satellite nodes ── -->
      {#each satellites as satelliteName}
        {@const pos = satellitePositions[satelliteName]}
        {@const isHovered = hoveredNode === satelliteName}
        <g
          transform="translate({pos.x - SATELLITE_NODE_W / 2}, {pos.y - SATELLITE_NODE_H / 2})"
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
          <rect
            width={SATELLITE_NODE_W} height={SATELLITE_NODE_H} rx="6"
            style="fill: {isHovered ? 'var(--clr-node-sat-hover)' : 'var(--clr-bg)'}; stroke: {isHovered ? 'var(--clr-node-sat-hover-bd)' : 'var(--clr-node-sat-bd)'};"
            stroke-width="1"
          />
          <text
            x={SATELLITE_NODE_W / 2} y={SATELLITE_NODE_H / 2 + 5}
            text-anchor="middle"
            style="fill: var(--clr-text);"
            font-size="12"
            font-family="var(--mono)"
            pointer-events="none">{truncate(satelliteName)}</text>
        </g>
      {/each}

      <!-- ── Centre node (current table) ── -->
      <g
        transform="translate({centerX - CENTER_NODE_W / 2}, {centerY - CENTER_NODE_H / 2})"
        role="presentation"
      >
        <rect
          width={CENTER_NODE_W} height={CENTER_NODE_H} rx="6"
          style="fill: var(--clr-node-ctr); stroke: var(--clr-node-ctr-bd);"
          stroke-width="1.5"
        />
        <text
          x={CENTER_NODE_W / 2} y={CENTER_NODE_H / 2 + 5}
          text-anchor="middle"
          style="fill: var(--clr-bg);"
          font-size="13.5"
          font-family="var(--mono)"
          pointer-events="none">{truncate(tableName, 19)}</text>
      </g>
    </svg>
    </div>
    <ul class="key">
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
    width: 100%;
    max-height: 620px;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
    padding: 12px 16px;
    border-top: 1px solid var(--clr-border-subtle);
    color: var(--clr-text-muted);
    font-size: 14px;
    list-style: none;
  }
  .key li {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .key i {
    width: 24px;
    border-top: 2px solid var(--c, var(--clr-text-faint));
  }
  .key .dashed {
    border-top-style: dashed;
  }
  @media (max-width: 720px) {
    svg {
      width: calc(var(--w) * 0.95);
      max-height: none;
    }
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
    width: 36px;
    height: 36px;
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
