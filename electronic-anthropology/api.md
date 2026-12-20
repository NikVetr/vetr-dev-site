# Electronic Anthropology API

From this folder with Node 22 or later, run

```sh
echo '{"scope":"core","through":2025}' | node cli.mjs
```

Or call `window.ElectronicAnthropology.submit({scope:"core", through:2025})` after loading the network. Both return 32 represented families and 47 professional links for this example.

| Input | Values | Default |
| --- | --- | --- |
| scope | `core` or `all` | `core` |
| through | Integer 2010–2026, or `all` to include undated evidence | `all` |
| roles | `all`, `teamBoard`, `team`, `leadershipBoard`, `leadership`, `board` | `all` |
| excludeIndexed | Boolean | false |

Team includes staff and leadership. The filter applies at both ends. A response contains `through`, `count`, `nodes` and `edges`. The node array preserves the fixed scope and coordinate system. Filter to `people > 0` for the represented families counted by `count`. A link's `a` and `b` are zero-based indices and `weight` counts shared people. Node `degree` counts neighbors. `strength` sums weights. For represented families, `katz` solves `c = 1 + β W c` using the symmetric weights and the archive’s fixed β of 0.004116497549871457. Inactive nodes have zero scores. See [data notes](README.md) for scope and limitations.

The CLI reads JSON from a file argument or stdin. Failures exit 1 with `{"error":{"code":"invalid_request","message":"…"}}` or `load_dataset` on stderr. The browser throws an Error on invalid requests. The API returns professional counts only.
