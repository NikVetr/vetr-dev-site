# Guide rigs: vendored runtime

Pipsqueak, Monte and Carlo, drawn as live Canvas geometry, from Nik's guide-rig package, revision 45 (player 2.3.1, barrier scenes 1.5.0). The character renderers include the site's optional native power animation. The other runtime files match the package. The package's README, preview studios, tests, exports and design references stay out of the site. The offer uses the card-pull scene. A peeking guide can release one paw to point using the authored gestures. The website coach stays in the original package.

Do not edit these files by hand. To update, copy the new revision's runtime files over these, check their hashes against its `PACKAGE-CONTENTS.json`, then apply the [footer power patch](../../scripts/guide-rig/footer-powers.patch) with `patch -d shared/guide-rig -p1 < scripts/guide-rig/footer-powers.patch` from the site root. Update the shipped-file hashes below. `shared/tutorial/rig.js` loads them on demand; see `shared/tutorial/README.md`.

| File | Bytes | gzip | SHA-256 |
| --- | ---: | ---: | --- |
| `guide-rig.js` (player) | 21895 | 6114 | `1d478d2a089e0620f52d8967b9bdf24805efd728ba3e3c961795c428531423d9` |
| `guide-rig.css` | 167 | 150 | `c968135be3f1e776c66ce71d3811d0d7680092f2f632ab50d1a6838f6cd8bf6a` |
| `cat-head.js` (Monte and Carlo's heads) | 15414 | 5168 | `90225c79c7057413363cd6c7d18ae1de1a2ed9fcd7bd50272fca7f89d8f956ba` |
| `pipsqueak.js` | 41811 | 14732 | `fc24db1a26e965700dd1ef0d207addd1d66d9bc7005dba8390e6a0f3eabd9cc1` |
| `monte.js` | 39551 | 13690 | `523533d155539810a1d9edcf190cc2e34133b97ae6728c6f65eedaa0dcd366e4` |
| `carlo.js` | 37051 | 12612 | `ccb8b0b1990680498faf598a24e609d8cbeadc601d0e774c04fba4502e3fb02c` |
| `barrier-scenes.js` (edge entrances) | 35533 | 10397 | `78e80eaefc3213a46a668a4fe51e6823d02bfa0bd9dedc4f83eea42143df283c` |
| `guide-behaviors.js` | 33825 | 9743 | `028591760885975772ed40b60a72a7fd1f03aeaee3b9eafce041556f096fbd99` |
| `tutorial-scenes.js` | 12054 | 3848 | `82e65003860c0cf9f566946e1d194ba5c4f6ab45671df0ed4a350c217b4b38ed` |

The offer loads the player, the character and the barrier scenes. Cats also load `cat-head.js`. Starting a tour loads the gesture definitions. Accepting an animated offer also loads the card scene.
