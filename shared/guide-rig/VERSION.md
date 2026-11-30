# Guide rigs: vendored runtime

Pipsqueak, Monte and Carlo, drawn as live Canvas geometry, from Nik's guide-rig package, revision 45 (player 2.3.1, barrier scenes 1.5.0). These are unchanged copies of the package's runtime files. The package's README, preview studios, tests, exports and design references stay out of the site. The offer uses the card-pull scene. A peeking guide can release one paw to point using the authored gestures. The website coach stays in the original package.

Do not edit these files by hand. To update, copy the new revision's runtime files over these, check their hashes against its `PACKAGE-CONTENTS.json`, and update the table. `shared/tutorial/rig.js` loads them on demand; see `shared/tutorial/README.md`.

| File | Bytes | gzip | SHA-256 |
| --- | ---: | ---: | --- |
| `guide-rig.js` (player) | 21895 | 6114 | `1d478d2a089e0620f52d8967b9bdf24805efd728ba3e3c961795c428531423d9` |
| `guide-rig.css` | 167 | 150 | `c968135be3f1e776c66ce71d3811d0d7680092f2f632ab50d1a6838f6cd8bf6a` |
| `cat-head.js` (Monte and Carlo's heads) | 15414 | 5168 | `90225c79c7057413363cd6c7d18ae1de1a2ed9fcd7bd50272fca7f89d8f956ba` |
| `pipsqueak.js` | 41408 | 14537 | `6f6d7632bce9b0620d1cc95ad813fe43f44f78c7c119915a5dfbdbda179e8f32` |
| `monte.js` | 39273 | 13442 | `d3555f71d4a89a7090eaa158672b3646ad5e9062fdc657c762f1d6d5825399c8` |
| `carlo.js` | 36677 | 12533 | `7f14adf07cf1c8b0c42b1052867d89ab8b478ac5126db27c5e03f1472baacb17` |
| `barrier-scenes.js` (edge entrances) | 35533 | 10397 | `78e80eaefc3213a46a668a4fe51e6823d02bfa0bd9dedc4f83eea42143df283c` |
| `guide-behaviors.js` | 33825 | 9743 | `028591760885975772ed40b60a72a7fd1f03aeaee3b9eafce041556f096fbd99` |
| `tutorial-scenes.js` | 12054 | 3848 | `82e65003860c0cf9f566946e1d194ba5c4f6ab45671df0ed4a350c217b4b38ed` |

The offer loads the player, the character and the barrier scenes. Cats also load `cat-head.js`. Starting a tour loads the gesture definitions. Accepting an animated offer also loads the card scene.
