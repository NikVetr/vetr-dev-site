# The native shell

The app inside a WebView. **Nothing here is a second build of the app** — the same
files that `npm run mobile` copies into `dist/mobile` are what the shell loads, and
the only difference at runtime is whether a `Capacitor` global exists.

## What is committed, and what is not

`capacitor.config.json`, the pinned dependencies and the platform adapters under
`ui/platform/` are committed. **`ios/` and `android/` are gitignored**, which is
unusual for a Capacitor project and deliberate here: publication of this site *is*
`git push` — plain GitHub Pages off `main`, no build step — so a native project
directory at the repository root would be served to the public web. Regenerate them:

```bash
npm install
npm run android                # bundle, add/sync android/, assemble the debug APK
npm run check:android          # the emulator checks, against that APK
npm run ios -- --run           # on the Mac: bundle, add/sync ios/, build, launch in the simulator
npm run check:ios              # on the Mac: the simulator checks
```

Both build scripts run `npm run mobile` first; `webDir` is a build output, not the
source tree, so an edit to `ui/` is invisible to the shell until it has been bundled
and synced. What the generated projects need beyond Capacitor's template -- the
devtools socket in a debug Android build, the camera declaration for the beacon's
lamp on both -- the scripts write into the generated files on every run.

The Android asset packager expands the starter preview files to `face-1.svg`.
The gallery uses that path in the Android WebView. The web and iOS builds
keep `face-1.svg.gz`. The Android check loads each bundled preview before
the full sheet solve can replace it.

## The application identifier is provisional

`dev.vetr.pocketlanguageguide` is the identifier the implementation plan proposed. It
is here so the tooling has something to work with, and it is **not approved for
distribution** — §1.2 and N1 both require the owner to settle identity before
anything is submitted anywhere, and an identifier is effectively permanent once a
store listing exists. Change it before the first upload, not after.

## Plugins

Only what an implemented feature uses, all at Capacitor 8:

| plugin | used by | for |
|---|---|---|
| `@capacitor/app` | `ui/platform/shell.js` | the Android system Back press |
| `@capacitor/preferences` | `ui/platform/store.js`, `ui/platform/language-packs.js` | durable personal data and installed-language metadata |
| `@capacitor/share` | `ui/platform/shell.js` | one-way handoff of a sentence, and delivering a file |
| `@capacitor/filesystem` | `ui/platform/shell.js`, `ui/platform/language-packs.js` | temporary exports and persistent downloaded language files |
| `@capacitor/app-launcher` | `ui/platform/shell.js` | "None of these" opening the translators' own apps (Google Translate, DeepL, Papago, and Apple's Translate on an iPhone) where the phone has them; the schemes and packages it may ask about are declared by `build_ios.sh` (`LSApplicationQueriesSchemes`) and `build_android.sh` (`<queries>`) |
| local `BackgroundRecitation` | `ui/platform/recitation.js` | microphone-free full-auto practice with background audio and media controls |
| local `PhotoLibrary` (iOS) | `ui/platform/shell.js` | save an exported PNG to Photos with add-only authorization |

The active iOS scene installs the bridge controller that registers both local plugins.
The built-in `CapacitorHttp` bridge downloads pack bytes; no additional HTTP plugin
is required. Hash verification uses the bundled SHA-256 implementation on both platforms.

Exports and backups are shared from unique files in `CACHE/wanderwart-exports`.
The settings show the total size of those temporary copies and can clear them.
Cleanup skips files still being written or shared and ignores unrelated cache files,
including legacy exports outside that directory. Saved cards and personal settings
remain in Preferences. Temporary export cleanup is separate from language-pack storage.

## Starter installation and language packs

`npm run mobile` bundles English and Simplified Mandarin (`en`, `zh-Hans`). Both
directions work without an initial download, including printable cards and exports.
Only these languages' corpus rows, country names and emphasis data are installed
with the app. Their fonts include sans, serif and condensed Latin styles, Chinese
sans and serif, and both TTF and WOFF2: the layout/PDF engine measures TTF while
the display and exported SVG use WOFF2.

The smaller language-independent files remain bundled: concepts, registries,
interface translations, section and emergency labels, boards, pronunciation rules
and curated overrides, font metadata and coverage indexes. Keeping these together
lets the app list languages and settings before a language pack is installed.
Pre-rendered thumbnails and first faces are limited to the starter pair; their
trimmed `packs/gallery.json` never advertises an unavailable preview.

The current uncompressed web bundle is about **28 MiB**, of which 15.3 MiB is
starter fonts. Store downloads, installed native code and subsequent language
downloads have separate sizes. `node scripts/build_mobile.mjs` reports the current
breakdown; `node --test tests/mobile-build.test.mjs` checks the starter inventory,
both font formats, module closure and a 40 MiB size ceiling.

`scripts/native_packs.mjs` derives `dist/mobile/data/native-packs.json` from the
web's generated `data/offline.json`. Every registry language has lists of corpus
files and fonts, with each path's byte count and SHA-256. Shared Latin fonts appear
in every language's requirements so installation can deduplicate them and deletion
can retain files another installed language needs. `bundled` names the starter
files that are part of the application and cannot be reclaimed without uninstalling
it. Downloaded language files are separate from personal data and export caches.
The native marker records the inventory version; this manifest is bundled with the
app, not fetched and trusted from the network.

`ui/platform/language-packs.js` manages downloaded packs. Payloads live in
`DATA/wanderwart-language-packs/<sha256>`, with installed-language metadata in
Preferences under `wanderwart.language-packs.v1`. The manager checks the expected
size and digest before and after writing, then records installation only after all
files succeed. Shared fonts are stored once and retained while any installed pack
needs them. Starter languages cannot be deleted. Removing a downloaded pack leaves
personal cards, saved wording and settings intact. Opening a missing or corrupt
language starts a verified download automatically, with progress and a retry/cancel
dialog if the network or storage operation fails. It never downloads every language
by default.

On the first native launch, a chooser offers all languages or a checklist of selected
languages. No language is checked initially; “Download as I go” keeps the bundled
starter pair and defers other downloads until use. The choice is remembered under
`wanderwart.language-setup.v1`. Settings retains the same selected/all controls and
individual deletion. Additional-storage totals exclude existing verified-pack blobs
and count shared fonts only once. Cancellation stops after the current network file;
completed languages remain installed and uncommitted files are reclaimed.

The browser does not show this first-launch chooser. Its service worker caches
requested language data/fonts and reuses unchanged bytes without downloading again.
Settings offers Save every language and Refresh saved languages. Shell-version
updates replace shell files but retain downloaded packs. Content hashes refresh
only changed cached files; a failed refresh keeps its previous offline copy and
retries when opened, while unchanged files need no download. Explicit refresh
replaces their contents, and deletion retains shared fonts still in use.

**The asset commit must be published before distribution.** Downloads use
`https://raw.githubusercontent.com/NikVetr/vetr-dev-site/<commit>/pocket-language-guide/`.
The builder discovers the latest commit affecting `data/lang`, `data/fonts`,
`data/countries` or `data/emphasis` and pins its full forty-character SHA in the
manifest. It refuses uncommitted managed files; unrelated application-code changes
do not require another asset commit. This immutable source keeps an existing
application's downloads working when the website's current corpus changes.

A normal build makes no network check and does not publish anything. Before
distribution, verify that the pinned commit and payload URLs are publicly
available. An unpublished asset commit returns 404: the starter pair still works,
but additional downloads cannot install. Falling back to a different revision would
mix corpus versions and is deliberately refused. A build never publishes assets or
distributes the app by itself.

The full-auto player uses the tracked sources under `native/recitation/`;
`scripts/wire_recitation.mjs` registers them in each generated native project.
Android uses a foreground `mediaPlayback` service with an ongoing media notification,
audio focus, a CPU wake lock during playback, and local text-to-speech voices. Pausing
an utterance restarts that utterance on resume; a paused gap keeps its remaining time.
iOS prepares a bounded temporary AAC track containing speech and the requested silent
gaps, then plays it with `AVAudioPlayer` and the background-audio mode. Preparation
requires the app to remain foregrounded. Playback and pauses then continue independently
of WebView timers, with lock-screen pause/resume/stop controls. Both platforms pause on
audio interruption or headphone disconnection. Browser sessions and native screen-only
sessions pause when hidden and require an explicit resume. Full-auto does not request
the microphone and does not write quiz scores.

The camera is declared, not
pluginned: the beacon asks the WebView for it the way it asks a browser, only to
switch the lamp on and off, so `NSCameraUsageDescription` (iOS) and an optional
`CAMERA` permission (Android) go into the generated projects. So are the microphone and
speech recognition on iOS (`NSMicrophoneUsageDescription`,
`NSSpeechRecognitionUsageDescription`): the quiz's hands-free mode hears an answer
through WKWebView's own `SpeechRecognition`, which is Apple's recogniser, and iOS stops
an app whose page asks for either without the app having said why. Android's WebView has
no recogniser, so there the quiz says hands-free is not available rather than asking for
a microphone it could not use. The keep-awake path in `ui/platform/wake.js` uses the
browser's own `navigator.wakeLock`, which the WebView supports.

**Capacitor 8, because iOS 27 requires it.** An app built with the iOS 27 SDK must
adopt the UIScene life cycle, and refuses to launch otherwise ("UIScene life cycle is
required"); Capacitor 7's template has no scene delegate, Capacitor 8's has one and a
scene proxy in its runtime. Both platforms move together because they share one
`package.json`. Capacitor 8 also generates the iOS project for Swift Package Manager
rather than CocoaPods, targets iOS 15, and on Android compiles against SDK 36 with
Gradle 8.14.3.

## Insets: one strategy, and the thing to check first on a device

`SystemBars.insetsHandling` is **`native`** (Capacitor 8's replacement for
Capacitor 7's `adjustMarginsForEdgeToEdge`), and the safe area is handled entirely
in CSS — `viewport-fit=cover` in all four pages' viewport meta, and
`env(safe-area-inset-*)` padding on `body` in `style.css`, plus the
`position: fixed` overlays that escape that box (`.board-stage`, `dialog.lightbox`,
`.donate`, the landing page's `.site-footer`). Letting Capacitor adjust margins *as
well* is the "padding twice" the plan warns about, and it shows up as a two-notch gap
at the top of every screen.

The landing page is the exception to "on `body`": its header is sticky at `top: 0`,
which under `viewport-fit=cover` is behind the status bar, so padded down by the body it
slid up under the clock as soon as the page scrolled. The header carries the top inset
as its own padding (`.page-gallery .site-header`), so its paper fills the status bar's
strip and the brand stays below it; the footer carries the bottom inset as
`max(margin, inset)` rather than a margin on top of the body's padding, which left 52pt
under it on an iPhone. Chrome can be given an iPhone's insets
(`Emulation.setSafeAreaInsetsOverride`, 62 and 34), and `tests/gallery.spec.js` runs the
page under them; on a device, scroll the landing page and check the header stays clear of
the status bar, and that the footer ends just above the home indicator.

`native` either lays the WebView out inside the bars and reports zero insets (an
older WebView) or draws edge to edge and reports the real ones (Chromium 140 and
up, iOS) -- the page's padding is right in both cases, so the inset is applied once.
Measured on the iOS simulator: 62pt at the top and 34pt at the foot, with the header
and the board's footer clear of both; on the Android emulator the header clears the
status bar and the footer the gesture bar. A phone is still the last word on this.

## What the shell changes about behaviour

**Back.** Android's system Back is not a browser Back: unhandled in a WebView, it
exits the application. `onBack` gives the page first refusal — an open `<dialog>`
closes, then the page's own handler unwinds one step (on the board: reply → message →
submenu → root), and only an unconsumed press is allowed to leave. At a board's root
it is deliberately unconsumed, because the page behind it is the topic list. **This is
not permission to add a visible Back button to a message**; the tap-anywhere return is
unchanged.

**Relaunch.** A browser restores its tabs and an app starts at its first page, so the
shell remembers which screen the reader was on -- the languages, a pair's contexts, or
a context -- and a fresh launch goes back there, no deeper than the reader's setting
(Languages, Contexts by default, or Last context). "Fresh" is a marker in session
storage, which lives as long as the WebView, so returning to the languages later in
the same session stays there. The launch replaces the first page with the restored
one. Rebuilding the history a screen at a time was tried and does not work: Chromium
skips history entries a page made without a gesture, so `canGoBack` is false on a
restored screen and Capacitor's own Back handler then does nothing. Instead each
screen names the one above it -- `onBack(handler, up)` -- and an unhandled Back with
nothing behind it goes up: a context's root to the contexts, the contexts to the
languages, and the languages out of the app, which is also what Back on the first
screen now does rather than nothing.

**The first plugin call a page makes is thrown away.** Capacitor 8.5.2's Android
bridge dispatches a call before it records which page to answer (`MessageHandler`
sets `javaScriptReplyProxy` after `postMessage`), so the first call from a page that
has just replaced another can be answered into the old page and never resolve. It
was every page's first call -- the store's hydration -- and on the emulator a board
opened a second after launch stayed blank one time in four. `ready()` in
`ui/platform/store.js` fires a throwaway `keys()` first; twelve launches in a row
rendered after it.

**Storage.** `ui/platform/store.js` mirrors `Preferences` into memory at start-up so
every existing synchronous caller keeps working, and writes through behind them. A
WKWebView's `localStorage` is evictable under storage pressure, which for a store
holding the only copy of someone's own phrases is not acceptable. An install that
predates the adapter is migrated forward on first launch, never backward, and the
source copy is not deleted.

**Saving a picture.** Each exported PNG has its own controls. On iOS, Save image
asks for add-only Photos access and confirms the page name after PhotoKit commits
the image. If Photos denies access, the page reports the error. Save as a file
opens the system file-sharing sheet. On other platforms, image sharing depends
on the WebView’s available share targets.

**Handoff.** `handOff(text)` opens the native share sheet with one sentence and
nothing else. One way: no result is captured and nothing is promised about what the
other application does. A cancelled sheet is not a failure and must not trigger a
fallback.

**No service worker.** The bundle ships `data/native.json` saying `serviceWorker:
false`, so `registerOffline` does not register one: a WebView already serves local
files, and a second cache in front of them is a stale-shell bug on an app that updates
through a store.

## The first Android build, and what it could and could not show

Run on 2026-09-24 with the owner's go-ahead to install what testing needs. Nothing
went system-wide: Temurin JDK 21 and the Android SDK (command-line tools, platform
35, build-tools 35.0.0, the emulator, a Google APIs x86_64 image) live under
`~/android-tools/`, and the scripts that drive them are in `tmp/`. Capacitor 7's
Android library compiles for Java 21 — JDK 17 fails with `invalid source release:
21` — which was the one false start.

`npm run mobile`, `npx cap add android`, `npx cap sync android` and `./gradlew
assembleDebug` produce a 42 MB debug APK. On the emulator it **installs, launches,
the Capacitor bridge starts and registers App, Preferences and Share, and the
WebView requests `https://localhost/`** with no error from the shell. That is the
first time any of this has run outside a browser.

Without hardware acceleration nothing more could be shown: an unaccelerated
Android 15 image is not a usable device — within ninety seconds System UI stops
responding, Google Play services crash, and the WebView's render process is taken
down with them. With the user added to the `kvm` group (and `sg kvm` for a shell
that predates the login) the same emulator boots in fifteen seconds and **the app
renders**: attached over the WebView's devtools socket (`webContentsDebuggingEnabled`,
set in the generated project only, not in the committed config), the page reports
`readyState complete`, the gallery's 53 cards and 53 language buttons, `Capacitor`
present with `getPlatform() === 'android'` and `isNativePlatform() === true`, no
console error, and a tap on Converse opens the board picker at
`https://localhost/conversation.html?target=am&source=en`. Screenshots taken through
the protocol match the browser's. Playwright cannot attach to an Android WebView
(`Browser.setDownloadBehavior` is refused), so the probe speaks the protocol
directly; `tmp/scripts/android-cdp.mjs` is that probe.

## Reproducible build, and what the emulator has shown since

`npm run android` (`scripts/build_android.sh`) is the committed build: bundle, add or
sync the project, assemble the debug APK. The gate's `publish` check keeps
`android/`, `ios/` and `dist/` out of the tracked tree. `npm run check:android`
(`scripts/check_android.mjs`) drives the emulator over adb and the WebView's devtools
socket and has shown, on Android 15 under KVM with Capacitor 8: a phrase written
through `Preferences` survives HOME + force-stop + relaunch and an in-place
`adb install -r`; a cold start with wifi and data off goes back to the pair's contexts,
where the last session was, BACK there goes up to the gallery, and the board loads
with the phrase on it; Save a copy opens the Android chooser through `deliver()`
(Filesystem + Share), and BACK on it returns to the app with no browser download
behind it; and BACK on the gallery leaves the app.

With a local English voice available, the playback check starts a two-phrase
sequence, switches to HOME and waits up to 20 seconds for the second phrase.
It records the elapsed time and checks the foreground service, pause, resume and
stop. The emulator can verify playback state. Listen on a phone to check the audio.

## iOS, built on the Mac over SSH

The Ubuntu machine drives an M5 MacBook Air (`ssh mba`): Xcode 27.0 (27A266a), the
iOS 27.0 SDK and simulator runtime, Node 26 and npm 11 from Homebrew. CocoaPods 1.17
is installed but no longer needed, since Capacitor 8 builds with Swift Package
Manager. The Mac keeps its own checkout of the same commit (`~/repos/vetr-dev-site-ios`),
never the working copy, so what it builds is what was pushed.

`npm run ios -- --sync` updates the web files, plugins and native project on the
Mac without compiling, signing or launching the app. This works while Xcode
first-launch setup is pending. For a build, open Xcode and complete any setup
prompts on the Mac. Installing required packages may need an administrator.
Check readiness with `xcodebuild -checkFirstLaunchStatus` before retrying.

`npm run ios` (`scripts/build_ios.sh`) uses Homebrew's tools by path, runs under
macOS's own bash 3.2 and checks Xcode's first-launch state before building.
`--run` boots the simulator, installs and
launches; the version is `package.json`'s and the build number the commit count, so
one commit always builds the same numbers. `npm run check:ios`
(`scripts/check_ios.mjs`) drives the running app three ways -- `simctl` for launch,
reinstall and screenshots; Meta's `idb` for real touches and typing, since a user
gesture is what the keyboard, speech and the share sheet require and the WebView's
content is not in the simulator's accessibility tree; and WebKit's remote inspector
through `ios_webkit_debug_proxy` for what the page reports -- and has shown, on an
iPhone 17 simulator:

| check | result |
|---|---|
| first launch from a clean install | choose on-demand downloads, then verify the gallery and the iOS bridge |
| offline start | all requests on a fresh start answered from the app bundle, no service worker |
| safe areas | first-launch language chooser, header and board footer clear of the 62pt top and 34pt bottom insets |
| persistence | a phrase written through `Preferences` survives terminate + launch and a reinstall over itself |
| relaunch | after a board, terminate + launch opens that pair's contexts |
| speech | a touch on Speak fires `start` and `end`, 68 voices |
| keyboard | wait for the typed text in the focused field and verify it stays visible above the keyboard. After ✓ the page returns to full height without scrolling |
| backup | Save a copy writes the file and the system share sheet offers it (Copy, Save to Files) |
| cancellation | a touch outside the sheet: the plugin reports "Share canceled", no browser download behind it |
| PDF export | the 742 KB PDF reaches the same sheet (Preview, Markup, Print, Save to Files) |
| PNG export | Save image wrote the selected 1050 × 750 PNG to the simulator Photos library |
| full-auto recitation | playback advanced in the background and responded to pause, resume and stop |
| life cycle | a trip to another app stops a running beacon and does not reload the page |

**What the simulator found.** Every text field under 16px made iOS zoom the page on
focus and leave it zoomed after the keyboard went -- the board came back at 111%,
header off the top. The last rule in `style.css` now holds text fields at 16px or
more under a coarse pointer, and zoom itself stays enabled. It is true of Safari on
any iPhone, not only of the app.

Offline start is shown by recording requests rather than by switching the network
off, because the simulator shares the Mac's network and turning that off would cut
the SSH session the whole check runs over.

## Signing, a phone, and TestFlight

`TEAM_ID=... npm run ios -- --device` builds a signed debug app and installs and
launches it on a paired iPhone through `devicectl`; `TEAM_ID=... npm run ios -- --archive`
archives a release build and either uploads it to App Store Connect (when
`ASC_KEY_PATH`, `ASC_KEY_ID` and `ASC_ISSUER_ID` name an App Store Connect API key)
or exports the signed `.ipa` for Transporter. Both stop before building without a
team, and with one they stop where Xcode does: today at "No Accounts: Add a new
account in Accounts settings". What is left is the owner's:

1. **Sign in to Xcode** (Settings > Accounts > + > Apple ID) on the Mac. A free Apple
   ID gives a Personal Team, enough to put the app on your own iPhone for seven days
   at a time; TestFlight needs the paid **Apple Developer Program** membership.
2. **Settle the identity** before any upload: `dev.vetr.pocketlanguageguide` is
   provisional (the name is Wanderwart; "Phraselet" was taken by a browser extension), and a bundle identifier is effectively permanent
   once an App Store Connect record exists. Then create that record (App Store
   Connect > Apps > +).
3. **Prepare the iPhone**: connect it by cable once, trust the Mac, and turn on
   Settings > Privacy & Security > Developer Mode; it can pair over Wi-Fi after that.
4. **Unlock signing over SSH**: codesign cannot use a locked login keychain from an
   SSH session, even with the owner logged in at the Mac. Either run the first signed
   build in Terminal on the Mac and allow codesign access to the key, or pass
   `KEYCHAIN_PASSWORD` for the script to unlock it.
5. **For headless uploads**, create an App Store Connect API key (Users and Access >
   Integrations, App Manager role) and keep the `.p8` on the Mac, outside the
   repository.
6. **Decide what the store sees**: the icon and launch image are the site's own mark
   (`scripts/build_app_icons.mjs` renders them from `data/brand/mark.svg`; replace
   the file and re-run to change them), screenshots and store text are not written, and the
   privacy answers -- the app collects nothing and sends nothing -- are what App
   Store Connect records as "Data Not Collected".

## An Android release

`npm run android -- --release` builds a signed app bundle (`.aab`) for Google Play,
versioned like the iOS build (package.json's version, the commit count as the version
code). The key is passed to Gradle as injected signing properties -- what Android
Studio does -- so nothing about it is written into the project; the script refuses to
start without all four of `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Proven end to end with a throwaway key
(built, then `jarsigner -verify`: "jar verified"). The owner's part:

1. **A Play Console developer account**, and the same identity decision as iOS: the
   application ID is effectively permanent once a listing exists.
2. **An upload key**, kept outside the repository and backed up:
   `keytool -genkeypair -keystore ~/keys/wanderwart-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`.
   Play App Signing holds the key the store actually signs with; this one only
   proves an upload is the owner's.
3. **The internal testing track** first: upload the bundle there and install it on a
   phone from the Play Store before anything wider.

## Not done

- **Hands-free listening is not device-proven.** The quiz reads questions through the
  same speech engine the boards use; whether WKWebView starts a recognition after a
  question has been read, rather than only inside a tap, is for a phone to say.
- The owner installed an earlier build on an iPhone. Physical checks for this
  revision include locked-screen playback, audible speech, torch operation and
  the available sharing destinations on a configured device.
- File exports and backups use the system sharing sheet. Receiving a file in an
  installed Files app or mail client remains a physical-device check.
- **N5 and N6.** Repeatable builds are done (`npm run android`, `npm run ios`),
  signing is wired to stop at the owner's steps above, and the icons and launch
  images are the site's mark; store screenshots and text are the owner's to write.
