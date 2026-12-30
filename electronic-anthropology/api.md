# Electronic Anthropology API

From this folder with Node 22 or later, run

```sh
echo '{"scope":"core","through":2025}' | node cli.mjs
```

Or call `window.ElectronicAnthropology.submit({scope:"core", through:2025})` after loading the network. Both return 63 represented families and 117 professional links for this example.

| Input | Values | Default |
| --- | --- | --- |
| scope | `core` (tiers 1–3), `adjacent` (Core plus both adjacent groups) or `all` (all archive records) | `adjacent` |
| tiers | Array of `explicit`, `origin`, `comparison`, `institutional`, `specialist`, `outside`, `unclear`, `unknown` | All in scope |
| causes | Array of `community`, `priorities`, `ai`, `animals`, `health`, `risk`, `reasoning`, `climate`, `unknown` | All in scope |
| kinds | Array of `community`, `group`, `research`, `funding`, `careers`, `delivery`, `company`, `program`, `unknown` | All in scope |
| layout | `smacof` (2D), `smacofSphere` (2.5D), `smacof3`, `tsne2`, `tsne3`, `force2` or `force3` | `smacof` |
| through | Integer 2010–2026, or `all` to include undated evidence | `all` |
| commonDay | Boolean. Require a shared day of evidence. Here `through` selects one calendar year, 2010 includes earlier dates, and `all` takes the union across dated windows. | false |
| omit | Array of organization indices to remove from both endpoints and roster counts | [] |
| roles | Array of `staff`, `leadership`, `board` or `other`, or a preset from `all`, `teamBoard`, `team`, `leadershipBoard`, `leadership`, `board` | `all` |
| excludeIndexed | Boolean | false |

For example, `{"commonDay":true,"roles":"board","through":2025}` counts a person once per pair with an overlapping role on a supported day in 2025 and a board role on at least one side of that overlap. Single observations qualify for one day. This mode always excludes index-only roles and undated personal paths. The first-record Timing chart requires cumulative evidence.

Import `connectivity(graph)` and `evidenceCoverage(data)` from `core/experiments.js`. Connectivity returns the represented node count, link count, largest component size, number of components (including isolates), isolates and number of distinct unordered pairs connected by any path. It uses the full professional projection before rendering. Coverage returns all-years roster size, people with a year marker, people with evidence beyond an index, people with a supported day, and latest supported year (zero if absent) by organization index.

In a private script, pass a fresh People projection to `filterPeople(graph, minimum, omittedPersonIndices)` from `core/people.js`. This removes the named people from the graph and drops links below the minimum number of shared organizations, then recalculates degrees and weighted links. It retains the original node indices and underlying records. Keep the returned graph private.

Organization filters intersect. Values inside one array are alternatives and an empty array selects no organizations. Both ends of a link must match. For example, `{"tiers":["explicit","origin","comparison","institutional"]}` includes Core and institutional ties. The older filter `{"tiers":["adjacent"]}` selects the union of `institutional` and `specialist` without Core. The response distinguishes those two values. Only `scope:"all"` includes records outside the criteria, unresolved cases and unassessed records. These have `unknown` as their type and cause.

Filtering recomputes network metrics. Each node includes `tier`, `kind`, `causes`, `reason` and, where available, a primary `source`, further URLs in `also`, `host` and evidence `period`. The group label is the first listed cause. See the [tier definitions](README.md#choosing-organizations).

For example, `{"roles":["staff","board"]}` accepts either role. An empty array returns no links. The `team` preset includes staff and leadership. At least one endpoint of each link must have a selected role. Both must have eligible affiliations. Node roster counts include all eligible roles and supply the overlap denominator. A response contains `through`, `count`, `nodes` and `edges`. The node array retains all archive indices across scopes. The `included` flag records membership before applying year and evidence filters. Nodes outside the coordinate bank have zero coordinates. Filter to `people > 0` for the represented families counted by `count`. A link's `a` and `b` are zero-based indices and `weight` counts shared people. Node `degree` counts neighbors. `strength` sums weights. For represented families, `katz` solves `c = 1 + β W c` using the symmetric weights and the archive’s fixed β of 0.004116497549871457. Inactive nodes have zero scores. See [data notes](README.md) for scope and limitations.

The response includes `layout` and node coordinates `x`, `y` and `z` before the camera, lens or hover adjustments. Two-dimensional layouts return zero depth. The CLI reads JSON from a file argument or stdin. Failures exit 1 with `{"error":{"code":"invalid_request","message":"…"}}` or `load_dataset` on stderr. The browser throws an Error on invalid requests. The API returns professional counts only.

For `smacofSphere`, each coordinate triple is the matching `smacof3` vector divided by its Euclidean length. The result lies on the unit sphere. A zero or invalid vector raises an error. The camera and filters leave these directions unchanged.

For a first-year comparison, call `window.ElectronicAnthropology.timing({scope:"core"},11)` or import `timing(data,request,org)` from `core/network.js`. The third argument is the anchor organization index. The result is a list of professional neighbors with `peer`, `total`, `counts` and `years`. Counts give anchor earlier, same year, peer earlier and undated in that order. The year cells contain `x` for the anchor, `y` for the peer, `count` and the zero-based `order` index into counts. Each cell’s `arrivals` lists [period, count] pairs for when connections first meet the role filter. The two affiliation years stay fixed even if a matching role comes later. The first period includes records through 2010. The value 2027 is a sentinel for undated evidence. Each person counts once per pair. The Overlap view uses the ordinary graph response, dividing each edge weight by the row node’s people for shares.

For direct module use, parse the files under `data/` as in `cli.mjs`. Attach `data.layouts` and `data.organizations = organize(data, catalog, focus)` from `core/catalog.js` before submitting a request or inspecting filtered records.

For authorized research in a local script, import `decryptResearch` and `inspectPeople` from `core/research.js`. Pass `decryptResearch(data, password, file)` the parsed public data, the private view password and the encrypted file as an ArrayBuffer. It returns a promise for the research records and rejects an invalid key or mismatched dataset. Keep the password out of shell history and logs.

`inspectPeople(data, records, request, a, b = -1, kind = 'all')` applies the same request filters to one organization index or two distinct indices. The result contains qualifying person indices in `people`, role observations by person in `left` and `right`, disclosed personal paths in `paths` and a map of qualifying periods keyed by shared person in `arrivals`. A single organization shows its full eligible roster. Resolve indices against `records.names`. The path filter accepts a disclosure type, an array of types, `all` or the empty string to omit disclosures. Dated frames always omit personal paths.

Import `neighborhood(graph, id)` from `core/network.js` with a graph from `submit` and a represented organization index. The function counts other represented organizations at successive unweighted professional distances in `hops`, starting at one step, and those with no path in `unreachable`. It returns the number of `connected` neighbor pairs, the number `possible` and their ratio as `clustering` (null below two neighbors).

For unlocked data only, `indexPeople(records)` from `core/research.js` creates a directory keyed by the same person indices, including names without roles. Compare `searchKey(text)` with each person's `key` for normalized lookup. `tracePerson(data, directory, request, id, kind = 'all')` returns qualifying `roles` by organization, highlighted `nodes`, professional `edges`, personal `paths` and relevant `disclosures`. Each professional pair has weight one. Personal weights count qualifying paths involving the selected person. Each disclosure appears in both participants' traces. The browser's public API never exposes the directory.

Import `adjustedOverlap(shared, left, right)` from `core/network.js` to reproduce the size-adjusted Overlap matrix. Inputs are nonnegative integer counts of shared people and both full eligible rosters. The result is the shared count divided by the geometric mean of the roster sizes, or null for a missing roster. Impossible counts throw an error.

For an unlocked directory, import `peopleMap(data, directory, request)` and `sharedOrganizations(graph, a, b)` from `core/people.js`. Use the same scope, organization, year, role and evidence fields as `submit`. The result uses person indices for node IDs and edge endpoints. Each node's `affiliations` maps organization IDs to eligible role rows. The renderer's `people` field counts those organizations. `count` excludes people without eligible records. Each pair's weight equals the length of `sharedOrganizations`, which requires two distinct valid IDs. The layout is a packed roster view. Reuse `peopleLayout(data, directory, request)` as the fourth argument only when varying the year. These functions operate on private inputs in memory and are absent from the browser's public API.

## Aggregate studies

Read `data/stories.json` and pass it with the assembled dataset to `checkStudy(data,study)` in `core/stories.js`. It rejects mismatched datasets, catalog assignments and incomplete simulation draws. Each entry in `study.paths.all` or `study.paths.work` is keyed by two distinct primary cause codes. For example, `study.paths.all.animals.ai` gives the number of people in animal welfare and the counts shared with AI, split into first cause earlier, second cause earlier, tied and undated. The denominator includes people with no AI record.

`followUp(data,{minimum:5,sameCause:true})` returns ten rows for starting years 2014–2023, each with the number of organizations and the linked and unlinked pair totals and gains three years later. The optional minimum is a positive integer defaulting to one. Same-cause matching defaults to false. Both filters apply at the starting date. The function uses the public dated projection only.

`timingWindows(data,options)` adds three comparisons. `bands` groups by the size bands of the smaller and larger rosters and whether the primary causes agree. `exact` uses exact sizes instead. `research` adds the number of endpoints among the original 38 records to the banded grouping. Each comparison returns the number of groups containing both linked and unlinked pairs, retained counts and both rates standardized to the retained linked pairs, or null when no group qualifies. `coverage` gives raw totals and gains by zero, one or two original endpoints.

`lineageCounts(submit(data),ids)` returns Core pair counts, total shared-person counts and counts beyond the first person for pairs with zero, one or two endpoints among the selected IDs. Each simulation model's `strength.core` and `strength.narrow` give observed pair counts, simulated means and middle 95% ranges in four disjoint bins of shared people (1, 2–4, 5–9, 10+). Cause models also return `weighting` summaries for equal person weights, equal pair weights and any shared cause tag, in that order.

`pathComparison(study.tags,records.roles,a,b,sample,wider)` returns `matches` for local inspection and `totals` for publishing. The `all`, `board`, `staff` and `work` samples successively exclude other roles, board roles and index-only observations at both ends. `missingFirst` and `missingSecond` count people missing only that field's year. Both are included in `undated`. With `wider=true`, each organization may match on any tag and those tagged with both selected fields are dropped from both sides. Public tables are in `study.paths[sample][a][b]` and `study.wider[sample][a][b]` respectively. Each `maxLoss` is the greatest decrease in the intersection when dropping one organization in field `a`. Reverse the order to check field `b`.

`distribution(study.both.core[2])` returns the observed sum of shared people over Core pairs plus the simulated mean and the 2.5th and 97.5th percentiles. Indices 0 and 1 give people with multiple memberships and distinct organization pairs. Choose `narrow` for tiers one and two. Models are `base`, `type`, `field`, `both` and `omit` (both matches, omitting the six highlighted records).
