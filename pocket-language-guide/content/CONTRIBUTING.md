# Contributing translations

The corpus is deliberately **O(N), not O(N²)**: an entry is not a language pair,
it is one language's realization of a language-independent concept. Adding a
language means adding one directory, and every pair involving it starts working.
There is no per-pair file to write and none to keep in sync.

## Adding a language

1. Add a row to `data/registry/languages.csv`. `script` must be an ISO 15924 code
   present in `data/registry/scripts.csv`; add the script there first if it is
   missing, with an honest `leading_factor` (the reference's tight 1.02 clips
   Devanagari, Thai and Arabic) and `min_size_pt`.
2. Create `data/lang/<bcp47>/<group>.csv` for each group in
   `data/registry/sections.csv`, with columns:
   `concept_id, text, text_alt, ipa, literal, confidence, provenance`
   plus a `romanization_<system>` column per system the language uses.
   - `text` is the phrase in this language. It is used as the target when someone
     is learning this language, and as the gloss when someone is reading it.
   - `confidence` records the stated basis of the translation. Tier 0 is
     unsourced, 1 is provisional, 2 is sourced and 3 is directly attested.
     A tier alone cannot establish whether a fluent speaker checked the text.
   - `provenance` should identify the source and entry. Record any fluent review
     separately with its date and scope. A generation label identifies the
     production run. Each nonempty `ipa` cell, including in `variants.csv`, needs
     exactly one `ipa=<method>` tag. The `ipa=reviewed` marker covers pronunciation only.
     Raise the translation tier only when the recorded evidence supports it.
   - Use `text-source=<URL>` for a reference that confirms the exact primary
     wording in context. When a source also supports the wording of `text_alt`,
     record that evidence separately with `alt-source=<URL>`. Keep the generation
     label and put each citation before the final `ipa=` field. Encode semicolons
     in URLs as `%3B`. Check variants and pronunciation independently. Remove or
     replace a citation if its wording changes. Record fluent review separately.
3. Set `status` to `draft` while coverage is partial. The gallery shows real
   coverage from `data/coverage.json` rather than the declared status, so a
   language with no rows never offers a button that would produce an empty sheet.
4. Run `npm run validate`, then `npm run prerender` if the language is complete.

**Two packs run backwards, and if you are editing them you have to know which
column to write.** Klingon and Quenya are published only in a romanisation --
Okrand's Latin transcription and Tolkien's -- so for `tlh` and `qya` the
*attested* cell is `romanization_okrand` / `romanization_appendix-e` and `text`
is derived from it by `scripts/transliterate_native.py`, which writes the pIqaD
or tengwar form. Write the romanised cell, run `npm run native`, and leave `text`
alone; `npm run check` fails if the two disagree. `data/registry/language-names.csv`
works the same way for rows whose *locale* is one of those two.

For phrases that contain `{target}` or `{source}`, enter an override in the
registry’s `name` column when the sentence requires a particular grammatical
form. Otherwise, `scripts/build_ipa.py` fills `cldr_name` from Node’s language
data so the phrase also works on devices with limited language support.

## Safety-critical content

The **`confidence >= 2`** threshold applies to base rows and variants in
`emergency-medical`, `lost-rescue`, `dietary-needs`, `pharmacy-symptoms`,
`medical-conditions` and `police-consulate`. Follow the
[language brief](PROMPTS/add-a-language.md) and retain an authoritative
source for the exact wording. Leave unsupported phrases absent and document
the reason in the concept notes. Seek fluent review before adding these rows.

`npm run validate` checks the declared tier and flags missing critical
concepts. It reports primary phrases whose only attribution is a versioned
batch label, including those with pronunciation, romanization, grammar or
alternate-source tags. Confirm each citation and reviewer record independently.
Never raise a tier or mark a row reviewed solely to clear a warning.

When correcting a critical base row whose previous wording could mislead a
traveller, put `safety-rev=1` before the final `ipa=` field in its provenance.
Keep that tag on later edits and increment the number for another safety
correction. Validation records the required revision in `data/coverage.json`.
If an offline refresh fails, the new app withholds that older row until the
updated language file arrives. A revision records no linguistic signoff.

Keep distinct food exclusions distinguishable. For example, “No nuts” and
“No peanuts” cannot share an alternate. Validation compares the primary
wording, alternates and variants of applicable critical concepts in each
language. It ignores case, punctuation and spacing while preserving tone
and vowel marks. Reusing a phrase for distinct `dietary-needs.no-*`
exclusions is an error. Other matches prompt a warning so a reader can
check whether the meanings overlap in context.

## Register

Politeness is not decoration. Japanese keigo, the T–V distinction, Korean speech
levels: the wrong default is rude. Put the neutral-polite form in `text`, and
record variants with `register_variant` rather than picking one silently.

## Respellings

`data/respell/overrides/<target>__<source>__<accent>.csv` holds pronunciations
spelled the way a reader of the *source* language would say them. These are keyed
on the source language and accent, not on the pair, so `en-US` respellings of
Mandarin serve every English reader.

**The syllable separator is per reading language, not a hyphen everywhere.** For an
English reader a hyphen is both conventional and useful, since the engine treats it
as a line-break opportunity. But Arabic does not hyphenate at all and a hyphen
breaks the cursive join; Indonesian's hyphen means *spell this out letter by
letter*, so `n-i-h-a-o` reads as an instruction rather than a word, and KBBI uses a
dot instead; and a Swahili respelling may hyphenate but never lead with one. So the
separator is a `policy` field of the reading language's rule table
(`data/respell/rules/<source>__<accent>.json`), and a curated sheet should use
whatever that language's own table declares.

Hebrew is the counter-example to the Arabic rule and shows what the reason was doing:
it is the other right-to-left script here and it **takes the hyphen**, because it is
not cursive, has no joining forms and loses nothing to a break -- and because Israeli
teaching material divides syllables with exactly this hyphen. Direction was never the
question; the join was. Persian is the test of that reading and it comes out on
Arabic's side: same script, same joining behaviour, same empty separator, measured on
its own faces rather than assumed from Arabic's.

## Writing a rule table

A curated sheet is written per *pair*, so it is O(N²) and only sixteen of the 342
pairs have one. A rule table is written per *reader*, and turns on eighteen pairs at
once. `content/RESPELL-SYSTEMS.md` surveys what to derive each one from: seven
languages have a published, sound-keyed key to borrow, four have a tradition to
re-key, and eight have to be invented. Start there, not from a blank file.

**A table declares when it is finished, with `status: "ready"`.** It is worked on
in place, because `respell_check.mjs` reads the rules directory so a table can be
run before it ships -- so being finished has to be a claim rather than a
consequence of the file existing. `npm run shell` builds `index.json` from the
tables that say `ready`, the app loads only what is in that index, and
`validate_data.py` holds every check below until then. Absent means draft. This
existed as the file's mere presence at first, and a half-written draft with the
literal string `PLACEHOLDER` in it went straight into the gallery's thumbnails.

**A rule table is a borrowed key plus named departures from it.** Every standard
worth borrowing needs overruling somewhere, and always for the same reason: the
standard produces a *permanent* spelling and we produce a disposable hint. So
`derives_from` names the key and `deviations` lists `{rule, why}` for each
departure, and `scripts/validate_data.py` requires both. That list is also the
answer to "why does our Korean not match the official transcription", which is a
question a reader will eventually ask.

`policy` holds the reader's typographic conventions, not the target's:

| field | values | notes |
|---|---|---|
| `syllable_separator` | any string | see the table above; not a hyphen everywhere |
| `word_separator` | any string | |
| `stress` | `caps` `acute` `grave` `prime` `none` | `caps` for a Latin script with no native mark, `acute` where one exists (Spanish, Portuguese, Russian, Greek -- where it is not a choice but the orthography), `grave` for Italian, `prime` for caseless Devanagari, `none` for the three scripts that have no device at all -- see the Hebrew paragraph below, and note that `prime` is additionally out for Arabic and Persian because U+02B9 is a Latin-block modifier letter and reorders in a right-to-left run |
| `stress_min_syllables` | integer | a monosyllable that shouts has stopped saying anything |
| `length` | `none` `double` `colon` | `double` doubles a Latin vowel; Turkish takes the colon, since a doubled vowel there reads as two syllables. A script that writes length with a *different letter* puts it in the `phonemes` table instead, by giving `oː` its own rule -- that is every non-Latin one, and Hungarian, where `ó` is not `o` twice |
| `tone` | `keep` `drop` | `zh-Hans`, `th` and `vi` carry Chao tone letters, because tone is lexical there |
| `max_onset` | 1, 2, 3 | onset maximisation is a claim about the *reader*. The TDK prescribes `prog-ram` over `pro-gram` for exactly the Western vocabulary this corpus is full of. Counted in phonemes, so an affricate or an aspirated stop is one consonant |
| `reader_onsets` | IPA clusters | which multi-phoneme onsets the *reader's* orthography permits, intersected with the target's. See below |
| `fixups` | `first` `all` | whether every matching `syllable_fixups` entry fires or only the first. `first` is right where they are alternative repairs, `all` where they are a transliteration chart |
| `locale` | BCP-47 | so uppercasing Turkish `i` gives `İ` |

**Whether to mark stress at all is a fact about the target, and it is already in the
data.** The four languages whose curated sheets never capitalise -- `ja ko zh-Hans
vi`, plus `th` -- are exactly the ones whose `ipa` column carries no `ˈ`, so no
stress can be marked on them whatever the policy says. A table only chooses the
device.

`phonemes` is the table proper: `{slot, ipa, out}` plus conditions, where `slot` is
`onset`, `nucleus`, `coda` or `any`. **Longest `ipa` wins, then the narrower slot** --
the engine sorts on those two keys and on nothing else, and getting the first wrong
silently spells /tɕʰ/ as /t/. File order is therefore irrelevant *between* rules that
differ on either key, and decisive between rules that do not: see "a conditioned rule
has to be written before the unconditioned one it narrows" below.

The two conditions worth understanding before writing anything are `if_inventory`
and `unless_inventory`, which ask about the *target's* phoneme inventory rather
than about the symbol in hand. That is what lets one table spell Spanish /p t k/ as
`p t k` and Mandarin's as `b d g`: a language that contrasts /p/ with /pʰ/ has no
voiced stop for `b` to collide with. Prefer them to a `targets` block, which is the
escape hatch for the few rules that cannot be put typologically.

**`#` marks a word edge, at both ends, and the leading one is usually the
interesting question.** `ŋ#` asks whether the target's /ŋ/ can end a word; `#b`
asks whether its /b/ can start one, which is the difference between a phoneme and
an allophone. Korean's `ipa` carries `b d ɡ` from Revised Romanization but never
word-initially, because they are the intervocalic realisations of the lenis
series, while Thai has 41 word-initial /b/ where it contrasts with /p/. Testing
for bare presence gets one of those wrong whichever way it goes.

**`reader_onsets` is the other side of the same coin.** `onsetClusters` reads the
syllable-opening clusters off the *target's* own lexicon, which answers "can this
language open a word this way" and not "can my reader read it" -- so a Spanish
reader was shown `an-der-stánd` and `hój-shtul`, onsets no Spanish speaker can
begin and will repair unpredictably. Dropping to `max_onset: 1` fixes those and
costs the C+liquid onsets Spanish *does* admit, giving `práb-lem` for `prá-blem`.
Naming the reader's own clusters gets both, and the list is short: the RAE's
*división de palabras* has thirteen groups. It is written in **IPA**, because it is
intersected with the target's table, and it therefore carries both rhotics --
German writes `pɾ` where Russian writes `pr`.

**Probe with the target's real `ipa` column, never a hand-made list.** Three of the
predicates ask about the target's own inventory and phonotactics, so a ten-word
sample silently answers them differently: a rule guarded on `if_inventory: 'ɚ'`
vanishes from a toy list that has no `ɚ` in it, and `onsetClusters` cannot learn a
cluster the sample never happens to open a word with. Two of the tables written so
far reported a regression that turned out to be their own probe.

Then run it over real data:

```bash
node scripts/respell_check.mjs es            # ten rows per target, every target
node scripts/respell_check.mjs es zh-Hans    # every row of one target
node scripts/respell_check.mjs es --gaps     # every IPA symbol still reaching the page
node scripts/respell_check.mjs en --score    # agreement, where a curated sheet exists
npm run respell:charset                      # after any table changes, for the font build
```

**Check your own vowels against `VOWEL_LETTERS` and `ACCENTED` in `core/respell.js`
before choosing `acute`, `grave` or a `length` device.** Those two patterns list every
letter a diacritic may land on, in every script that uses one, and a script missing
from them makes the device a byte-identical no-op over the whole language -- which is
what `stress: 'acute'` was for Russian until the Cyrillic vowels were added, and for
Greek until the Greek ones were. The Greek case is the sharpest reason to look: the
tonos is not one device among several there, it is the orthography, and an unaccented
Greek polysyllable is not a possible word.

**Hebrew is the case those two patterns do not cover, and it is worth reading before
you assume a diacritic device is available.** Its vowels are not letters at all --
they are marks *under* the consonant -- so no entry in `VOWEL_LETTERS` could make
`acute` fire, and both the slot above the letter and the slot below it are already
occupied by the vowel itself. `prime` works mechanically and collides: U+02B9 is
indistinguishable at 5pt from the geresh, which the Hebrew table uses on five letters
to mean *this is a foreign consonant*. So `he` takes `stress: none`, and the only
device it could have had -- the meteg U+05BD, which is Hebrew's own dictionary mark
for stress -- is not in `STRESS_DEVICE` because it would be a device in shared code
for one reader whose general audience does not decode it. A script whose vowels are
diacritics should expect to reach the same place.

**A digraph orthography can be told the wrong sound by a correct-looking spelling.**
Greek `αι` is /e/ and `ει` `οι` are /i/, so spelling /aɪ/ as `αι` prints the opposite
of what it means. The repair is the reader's own disambiguating mark -- Greek's
diaeresis -- applied by an `after_out` condition listing the vowel letters. Any reader
whose script has vowel digraphs should look for the same trap before trusting output
that reads plausibly.

Hungarian has the *consonant* version of it, nine times over: `cs gy ly ny sz ty zs
dz dzs`. Two adjacent phonemes can spell a third, so /ʃ/+/z/ writes `s`+`z` and reads
as `sz` = /s/, and /d/+/ʒ/ writes the trigraph for /dʒ/. Its repair is the reader's own
too -- Magay's blocking hyphen, `rá-ul` for *Raoul* -- and the same `after_out`
condition supplies it.

**A repair like that has to be a `phonemes` rule, not a `syllable_fixups` pattern.**
A fixup sees only the emitted text, so a Hungarian fixup matching `sz` cannot tell the
/ʃ/+/z/ sequence it wants to break from the ordinary spelling of /s/, and would fire on
every row in the corpus. `after_out` asks what this syllable has emitted *so far*,
which is the same question with the provenance still attached.

**And a conditioned rule has to be written before the unconditioned one it narrows.**
`createRespeller` sorts the table by IPA length and then by slot specificity, and by
nothing else -- so two rules for the same phoneme in the same slot are separated only
by the order they appear in the file, and the conditioned one written second never
fires. Three of the Hungarian table's conditions were silently dead for exactly that
reason. The same tie is why a `targets` override must use the *same slot* as the
global rule it replaces: `slot: 'any'` sorts after `slot: 'nucleus'`, so a per-target
`any` rule loses to a global `nucleus` one and the block appears to do nothing.

`--gaps` is the completeness bar. An unmapped symbol passes through rather than
vanishing, so a gap in the table is an IPA character printed on the card -- and
where the reader's orthography genuinely has no letter for a sound, the answer is a
documented approximation, not a pass-through.

**`--score` only means something for an English reader.** All sixteen curated
sheets gloss into English, so that is the only table with a labelled test set. For
every other reader the obligations are faithfulness to the key, zero gaps, and
reading the output -- not a number.

## Reviewing

### ASL café model

The asset manifest in `data/signs/ase-cafe/pack.json` lists each licensed
reference URL and SHA-256. Keep reference footage in scratch as `<sign ID>.mp4`.
The renderer uses the inclusive `sourceFrames` interval on a 24 fps timeline.
`frames` contains the two print poses in seconds on that same timeline. `view`
selects hand or upper-body framing and optional `yaw` sets the camera angle in
degrees. The camera stays fixed during each demonstration.

Build the media on Linux with Python 3.10, FFmpeg and OpenGL 3.3 through EGL.
The following commands run from the app directory with scratch paths supplied
in `$references`, `$tracks`, and `$output`. The app ships only the rendered media.

```sh
uv venv --python 3.10 "$tracks/venv"
uv pip install --python "$tracks/venv/bin/python" -r scripts/sign_model/requirements.txt
"$tracks/venv/bin/python" scripts/sign_model/capture.py "$references" "$tracks"
"$tracks/venv/bin/python" scripts/sign_model/render.py "$tracks" "$output"
```

Capture verifies each source hash and measures the signing hand, face and arm.
The model preserves the motion between the selected frames, with short endpoint
holds. It interpolates gaps of up to three samples and rejects longer gaps.
Explicit handshape constraints reconstruct hidden fingers and pad contacts.
Review the animation against its reference and inspect the two stills at print
size. Have a fluent Deaf ASL signer review the handshape, placement, orientation
and motion before endorsing a new demonstration for instruction.

Each media stem contains the first twelve hex digits of the SHA-256 over the
MP4 followed by both JPEGs. After replacing the clips, stills and manifest,
export the Drinks PNG from Cheat sheets and resize it to a 560 × 400 JPEG for
`data/signs/ase-cafe/gallery.jpg`. Run `npm run shell` to update the offline shell.
