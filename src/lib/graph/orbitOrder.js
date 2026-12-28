/**
 * Order tables around a circle so that lines between them stay short and cross
 * as little as possible. Line = a pair of table names, neither being the centre.
 */

export function orbitCost(order, pairs) {
  const n = order.length
  const slot = new Map(order.map((name, i) => [name, i]))
  const chords = pairs.map(([a, b]) => {
    const i = slot.get(a), j = slot.get(b)
    return i < j ? [i, j] : [j, i]
  })
  let cost = 0
  chords.forEach(([a, b], k) => {
    const gap = Math.min(b - a, n - (b - a))
    cost += gap - 1
    for (let m = k + 1; m < chords.length; m++) {
      const [c, d] = chords[m]
      if ((a < c && c < b && b < d) || (c < a && a < d && d < b)) cost += 1
    }
  })
  return cost
}

export function orbitOrder(names, pairs) {
  const order = [...names]
  if (!pairs.length) return order
  let best = orbitCost(order, pairs)
  let improved = true
  while (improved) {
    improved = false
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        ;[order[i], order[j]] = [order[j], order[i]]
        const cost = orbitCost(order, pairs)
        if (cost < best) {
          best = cost
          improved = true
        } else {
          ;[order[i], order[j]] = [order[j], order[i]]
        }
      }
    }
  }
  return order
}

/**
 * Places around a centre box, clockwise from the top: one above, a bowed column
 * right, one below, a bowed column left. A name keeps its full width this way,
 * and no two boxes of `width` x `height` touch.
 */
export function orbitPoints(count, reach, width, height) {
  const below = count > 2 && count % 2 === 0
  const above = below || count % 2 === 1
  const perSide = (count - above - below) / 2
  const step = Math.max(height + 14, Math.min(100, 400 / (perSide + above + below)))
  const top = ((Math.max(perSide, 1) - 1) / 2) * step + Math.max(step, height + 26)
  const inward = Math.max(0, Math.min(reach - width - 24, 60))
  const right = Array.from({ length: perSide }, (_, i) => {
    const y = (i - (perSide - 1) / 2) * step
    return { x: reach - inward * (y / top) ** 2, y }
  })
  const left = right.map(({ x, y }) => ({ x: -x, y })).reverse()
  const points = [...(above ? [{ x: 0, y: -top }] : []), ...right, ...(below ? [{ x: 0, y: top }] : []), ...left]
  return { points, top: Math.min(...points.map((p) => p.y)), bottom: Math.max(0, ...points.map((p) => p.y)) }
}

/** A long table name in two lines, split between two of its words. */
export function nameLines(name, max = 21) {
  if (name.length <= max) return [name]
  const cuts = [...name.matchAll(/(?<=[a-z0-9])(?=[A-Z])/g)].map((m) => m.index)
  const cut = cuts.sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0]
  return cut ? [name.slice(0, cut), name.slice(cut)] : [name]
}
