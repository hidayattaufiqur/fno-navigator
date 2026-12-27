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
