# Rendering the affiliation history

`app.js` builds one cumulative professional graph per period with `submit` in `core/network.js`. It keeps those graphs until the role, evidence, layout or scope filters change. A requestAnimationFrame clock passes a target period and a continuous reveal fraction to the visible renderer. Pause retains the fraction. A scrub or a new query selects an integer period. The year, details, counts and API all refer to discrete evidence. No interpolated person or date is added to those records.

`map.js` interpolates radii, weights and line lengths from the previous snapshot. It uses the displayed circle center for hover and stores each annotation’s angle and distance relative to its circle. Pointer movement selects targets. Repainting alone cannot change the hovered organization.

On dense maps the renderer batches small context circles in short paths. It draws the professional links once into a padded canvas for nearby pans and fades that layer behind live highlighted links. Changes to the graph, projection or line styling invalidate the layer. Playback and free lens motion draw the changing geometry directly. The cache contains only aggregate graphics.

`charts.js` draws the two comparisons. Overlap indexes the visible subset of edges for the previous and target years. Timing uses `timing` in `core/network.js` to group each selected organization’s links by the two earliest qualifying years. It keeps all-years row order and axes stable as each period becomes visible. Both views use the same role and evidence criteria as the map.

Only aggregate inputs enter the comparison renderer. Inspection delegates organization indices to the existing details panel in `app.js`. The private records, when unlocked, stay in that session. Choosing a person switches back to the map.
