# Guide rigs: vendored runtime

Pipsqueak, Monte and Carlo, drawn as live Canvas geometry, from Nik's guide-rig package, revision 45 (player 2.3.1, behaviors 1.1.0, barrier scenes 1.5.0). These are unchanged copies of the package's runtime files. The package's README, preview studios, tests, exports and design references stay out of the site. The push-and-pull card scene (`tutorial-scenes.js`) is left out because no tour uses it, and so is the website coach (`guide-coach.js`): it tries eight spots touching the target and avoids controls but not text, so `shared/tutorial/placement.js` places the guides instead, with the same gestures.

Do not edit these files by hand. To update, copy the new revision's runtime files over these, check their hashes against its `PACKAGE-CONTENTS.json`, and update the table. `shared/tutorial/rig.js` loads them on demand; see `shared/tutorial/README.md`.

| File | Bytes | gzip | SHA-256 |
| --- | ---: | ---: | --- |
| `guide-rig.js` (player) | 21895 | 6114 | `1d478d2a089e0620f52d8967b9bdf24805efd728ba3e3c961795c428531423d9` |
| `guide-rig.css` | 167 | 150 | `c968135be3f1e776c66ce71d3811d0d7680092f2f632ab50d1a6838f6cd8bf6a` |
| `cat-head.js` (Monte and Carlo's heads) | 15414 | 5168 | `90225c79c7057413363cd6c7d18ae1de1a2ed9fcd7bd50272fca7f89d8f956ba` |
| `pipsqueak.js` | 41408 | 14537 | `6f6d7632bce9b0620d1cc95ad813fe43f44f78c7c119915a5dfbdbda179e8f32` |
| `monte.js` | 39273 | 13442 | `d3555f71d4a89a7090eaa158672b3646ad5e9062fdc657c762f1d6d5825399c8` |
| `carlo.js` | 36677 | 12533 | `7f14adf07cf1c8b0c42b1052867d89ab8b478ac5126db27c5e03f1472baacb17` |
| `guide-behaviors.js` (29 tutorial actions) | 33825 | 9762 | `028591760885975772ed40b60a72a7fd1f03aeaee3b9eafce041556f096fbd99` |
| `barrier-scenes.js` (edge entrances) | 35533 | 10397 | `78e80eaefc3213a46a668a4fe51e6823d02bfa0bd9dedc4f83eea42143df283c` |

All eight come to 224192 bytes (69145 gzip together). A page loads only what it shows: the player, one character (with `cat-head.js` for a cat) and the barrier scenes, which both the first-visit offer and the guide peeking from behind a tour panel use. `guide-behaviors.js` (the 29 tutorial gestures) stays vendored as shipped but nothing loads it since the guides moved behind the panel.
