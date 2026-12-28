/**
 * Places joined tables as a tree that reads from left to right: the start table
 * first, then what joins it, then what joins those. The joins of a process step
 * nearly always form a tree, and a tree has no crossing lines.
 *
 * @typedef {{ from: string; to: string }} Join
 * @typedef {{ x: number; y: number; w: number; h: number; depth: number; side: number; column: [number, number] }} Box
 *   x and y are its centre, column is the left and right edge of the column it stands in
 */

const ROW_GAP = 14
const GROUP_GAP = 26
const COLUMN_GAP = { min: 38, max: 110 }
const LONGEST_CHAIN = 3 // deeper than this, the start table moves to the middle of the chain
const ONE_SIDE = 8 // more neighbours than this go on both sides of the start table

/** @param {Join[]} joins @returns {Map<string, Set<string>>} */
function neighbours(joins) {
  const near = new Map()
  for (const { from, to } of joins) {
    near.set(from, (near.get(from) ?? new Set()).add(to))
    near.set(to, (near.get(to) ?? new Set()).add(from))
  }
  return near
}

function treeFrom(root, near) {
  const depth = new Map([[root, 0]])
  const children = new Map()
  for (const name of depth.keys()) {
    const found = [...near.get(name)].filter((other) => !depth.has(other))
    found.forEach((other) => depth.set(other, depth.get(name) + 1))
    children.set(name, found)
  }
  return { root, depth, children, deepest: Math.max(...depth.values()) }
}

function bestTree(root, near) {
  const tree = treeFrom(root, near)
  if (tree.deepest <= LONGEST_CHAIN) return tree
  return [...tree.depth.keys()]
    .map((name) => treeFrom(name, near))
    .sort((a, b) => a.deepest - b.deepest || near.get(b.root).size - near.get(a.root).size)[0]
}

/**
 * @param {Join[]} joins
 * @param {string} start
 * @param {(name: string) => { w: number; h: number }} sizeOf
 * @param {number} room  width the picture may fill
 */
export function joinTree(joins, start, sizeOf, room = 0) {
  const near = neighbours(joins)
  const left = new Set([...near.keys()].sort((a, b) => Number(b === start) - Number(a === start) || near.get(b).size - near.get(a).size))
  const trees = []
  while (left.size) {
    const tree = bestTree([...left][0], near)
    tree.depth.forEach((_, name) => left.delete(name))
    trees.push(tree)
  }

  const sideOf = new Map()
  for (const { root, children } of trees) {
    const first = children.get(root)
    const mark = (name, side) => {
      sideOf.set(name, side)
      children.get(name).forEach((child) => mark(child, side))
    }
    sideOf.set(root, 0)
    first.forEach((name, i) => mark(name, first.length > ONE_SIDE && i >= Math.ceil(first.length / 2) ? -1 : 1))
  }

  /** @returns {{ y: Map<string, number>; height: number }} */
  function rows() {
    const y = new Map()
    let top = 0
    for (const { root, children } of trees) {
      const stackHeight = (names) => names.reduce((sum, name) => sum + blockHeight(name) + ROW_GAP, -ROW_GAP)
      const blockHeight = (name) => Math.max(sizeOf(name).h, stackHeight(children.get(name)))
      const stack = (names, from) => {
        for (const name of names) {
          const kids = children.get(name)
          const height = blockHeight(name)
          if (kids.length) stack(kids, from + (height - stackHeight(kids)) / 2)
          y.set(name, kids.length ? (y.get(kids[0]) + y.get(kids.at(-1))) / 2 : from + height / 2)
          from += height + ROW_GAP
        }
      }
      const sides = [1, -1].map((side) => children.get(root).filter((name) => sideOf.get(name) === side))
      const height = Math.max(sizeOf(root).h, ...sides.map(stackHeight))
      sides.forEach((names) => stack(names, top + (height - stackHeight(names)) / 2))
      y.set(root, top + height / 2)
      top += height + GROUP_GAP
    }
    return { y, height: top - GROUP_GAP }
  }

  // The few joins that close a loop get short lines: swap branches until nothing improves
  const loops = joins.filter(({ from, to }) => trees.every(({ children }) => !children.get(from)?.includes(to) && !children.get(to)?.includes(from)))
  const loopLength = () => {
    const { y } = rows()
    return loops.reduce((sum, { from, to }) => sum + Math.abs(y.get(from) - y.get(to)), 0)
  }
  let shortest = loops.length ? loopLength() : 0
  for (let improved = loops.length > 0; improved; ) {
    improved = false
    for (const list of trees.flatMap(({ children }) => [...children.values()])) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          ;[list[i], list[j]] = [list[j], list[i]]
          const length = loopLength()
          if (length < shortest) {
            shortest = length
            improved = true
          } else {
            ;[list[i], list[j]] = [list[j], list[i]]
          }
        }
      }
    }
  }

  const depthOf = new Map(trees.flatMap(({ depth }) => [...depth]))
  const columns = new Map() // signed depth: negative is left of the start table
  for (const [name, depth] of depthOf) {
    const column = depth * sideOf.get(name)
    columns.set(column, Math.max(columns.get(column) ?? 0, sizeOf(name).w))
  }
  const order = [...columns.keys()].sort((a, b) => a - b)
  const boxesWide = order.reduce((sum, column) => sum + columns.get(column), 0)
  const gap = Math.max(COLUMN_GAP.min, Math.min(COLUMN_GAP.max, (room - boxesWide) / Math.max(1, order.length - 1)))
  const leftEdge = new Map()
  order.reduce((x, column) => leftEdge.set(column, x) && x + columns.get(column) + gap, 0)

  const { y, height } = rows()
  /** @type {Map<string, Box>} */
  const boxes = new Map()
  for (const [name, depth] of depthOf) {
    const { w, h } = sizeOf(name)
    const side = sideOf.get(name)
    const column = depth * side
    const x = side < 0 ? leftEdge.get(column) + columns.get(column) - w / 2 : leftEdge.get(column) + w / 2
    boxes.set(name, { x, y: y.get(name), w, h, depth, side, column: [leftEdge.get(column), leftEdge.get(column) + columns.get(column)] })
  }
  return { boxes, start: trees[0]?.root, width: boxesWide + gap * (order.length - 1), height }
}

/**
 * The line of one join, from the edge of one box to the edge of the other.
 * @param {Join} join @param {Map<string, Box>} boxes
 */
export function joinLine({ from, to }, boxes) {
  const a = boxes.get(from)
  const b = boxes.get(to)
  const END = 5 // space between a line and its box
  const ARROW = 6 // the line runs straight into its arrowhead
  let p, q, bendP, bendQ
  if (a.depth === b.depth && a.side === b.side) {
    const between = [...boxes.values()].some((c) => c !== a && c !== b && c.depth === a.depth && c.side === a.side && (c.y - a.y) * (c.y - b.y) < 0)
    if (between) {
      const out = Math.max(a.w, b.w) - Math.min(a.w, b.w) + 34
      p = { x: a.x + a.side * (a.w / 2 + END), y: a.y }
      q = { x: b.x + b.side * (b.w / 2 + END), y: b.y }
      const x = a.side > 0 ? Math.max(p.x, q.x) + out : Math.min(p.x, q.x) - out
      bendP = { x, y: p.y }
      bendQ = { x, y: q.y }
    } else {
      const down = Math.sign(b.y - a.y)
      const x = a.x + a.side * (Math.min(a.w, b.w) - a.w) / 2
      p = bendP = { x, y: a.y + down * (a.h / 2 + 2) }
      q = bendQ = { x, y: b.y - down * (b.h / 2 + 2) }
    }
  } else {
    // straight past the wider boxes of its own column, then a bend between the columns
    const facing = Math.sign(b.depth * b.side - a.depth * a.side)
    const exit = (box, way) => (way > 0 ? box.column[1] : box.column[0]) + way * END
    p = { x: a.x + facing * (a.w / 2 + END), y: a.y }
    q = { x: b.x - facing * (b.w / 2 + END), y: b.y }
    const from = { x: exit(a, facing) + facing * ARROW, y: p.y }
    const to = { x: exit(b, -facing) - facing * ARROW, y: q.y }
    const middle = (from.x + to.x) / 2
    return {
      d: `M ${p.x} ${p.y} L ${from.x} ${from.y} C ${middle} ${from.y} ${middle} ${to.y} ${to.x} ${to.y} L ${q.x} ${q.y}`,
      middle: { x: middle, y: (p.y + q.y) / 2 },
    }
  }
  return {
    d: `M ${p.x} ${p.y} C ${bendP.x} ${bendP.y} ${bendQ.x} ${bendQ.y} ${q.x} ${q.y}`,
    middle: { x: (p.x + 3 * bendP.x + 3 * bendQ.x + q.x) / 8, y: (p.y + 3 * bendP.y + 3 * bendQ.y + q.y) / 8 },
  }
}

/** A long table name in two lines, or more when `max` asks for it, split between its words. */
export function nameLines(name, max = 19) {
  if (name.length <= max) return [name]
  const words = name.split(/(?<=[a-z0-9])(?=[A-Z])/)
  const halves = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(''), words.slice(i + 1).join('')])
  const longest = (lines) => Math.max(...lines.map((line) => line.length))
  const [best] = halves.sort((a, b) => longest(a) - longest(b))
  if (!best || longest(best) <= max) return best ?? [name]
  return words.reduce((lines, word) => {
    if (lines.length && lines.at(-1).length + word.length <= max) lines.push(lines.pop() + word)
    else lines.push(word)
    return lines
  }, [])
}
