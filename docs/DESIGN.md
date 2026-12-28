# Design

The site does one thing: it shows how standard D365 Finance & Operations processes run, which tables are behind them,
and how those tables connect. The design has to make that quick to find and easy to trust.

## Idea: a line map

A process is a line, a stage is a stop. A visitor meets the line inside a process, one at a time.

- Every process has its own colour (`--line`). Lines, stops, the small ring next to a name and the boxes in a diagram use it.
- A main stage is a large ring. An optional stage is a small faded ring (`--line-dim`), and the line stops short of it:
  the difference shows without reading.
- In the path finder a table is a stop. Under the tables every join is written in full, `Table.field = Table.field`.
- Everything else is neutral: ink, greys, one blue for links, amber for pitfalls, green for a checked path.

## What comes first on each page

| Page | First | Then |
|---|---|---|
| Home | Search | One calm card per process, all on one laptop screen, and the two table tools. No lines here: eight of them at once are too much |
| Stage | Where to find it in the menu | Left: what goes wrong, what it writes, needed first. Right: the diagram and the tables. Below: the joins |
| Tables | Search and module filter | One row per table: name, what it holds, use in stages |
| Table | What it holds, its fields | Stages, relations, diagram, foreign keys, standard methods (folded) |
| Find a path | From and to | Best path first, ten paths, the rest on request |

## Rules

1. Use everyday words. "Where to find it", not "Navigation path".
2. Text is Overpass. 0xProto is for table names, field names and code, and nothing else.
3. Body text is 15px on a desktop and 16px on a phone. Nothing is smaller than 13px. Only a diagram that is slightly too wide may shrink, to 11px at the least.
4. A control is at least 44px high on a phone and about 34px on a desktop. Show much on one screen before asking to scroll.
5. Corners are 6px on controls and 8px on panels. No pill shapes.
6. A frame or a tint means something: amber is a pitfall, dark is a menu path, green is a checked path. Lists use a thin rule.
7. Colour is never the only signal. An optional stop is smaller and says "optional"; a warning says what is wrong.
8. No sideways scrolling of the page at 390px. Only a line, a filter row or a diagram may scroll on its own.
9. A table name is never cut. A long one breaks between its words (`CodeName.svelte`, `nameLines`).
10. A diagram is a tree that reads from left to right, shows the described joins first and has no crossing lines (`tests/relation-graph.mjs`). It is drawn at its real size, so it needs no zoom.
11. Light and dark are equal. Text has a contrast of at least 4.5 to 1 in both.
12. What the visitor chose is in the address (`from`, `to`, `graph`, `modules`), so a page can be shared, reloaded and left with Back.
    The path finder also keeps the last search during a visit, until Clear or a second click on its menu link.
13. A list that is already there stays until the new one is ready. Nothing blinks.

## Where it lives

- `src/app.css`: colours, type and the shared pieces (`.page`, `.with-rail`, `.btn`, `.input`, `.seg`, `.tag`, `.table-chip`).
- `src/routes/+layout.svelte`: top bar, search, bottom bar on phones.
- Everything used on one page only is in that page's own `<style>`.
