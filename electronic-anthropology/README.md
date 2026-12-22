# Electronic Anthropology

Explore recorded affiliations among effective altruism organizations and their neighbors. Serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1` and open [the page](http://127.0.0.1:8000/electronic-anthropology/). No build or server-side data processing is needed. The URL is public and deliberately absent from the site directory and sitemap.

**Play** accumulates organizations and connections through each year. The first frame groups 2010 and earlier. The final **All years** frame includes undated evidence. Scroll over the timeline to step, drag the map to pan and scroll over the map to zoom. Hover to magnify. Use **Find** or click a node to pin it. Only lines incident to that pin respond to hover or clicks. Select a connected line or a neighbor in **Links** to inspect the pair.

The year and totals describe the snapshot being revealed. Pause and resume at any point. Circles grow at first qualifying evidence, which can come years after founding. New links grow inward from both organizations. Moving highlights also mark increases in an existing overlap. Within-year animation order is illustrative. Labels glide around their circles when space changes.

The top-right **Animations** switch uses the shared vetr.dev preference. It follows the device until you choose On or Off. On overrides a browser request for reduced motion, including on Windows. Off skips the lens and interpolation. Playback still advances. The choice persists across visits when browser storage is available.

Pin an organization for its professional network plots. On a small screen open **Network plots**. Direct links tracks cumulative degree. Shortest paths counts other represented organizations by the fewest unweighted professional links needed to reach them, grouping distances of three or more. None counts those with no path. Local clustering is the fraction of all pairs of distinct neighbors that share at least one person. It is undefined below two neighbors. A single person with three affiliations can create a complete triangle.

On a desktop the right-hand settings panel stays visible during inspection. Drag 3D views to rotate or Shift-drag to pan. Fit resets orientation and zoom. The lens labels nearby nodes as space permits. If neighbors fall outside the viewport, hovering holds the circle's center at its displayed position while scaling the projected distances to its neighbors by one common factor. Moving to a pulled-in neighbor anchors it where you found it. Both effects can be disabled for distance comparisons. Node area and edge width have independent linear, square-root and log transforms. The sliders multiply node diameter and line width.

Hover for 125 ms to focus. Click to keep the lens, highlighted connections and pulled neighbors in place while reading the details. Click a connected line to lock it. Click it again or press Escape to return to the organization. Clicking open space releases the lock and eases the neighbors back. With animations on, unrelated links fade over 750 ms. Clicks respond immediately. Adjust **Radius** to change the area of the hover lens, **Warp** to spread positions and **Zoom** to enlarge circles. Radius starts at 100%, Warp and Zoom at 10%. **Show bubble boundary** starts off. Solid lines blend endpoint colors. Dashed lines include pink at the center. To keep the full map responsive, single-person peripheral links in the background sample five color steps. Focused links use continuous gradients. Turn off **Blend endpoint colors** to use neutral professional lines and pink personal paths.

## Comparing organizations

Use **Map**, **Overlap** or **Timing** in Settings. All three share the timeline, role and index-only filters. Both comparison charts use professional links. Choose **Inspect pair** for details and, with the private link, evidence. Select a person to return to the map. The chart supports pointer selection, arrow keys and Enter.

**Overlap** shows shared people in a matrix ordered by group. **Share of row roster** divides each count by the recorded people in its row organization. Read both mirrored cells to compare denominators. A dot marks a missing roster, a pale cell marks zero shared people, and a colored diagonal marks the organization itself. The selection defaults to 38 organizations, or 15 in narrow panels. It includes your selected pair and fills the remaining places by all-years weighted links under the same filters. Use **Find** to bring a particular organization into the matrix. Select a cell and **See timing** to compare its dates.

**Timing** centers the pinned organization or the one with the highest all-years weighted links. Choose another in **Compare with**. Bars extend from the first qualifying record to the playhead. Each curved strand groups the people whose connection first qualifies in that column. A later appointment to a selected role can place someone in a later strand than their two first affiliations suggest. Thicker lines represent more people. A person can appear in several rows. Within-year spacing separates lines and encodes no dates. The shaded **?** column holds undated evidence. The bars track cumulative coverage and cannot establish when organizations existed, how long anyone worked there or whether someone moved between them.

Click a strand or its dot to lock it. **Inspect strand** shows just those people and their roles at both ends with the private link. Click the strand again or click empty space to release it. Up and down choose rows, left and right choose strands, Enter selects and Escape releases. Click a name or **Year grid** to compare first years. The grid preserves pre-2010 dates, with circle area proportional to the number of people. Rows and axes remain fixed through playback.

## Private research view

Open the private link on any device or paste it under **Settings → People & personal relationships**. **Find** (/) searches organizations in the current view and everyone in the unlocked directory, including people without recorded roles. Choose **People** to search names alone. Search ignores letter case and accents and accepts name parts in either order. The directory and queries stay in the tab.

Pin an organization or select a line to open its **People** table. Select a name to map their connections. Expand the role to see titles, dates of evidence and source links. For a pair, both organizations must qualify. **Personal** lists disclosures in All years. On a single organization this includes disclosures for which only one participant has an organization in the dataset. On a pair it shows paths between people with qualifying roles at opposite ends.

Hover over a line connected to the pin to preview the matching names and roles under the active filters. Scroll while pointing at the line to read a long preview. Click for sources. Professional arrows order the earliest qualifying years at the two organizations. A tie or a missing date leaves the order unknown. Personal descriptions retain the source’s direction regardless of which end is pinned. Symmetric reports use ↔. Treat these reports as provisional.

Selecting a person shows only lines supported by that person's records. Rings mark their own affiliations. Every pair of those affiliations contributes one solid link. Dashed lines join their affiliations to those of another person through a disclosed relationship. They can coincide with solid links. The graph expands from Core to All when their all-years record extends beyond Core. Year, evidence, role and disclosure filters remain active. Use **Show all roles and years** to include all organizations, years and professional evidence. **View on map** hides the phone panel. **Fit** frames the highlighted nodes. Opening an organization returns to aggregate links, with a shortcut back to the individual. The graph totals, circle sizes and professional metrics still describe the filtered network.

Treat the link as a password. Anyone with it can read the entire research extract. The fragment carries the decryption key. The page clears the fragment, fetches the encrypted file, and decrypts it in the browser. Use **Lock private view** or reload to return to the aggregate graph. Keep a separate copy of the original link. Devices, browser history or services used to share the link may retain it.

To generate a new encrypted extract, install Python's `cryptography` package in the preparation environment and choose an unused path outside the site for the new link.

```sh
python3 prepare.py ~/Downloads/ea_network_expansion23_bundle.zip \
  --results ~/Downloads/research-results.zip --dispatch ../tmp/electronic-anthropology-research \
  --research-link ~/Downloads/electronic-anthropology-private-link.txt
```

This replaces `data/research.bin` using a fresh AES-256-GCM key, a 12-byte nonce and the dataset fingerprint as associated data. Only the ciphertext file belongs in the site. To retire remote access remove the encrypted file from the deployment. Old links can still unlock copies of their matching file, including copies in Git history.

To refresh the same dataset for existing link holders use `--reuse-link` with their link file. The exporter checks that it unlocks the current file and generates a new nonce. Relationship evidence groups preserve the individual disclosure URLs, source type, locator when available and supplementary URLs. Treat reported identities, roles and relationships as provisional. External links may move or require access.

## Data and interpretation

From this folder regenerate the combined projection and encrypted extract for the current private link with Python 3.10+ and `cryptography`. Keep the existing public and encrypted data together until the exporter verifies the link. The dispatch directory supplies the original `ownership.csv` and `assignments/R01/WORKLIST.csv`.

```sh
python3 prepare.py ~/Downloads/ea_network_expansion23_bundle.zip \
  --results ~/Downloads/research-results.zip --dispatch ../tmp/electronic-anthropology-research \
  --reuse-link ~/Downloads/electronic-anthropology-private-link.txt
```

The importer checks the Expansion 23 manifest, the exact research ZIP digest, packet ownership, progress, source and observation joins, and section totals. The graph adds 3,467 source observations from **add** and **confirm** claims with reviewed or partial progress, a known family, a consistent person and organization reference, direct, archived or secondary evidence, a locator, support and an identity basis. It excludes planned and future assertions. For timing it uses the reported start, otherwise a dated observation or endpoint, otherwise the upper year of a simple bounded reporting window. Free-form windows without a usable bound enter only in All years. Citations retain the original precision and limitations. Other roles include broad program participation and pledges.

Open the private **People** table and expand a role for its research notes. **Outside the graph** on a person lists the remaining 1,303 claims, including proposed corrections, disputes and unmatched families. Affected baseline observations carry a review flag. No person IDs were combined or roles silently removed. **Rosters** in All years covers 45 sections at 15 organizations. The 540 printed entries remain transcriptions with their own sources and limitations. Handoffs and search logs stay in the original ZIP.

The dataset fingerprint binds the updated projection to this research release. Prior counts-only overlays have different pattern indices. Add `--private` with an unused filename outside this checkout to write a matching overlay.

The optional `--private` output is a separate counts-only overlay. Open it through **Settings → People & personal relationships → Open local file**. It contains counts of disclosed paths by organization pair, role patterns and type. Both the counts-only overlay and public JSON omit person identifiers and source URLs. Keep local overlays out of Git and public hosting. One relationship can support multiple paths. Its date and status can be unknown. Paths are drawn only in All years and are excluded from professional metrics.

The professional source is `analysis/results/round23/current_adjudicated_role_audit.csv`. Group observations by stable person ID and organization family. For each role layer take the earliest year of supported activity, using the end of the possible window if there is no guaranteed point. Missing bounds enter only at All years. Repeated positions and sources count once per person and family under each filter. A professional pair enters when the same person has an eligible observation at both ends and the selected role at either end. For a personal path either participant can provide the match at their respective organization. Each endpoint must independently pass the evidence filter. Role filters act on connections. Full eligible rosters supply node sizes and denominators for shares. This measures cumulative recorded affiliations. It does not establish simultaneous service, a career move or decision authority.

The public representation aggregates those counts using common date patterns. Each pattern holds years for staff, leadership, board and other roles, then the same four without indexed-only evidence. Zero denotes no observation, and 2027 encodes All years. Each node holds the family name, group index, full-map coordinates, pairs of pattern index and count, then the core coordinates when available. Links are sorted groups of five numbers giving two family indices, their two pattern indices and a count. There is no key for linking people across pairs.

The default coordinates and groups come from the retained Expansion 22 SMACOF exports. The 38-family view uses direct overlaps. The full layout uses Katz proximity and reached its iteration cap. Distances are approximate. The follow-up keeps these reference coordinates and the original Katz attenuation. Counts, centrality and the nearest-neighbor check use the updated links. Node metrics use the selected scope and the current release. The dated history is sparse and source coverage is uneven.

## Alternative layouts

Choose **SMACOF · 2.5D sphere** to project the centered 3D fit radially onto a unit sphere. This view preserves directions and removes variation in distance from the center. Lines are chords. Faint nodes lie on the far side. Drag to rotate, Shift-drag to pan or use **Find** to turn an organization toward you. Overlap in the screen projection can hide a large angular separation. The nearest-neighbor check uses distances between the projected points in three dimensions, which rank neighbors in the same order as great-circle distance.

To reproduce the frozen layouts, prepare the Expansion 23 baseline in a separate working copy with only the archive argument, then run `Rscript layouts.R` followed by `uv run --python 3.12 smacof3.py` to regenerate `data/layouts.json`. The published force and t-SNE coordinates used R 4.6.1, igraph 2.3.4, Rtsne 0.17 and jsonlite 2.0.0. The Python script pins its dependencies inline. Each scope uses all years and all professional roles. Changing filters preserves positions. The browser projects 3D coordinates orthographically.

Metric SMACOF in 3D uses the same dissimilarities as the 2D maps, with off-diagonal distances equal to one divided by the square root of one plus affinity. Core uses direct shared-person weights. All uses the full Katz affinity matrix with the archive's attenuation. Core takes the lowest raw stress of four starts. All starts from the archived 2D coordinates with seeded depth. Each result is rotated to align with its 2D map and scaled uniformly for display. Stress-1 was 0.234 for Core (336 iterations) and 0.352 for All (310 iterations). Lower overall stress need not improve nearest-neighbor link recovery.

Fruchterman–Reingold uses shared-person counts as attraction weights. Each disconnected component is fitted separately. The five small components in All sit beside the main component. t-SNE uses nearest neighbors by the square root of one minus binary roster cosine similarity. The cosine is shared people divided by the geometric mean of the two recorded roster sizes. Perplexities are 5 in Core and 15 in All. Sparse rosters have many ties, including zero overlaps. Tie breaking is seeded. Neither global spacing nor an apparent cluster establishes a real-world relationship.

The help table compares each organization's closest other organization by Euclidean distance in the saved coordinates to the all-years professional edges. It measures local adjacency in the fitting data. Camera rotation, lens distortion, filters and personal paths do not enter this check.

## Development

See [Rendering the affiliation history](docs/architecture.md) for playback and comparison data flow. Both the browser and [JSON CLI](api.md) use `core/network.js`. The UI holds annual summaries for the selected filters. Canvas rendering runs on demand. Run `node --test tests/network.test.mjs`, `tsc -p tsconfig.json`, `node tests/browser.mjs`, `node tests/animation.mjs`, `node tests/charts.mjs`, `node tests/lock.mjs` and `node tests/people.mjs` from this folder. The browser scripts use the site's Playwright runner. The people test uses fictional records encrypted with a temporary key. No dependencies need to be installed in this folder.
