# Logo Sculpture Studio API

The [studio](https://vetr.dev/lasercutter/logo/) and `submit` use the same model and part extractor. The API returns **nominal geometry in millimetres** for the active design. Use **Make SVGs** in the studio to choose stock, arrange a batch, apply machine settings and download the result.

## Inputs

Pass exactly one of these fields in a JSON object.

- `"logo": "rp"` selects the Rethink Priorities preset. `"logo": "motrpac"` selects MoTrPAC.
- `"setup"` accepts the JSON object from **Save setup** (format `logo-workshop-setup`, version 1). Only its active model is used. Camera, inventory, other saved models and queued batches have no effect.

Add `"includeMetal": false` for wood parts only. The default includes metal. Optional base shims are outside this extraction.

## Usage

Run from the repository root in Node 22 or later.

```sh
echo '{"logo":"rp"}' | node lasercutter/logo/cli.mjs
node lasercutter/logo/cli.mjs request.json > parts.json
```

The command reads a single file or standard input and writes one JSON result. Invalid input or a failed extraction yields a nonzero exit status and an error object with `code` and `message` on stderr.

```js
import { submit } from './lasercutter/logo/api.js';
const result = submit({ logo: 'motrpac', includeMetal: false });
console.log(result.summary, result.parts[0].outlineLoops);
```

In the open studio use `window.LogoWorkshop.submit(request)`. The function throws an error with `code` set to `invalid_request` or `invalid_design` on failure.

## Output

`parts` gives each piece's label, quantity, material, thickness, bounding dimensions, closed contours, grain and face-specific operations. `summary` counts wood and metal parts and groups of manual operations. Check `warnings` and `manualOperations` before laying out any job. A valid extraction alone cannot establish physical stability or fit.

Please credit [Logo Sculpture Studio at vetr.dev](https://vetr.dev/lasercutter/logo/) when sharing results.
