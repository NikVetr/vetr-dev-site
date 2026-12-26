#!/usr/bin/env python3
"""Fill the `ipa` column of data/lang/<code>/*.csv for every ready language.

    python3 scripts/build_ipa.py            # regenerate and report
    python3 scripts/build_ipa.py --check    # verify the committed data is current
    python3 scripts/build_ipa.py --only es,ja

**Why this exists.** A respelling -- `nee HOW` -- is written per *pair*, which is
why only 16 of the 272 shipped pairs have one and the other 256 print an empty
column. `core/respell.js` replaces that O(N^2) table with two O(N) inputs: one rule
file per language doing the reading, and the `ipa` column of the language being
learned. The rule files are hand-written; this column is not, and until it exists
the transducer has nothing to transduce. It was empty in all 12,841 rows.

**What it is not.** Machine G2P is not a fluent speaker. Every cell this writes
declares itself in `provenance` (see "Declaring provenance" below) so that a later
human pass can find exactly what has not been read, and so that this script never
overwrites a cell a person has claimed. Nothing here raises `confidence`.

## Routes

espeak-ng through `phonemizer`, which loads `libespeak-ng.so` by ctypes and needs
no `espeak-ng` binary, covers thirteen of the seventeen. **Four do not, and they
fail in four different ways** -- which is why "which languages have no voice" has
three defensible answers. One has no voice at all; two have a voice that does not
emit IPA; one has a voice that emits IPA for a phonology it gets wrong.

  th       **no espeak voice exists.** There is no `th_dict` and
           `espeak-ng-data/lang/tai/` holds only Shan. Route: `pythainlp` --
           `newmm` word tokenizer, `dict` syllable tokenizer, then the `thaig2p`
           model per syllable. Per *syllable* because whole-word decoding has a
           length cap and silently degenerates on any word past three syllables
           (`โรงพยาบาล` -> `r oː ŋ . pʰ a . j aː . b aː . b aː . b aː ...`), which is
           the one failure mode that produces plausible-looking garbage. 5.2% of
           Thai rows hit it whole-word; per syllable, three do, and those three
           rows are refused (see `DECODER_STUCK`).
  zh-Hans  the `cmn` voice does not emit IPA. It gives `ts.ˈo-5 s.ˈi.5` for 这是
           -- ASCII stand-ins for the retroflexes with tone digits glued into the
           rime. Route: the pack's own curated Pinyin column through
           `dragonmapper`, a closed ~410-syllable table.
  ja       the `ja` voice cannot read kanji: it renders 月曜日 as
           `tʃˈaɪniːzlˈe̞tə` three times -- it is speaking the words "Chinese
           letter". Route: the curated Hepburn column through the mora table
           below. `pykakasi` would fix the kanji, but Hepburn is already there,
           already reviewed, and unlike espeak's kana output it needs no
           un-picking of phonetic detail (`pˌäsɯᵝpˈo̞o̞to̞`, two codepoints of which
           no shipped face can draw).
  ko       the `ko` voice emits three separate kinds of non-IPA -- `q` for a
           non-initial ㄱ, an ASCII `h` for aspiration (`phˈɐ`), a trailing `-` for
           the tense series -- conflates ㅈ with ㅉ, and applies no obstruent-nasal
           assimilation, so 합니다 comes out `hˈɐpnidˌɐ` rather than *hamnida*.
           Route: the curated Revised Romanization column, which is a
           transcription rather than a transliteration and therefore has every one
           of those rules already applied by a human.
For the thirteen that do have a usable voice, the *variety* matters as much as the
language. The default `es` is Castilian -- 107 instances of /θ/ and 34 of /ʎ/ --
while the curated respellings are seseo and yeísmo (`ah-sen-SOR`), so the voice is
`es-419`. `en` is `en-us`, matching the accent `data/respell/overrides/*__en-US.csv`
is keyed on. `fr` and `pt` must be spelled `fr-fr` and `pt-br`; the bare codes
raise "not supported". And `vi` emits two pieces of espeak's own phoneme mnemonics
that `phonemizer` does not translate into IPA at all, which refused 68 rows until
`VI_TONES` and `REPAIR` were told what they stand for: `1` is the ngang tone
written out and `e-` is the rhyme of `anh`/`ach`.

Reproducing: `pip3 install --user phonemizer dragonmapper pythainlp`. `thaig2p`
downloads a 12MB model to `~/.pythainlp-data` on first use.

## What gets phonemised, and what does not

`note` rows are skipped: a note is prose the reader reads, not something anyone
says. Four rows per language, and they are the only rows this script declines to
transcribe on principle.

`{target}` and `{source}` are carried through as markers rather than phonemised
(`content/LANGUAGE-SLOTS.md`): each resolves at render time to a language name that
no G2P here has, so `fillLanguageSlots` in core/pack.js substitutes the IPA of the
name from the `ipa` column of `data/registry/language-names.csv`, which
`language_name_ipa` below fills through these same routes. `{target}` needs the 17
entries where a language names itself and `{source}` the other 272, because a
`{source}` cell is the target's sentence naming whichever of sixteen languages is
*reading* it. Where the matrix has no entry the whole cell is blanked rather than
printed with a hole where the language should be.

`{}` and `/` *are* carried through as their own tokens. Both change how the phrase
is read rather than how it sounds, both already appear in the curated respellings
(660 and 191 cells), `core/measure.js` draws `{}` as a rule in whatever column it
finds it, and `core/respell.js` passes a symbol it has no rule for straight
through -- so `no ˈaβlo {}` respells as `no AH-blo ___`. A comma is kept for the
same reason, attached to the preceding IPA word: it is a pause the reader needs and
its position cannot be recovered downstream. Everything else -- `¿ ? . ! : …` and
all quotes and brackets -- is dropped. A question mark is not a phoneme, it is
already visible in the `text` cell directly above, and its position *is*
recoverable, being the end of the sentence.

`text_alt` gets no IPA. There is one `ipa` column and it belongs to `text`; two
transcriptions in one cell would print a pronunciation for a phrase the sheet is
not showing. 2,146 variants across the corpus are therefore untranscribed, which is
a schema limit rather than a G2P one.

## Refusal, rather than a plausible wrong answer

Every route ends at `check_alphabet`, which is a whitelist: if a row's output
contains one character outside the IPA repertoire, the row is refused and counted
instead of being written. That one gate catches everything the G2P could not do --
a Latin-script loanword inside a non-Latin language, which
the Hepburn and Pinyin tables pass through unchanged; a pinyin syllable
`dragonmapper` does not know; a currency symbol -- without a list of things to look
for. Two routes add one gate of their own:

  ja   the characters `ROUTE_FORBIDS` names, which are IPA but are not Japanese
  ko   the syllable count of the result must equal the number of Hangul blocks,
       which in a syllable-block script it always does. This used to be the main
       defence against a digraph read across a block boundary and is now a net
       behind `ko_hyphenate`, which resolves those instead of refusing them.

**Refusing is the last resort and not the first.** Two classes of refusal turned
out to be answerable from data already in the repository, and both were retired
rather than made stricter:

  ko   `ng` is both /ŋ/ and an ㄴ+ㄱ sequence, and the corpus does not use RR's
       disambiguating hyphen, so `chinguga` (친구가) is *chin-gu-ga*. Counting the
       Hangul's ㅇ finals against the `ng`s refused the 25 rows where the two
       disagree; aligning the blocks' *vowels* against the RR instead tells you
       which `ng` is which, and fixes the vowel digraphs in the same pass -- see
       `ko_hyphenate`. It also caught four rows that were passing while wrong:
       `다음 주` was `tɛum`, the `ae` of `daeum` read across the boundary.
  all  a Latin run in a non-Latin sentence was refused by asking whether `text`
       held a Latin letter. For the three languages read off a romanisation that
       is the wrong string to ask about: `romanization_hepburn` is Latin
       throughout, and for these rows it is also the answer, since a fluent
       speaker wrote `SIM` as `shimu` and `ATM` as `ētīemu`. `latin_survives` asks
       whether the run is still there in the string the route will read, which
       kept all 14 Japanese rows and refused the 16 where the loanword really does
       survive.

## Declaring provenance, and why `confidence` does not move

`confidence` is documented in `content/CONTRIBUTING.md` as a claim about *who
checked a row* -- and the row it is checking is the translation. Lowering it to
admit that the IPA is machine output would say something false about `text`, which
a fluent speaker did check, and would trip the `SAFETY_CRITICAL` gate in
`scripts/validate_data.py` on every emergency and allergy row in the corpus. It is
the wrong instrument: one number cannot describe two columns.

`provenance` can, because it is prose and the repository already uses `;` as its
list separator (`regions`, `script_alt`, `romanizations`). So a row's provenance
becomes a `;`-separated list, whose first element stays exactly what it was and
whose `ipa=` element names the method that produced this cell:

    es-agent-v1;ipa=espeak          machine, unread
    japanese-reviewed-v6;ipa=hepburn
    th-agent-v1;ipa=thaig2p
    latex-reference-v2;ipa=pinyin
    ko-agent-v1;ipa=rr
    <anything>;ipa=reviewed         a person has read this cell

The method name is deliberately the *class* of route and not the voice, because the
voice is uniform per language and belongs in this file, which is its single source
of truth. `ipa=reviewed` is the only value that means a human read it, and this
script will not touch a cell that carries it -- so a reviewer's work survives the
next regeneration, which is the property that makes the convention load-bearing
rather than decorative. `scripts/validate_data.py` requires the tag on any
non-empty `ipa` and reports the unread count per language as the reviewer queue.

## Two things this cannot do honestly

**Three IPA codepoints the shipped faces cannot draw.** `summary.md` says
"every `latin*.ttf` already ships the full IPA repertoire including the Chao tone
letters". Two thirds right: U+0250-02AF, U+02B0-02FF (Chao bars included) and
U+0300-036F are complete in all sixteen Latin faces, but IPA also borrows three
Greek letters, and `LATIN_RANGES` in `scripts/subset_fonts.py` has no Greek block,
so U+03B2 β, U+03B8 θ and U+03C7 χ are in none of them -- nor is U+1D00-1D7F, all
128 codepoints of it. β and χ are avoidable and are avoided (see `FOLD`); θ is not,
because it is the only symbol for a phoneme that English, Swahili and Arabic all
contrast. Every source face in `tmp/data/fonts-src` has all three, and
`subset_fonts.py` unions `corpus_chars`, so one run of it picks them up from this
column -- until then `npm run validate` warns on the θ cells and they print as an
empty box in the PDF.

**Stress, tone and length are only as good as the G2P.** Word-level stress marks
are omitted entirely for the five languages that have no lexical stress (see
`STRESS`), because espeak emits `ˈ` for Korean and Vietnamese anyway and a
respelling would capitalise 938 Korean words that must not be capitalised. For
French they are collapsed onto the phrase-final word, which is where French stress
actually is. For the rest they are espeak's, and espeak's agree with the curated
respelling's capitals 99% of the time in Spanish and 68% in Turkish. Japanese pitch
accent is not in the Hepburn column and is not here. Mandarin, Thai and Vietnamese
tone is, as Chao tone letters. Korean tensification across a syllable boundary
(학교 [hak̚k͈jo]) is not applied, because Revised Romanization does not write it.

**Known defects, found by the rule tables reading this column rather than by
anything here.** Each one prints, so each is worth a pass; none is a reason to
distrust the column as a whole.

- `vi` has no /tʰ/ anywhere, though Vietnamese contrasts it. It is the aspirated
  series that lets a Korean or Mandarin reader's table fire its own aspiration
  rules, so its absence silently disables them for Vietnamese.
- **The largest blank-respelling class was never in this column at all.**
  `fillLanguageSlots` blanked the `ipa` cell of any row whose filled value still
  contained a `{`, meaning to catch an unresolved language slot -- and caught the
  ordinary `{}` blank as well, on **747 cells, 44 per language**, every one of which
  reached the renderer with an `ipa` and left it without one. Nothing on this side
  could see it: the cell on disk is full. The guard now tests whether the
  *substitution* came back empty, which is the thing it was trying to ask, and 44
  rows a sheet went from an empty respelling column to a full one. Worth knowing
  when reading a blank-cell count: the number this script reports is a lower bound
  on what a reader actually sees blank.
- The language-name registry stores authored forms in `name`. For the remaining
  pairs, Node's ICU supplies the written form for `cldr_name` and the input for
  pronunciation. An ICU update that changes either generated column surfaces in
  `--check`.
- **espeak's `vi` voice reads a Latin-script language name with English rules**, so
  two of Vietnamese's sixteen `{source}` substitutions are English: `Indonesia` is
  `ɪndəʊniːziə̯` and `Swahili` is `swɑːhiːli` where Vietnamese would have
  [in.do.ne.zi.a] and [swa.hi.li]. `id`'s word for Thai (`thˈaɪ`, with the `th`
  unconverted) is the same fault. Three cells of 289, and each prints on one pair's
  two rows.
- **`thaig2p` drops the final /t/ of `อังกฤษ`**, Thai for English: the name is
  `ʔaŋ˧kri˨˩` where the curated sheet respells it *ang-grit*. It prints on both of
  the Thai pack's `{source}` rows for an English reader, and nowhere else.
- **`thaig2p` appends a phantom `นะ` to `ขอบคุณ`**, which is `social-basics.thank-you`
  -- the most-said row in the pack. It comes back `kʰɔːp˨˩kʰun˧na˦˥`, three syllables
  where the word has two, so an English reader is told to say *kop-kun-na*. The model
  is completing the polite formula rather than reading the string, and it does it to
  the syllable and to the word alike, so neither of `thai_syllables`'s two units
  escapes it. Found while writing `slang.im-good-thanks`, which now uses `ไม่ล่ะ`
  instead of a phrase containing `ขอบคุณ`; the `social-basics` row still prints it.
- **`thaig2p` reads a `จร`/`กร` cluster as two syllables and a leading `ห` as /h/.**
  `จริง` comes back `t͡ɕa˨˩riŋ˧` where Thai says /t͡ɕiŋ/, and `เหรอ` comes back
  `heː˩˩˦rɔː˧` where the `ห` is the silent tone-marking consonant and the word is
  /rɤː/. Together they make `จริงเหรอ` -- the ordinary Thai for "really?" -- respell
  as four syllables of which none is right. Both are properties of the decoder rather
  than of the tokenizer, so there is no unit that fixes them; the slang round routed
  around it with `ไม่น่า`.
- **A French `{source}` cell carries two phrase stresses.** `STRESS["fr"]` puts the
  mark on the last word of a *run*, and the substituted name is its own run, so
  `Parlez-vous {source} ?` is `paʁlˈevˈu ɛspanjˈɔl` -- three marks where French has
  one, at the end. The name's own stress is right and the frame's is now early;
  fixing it needs the slot's position, which is downstream of this script.
- **`anh`/`ach` is transcribed `aɲ`/`ac`, which is a choice.** Hanoi diphthongises
  the rhyme to [ajŋ]/[ajk]; the curated sheet's *khak* and *ang* for an English
  reader are what picked `a` over `ɛ` (see `REPAIR["vi"]`), and the palatal coda is
  espeak's. A Vietnamese reviewer should read these 31 rows first.
- **`ɪ` is espeak's offglide in `ây`/`ay`**, so `dậy` is `zəɪ˨˩ˀ` and not `zəj˨˩ˀ`.
  It is the one unit `respell_check --units` gained: `ɪˀ`, once, in 14 of the 17
  readers' lists, from the single row where that offglide meets a glottalised tone.
  `syllable_count` already counts `ɪ` as a falling glide, so the count is right and
  only the letter is unusual; changing it would touch every `əɪ`/`aɪ` cell and every
  reader's spelling of them, which is a bigger question than this row.
- **The three `ja` rows that carried romaji rather than IPA no longer do, and this
  entry was already stale when it was written down.** Driving `hepburn_to_ipa` over
  every word of the column and reporting the position at which its `longest` gives
  up finds *none*: the extended-katakana block in `HEPBURN` and
  `ROUTE_FORBIDS["hepburn"]` between them closed it, the first by reading the morae
  and the second by refusing the row if anything is left. What replaced it is
  smaller and in the other direction -- 33 `ja` cells are byte-identical to their
  Hepburn, which is correct rather than unconverted: /doko/ really is `doko`.
- **espeak writes Turkish /e/ as `/æ/` before a coda liquid or nasal** on 98 cells:
  *gelmek* is `ɟælmɛk`, *lütfen* is `lytfæn`. The allophony is real, but `/æ/` is the
  wrong *letter* to hand a rule table -- `a` is Turkish's other vowel, so a reader
  gets `gal-` for `gel-`, which is a different word. One table overruled it in a
  `targets` block.
- `it` has no word-initial /ts/ in the whole column, so `onsetClusters` never
  learns that Italian can open a word with it and *Grazie* breaks as `grats-ie`.
  Italian orthography writes it `z`; the G2P is giving something else.
- **espeak's `hu` voice fuses a proclitic into the word after it**, so `nem
  beszélek` is the single token `nˈɛmbɛseːlɛk` -- and so are `nem értem`, `nem
  tudom`, `nem kérek`, `ez az` and `elnézést kérek`. `nem` is the most frequent word
  in a phrasebook's negatives, and a respelling then prints one unbroken word where
  the card shows two. It is also the *only* thing phrase-level phonemisation buys
  Hungarian: every phrase in the pack was phonemised both ways and the only
  differences are this fusion and stress demotion, never a segment. So `hu` is
  phonemised one word at a time -- see `WORD_AT_A_TIME` -- which fixes the boundaries
  and introduces exactly one artefact, the bare definite article `a` read as the
  *letter* and returned as `ˈɑː`, a long back rounded vowel Hungarian does not have.
  Repaired in `REPAIR["hu"]`.
- **espeak reads Hungarian `lj` as a palatal lateral.** Standard Hungarian has none:
  the yod-merger completed around 1800, AkH. rule 88 says the letter `ly` survives
  for a sound that does not, and `melyik` does come back correctly as `mˈɛjik`. But
  an orthographic `lj` -- `forduljon`, `aktiválja`, `használjon` -- comes back as
  `ʎj` on eleven rows, where the standard pronunciation is a long [jː]. One
  substitution fixes the phoneme and the length together.
- **espeak declines Hungarian's cross-morpheme assimilation** and reads the spelling
  instead: `nagysebességű` and `egyszerű` come back as `nˈɑɟʃɛbɛʃːeːɡyː` and
  `ˈɛɟsɛryː` where the usual readings are [nɑccɛ-] and [ɛccɛryː], and a geminate
  before a consonant is shortened on some rows (`jobbra`, `mellkasi`, `otthon`) and
  not others. All three are careful-speech readings rather than errors, so they are
  left. It does get the *within-word* assimilations right, which are the ones that
  change a letter: `biztosítás` is `bistoʃiːtaːʃ`, `segítség` is `ʃɛɡiːtʃːeːɡ`,
  `ezt` is `ɛst`. The one it drops outright is `egészség`, returned with a single
  `ʃ` where the length is the whole point of the word.
- **Hungarian stress is not read off espeak at all**, and does not need to be: it is
  on the first syllable of every word, without exception and without lexical
  contrast, so `hu_stress` writes it from the position. Which is as well -- even one
  word at a time espeak demotes some words to a secondary mark and no primary
  (`vagyok` is `vˌɑɟok`), and a word with no primary mark prints unmarked, which for
  an accented script is not a possible word.
- **espeak writes /y/ for three different vowels that are not /y/**, which is one
  defect wearing three hats and the most consequential entry here, since /y/ is a
  real phoneme in `fr de zh-Hans` and a rule table cannot tell the cases apart.
  Portuguese's reduced final [ɨ] is /y/ on 292 cells (`de nada` is `dʒy nˈadæ`),
  Vietnamese's ư [ɨ~ɯ] on 220, and Turkish's ü inconsistently -- `Günaydın` is
  right but `Özür` is `œzˈør`. Portuguese's final [ɐ] is likewise
  written **/æ/ on 412 cells** -- `nˈadæ`, `bˈoæ`, `dʒˈiæ` -- a vowel no variety of
  Portuguese has.
  Three rule tables have had to work around this with `targets` blocks.
- **`vi`'s centring diphthongs are marked now, and the mark goes on the *second*
  element** -- see the `vi` entry in `REPAIR`. This entry used to say the column
  split every Vietnamese syllable in two and to propose `biɛ̯t̪`, `ɗy̯əc`, `bu̯əj`;
  the diagnosis was right and two of the three spellings were wrong. ia/iê, ưa/ươ
  and ua/uô are *falling* diphthongs -- Kirby (2011: 384) -- so the nucleus is the
  first element and U+032F belongs on the offglide after it, uniformly:
  `biɛ̯t̪`, `ɗyə̯c`, `buə̯j`. Marking the first element instead would have made ə the
  nucleus of ươ and uô, which is backwards, and would have left the offglide in the
  syllable's *onset* rather than its nucleus.
  The measured cost was **349 extra syllables on 282 of vi's then-677 filled rows**
  -- 747 now -- and not the 380 on 287 this entry used to claim; `syllabify` puts
  every one of the 349 marks on a vowel that was starting a syllable of its own, so
  each removes exactly one and no row's count went up. The four rows where espeak spells an
  acronym out letter by letter (`kwˌiˈɛʐəː` QR, `ˌɛɜsˌiˈɛməː` SIM) keep their two
  syllables and should: there the `i` and the `ɛ` are different letter names.
- **What still prints is now a reader's problem rather than this column's.** A table
  whose orthography has no way to write a one-syllable /uə̯/ used to get the hyphen
  for free from the split. Thai gains its own native spelling (`buə̯j` -> `บ่วย`,
  `biɛ̯t̪` -> `เบี้ยต`) and Mandarin gains a legal syllable shape (`bi-èd` ->
  `bièd`), but English now piles letters: `mùa` is `moouh` where the curated sheet
  says `moo-uh`, on 8 rows of `vi__en__en-US.csv` -- the only 8 rows in the corpus
  this fix scored worse on, and all 8 differ from the curated sheet in the hyphen
  alone. Arabic is the same problem in a script that cannot absorb it at all: two
  harakat now stack on one consonant (`buə̯j` -> `بَُيْ`) on 282 rows, where the
  split used to give each vowel its own carrier. That is the `split_rising` case in
  `syllable_count` -- a fact about the reader, not about Vietnamese -- so it wants a
  nucleus or `splits` rule in `en__en-US.json` and `ar__ar-MSA.json`, not a change
  here.
"""
import argparse
import csv
import io
import json
import re
import subprocess
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


# --------------------------------------------------------------------- routes
# espeak voice per language. The suffixes are not decoration: `es` is Castilian,
# and `fr`/`pt` without a region raise "not supported".
VOICES = {"en": "en-us", "es": "es-419", "fr": "fr-fr", "de": "de", "pt": "pt-br",
          "it": "it", "id": "id", "sw": "sw", "tr": "tr", "ru": "ru", "hi": "hi",
          "ar": "ar", "vi": "vi", "el": "el", "hu": "hu", "fa": "fa", "ur": "ur",
          # `bn` and not a regional variant: espeak-ng ships one Bengali voice. The
          # two standards it would otherwise have to choose between differ
          # lexically -- পানি against জল -- rather than phonologically, and the pack
          # carries that in `text_alt`, where a voice could not.
          # This build's installed espeak-ng-data is 1.50 (Ubuntu jammy's package),
          # and Ukrainian's voice was only added upstream in 1.52 (espeak-ng#1480,
          # 2022) -- confirmed by diffing this package's `espeak-ng-data/lang/`
          # against upstream `docs/languages.md`, which lists `uk` under `zle` beside
          # `ru`. `pip3 install --user espeakng-loader` bundles a newer prebuilt
          # library and data tree that does carry it; point `phonemizer` at it with
          # `PHONEMIZER_ESPEAK_LIBRARY`/`PHONEMIZER_ESPEAK_DATA_PATH` (both read by
          # `EspeakWrapper` itself, so nothing in this file has to know) before
          # running this script for `uk`. See tmp/notes/ukrainian.md.
          #
          # **Point those two variables at the loader for `uk` alone, and never for a
          # `--only` list that includes another language.** The two libraries do not
          # agree, so pointing the newer one at an already-built column silently
          # re-derives it: German's `Fruehstueck` comes back frˈyːʃtʏk under the loader
          # and frˈyːʃtyk under Ubuntu's 1.50, and one settling run of the other
          # twenty-four languages moved about 320 cells that way, Russian worst. It
          # was caught by `tests/fonts.test.mjs` rather than by anything closer: /ʏ/
          # is a symbol only five of the twenty-eight reader tables have a rule for,
          # so six scripts could not draw what their respellings now emitted. Both
          # `--gaps` and `--check` were clean at the time, because a re-derived column
          # is internally consistent -- it is only wrong against the grade a reviewer
          # gave it. Rebuilding the same list with the system library restored all
          # twenty-four byte-for-byte, which is also how the drift was measured.
          #
          # The uncomfortable part is that the newer library is the *more accurate*
          # one here: `Fruehstueck` really is [ˈfʁyːʃtʏk] with a lax second vowel, so
          # the shipped German column writes /y/ where the language has /ʏ/. Upgrading
          # deliberately would mean re-deriving those cells, giving twenty-two reader
          # tables a `ʏ` rule modelled on their own `y`, and regrading German -- a pass
          # of its own rather than a side effect of adding a language, which is why
          # this is a note and not a change.
          "bn": "bn", "pl": "pl", "uk": "uk",
          # Marathi is in the same situation as Ukrainian, not a new one: this
          # build's espeak-ng-data 1.50 has no `mr` voice at all (confirmed with
          # `EspeakBackend.supported_languages()` against the system library before
          # reaching for the loader), and `espeakng_loader`'s bundled tree does --
          # `EspeakBackend('mr').phonemize(['नमस्कार, तुम्ही कसे आहात?'])` returns
          # `nəmskaːɾ tʊmhi kʌseː aːhaːt`, a plausible reading of "namaskār, tumhī
          # kase āhāt" with the schwa and the retained final /t/ both right. Needs
          # the same two environment variables as `uk`, and the same warning: run
          # `--only mr`, never a list that also touches an already-built language,
          # or the newer library silently re-derives cells nothing asked it to.
          "mr": "mr",
          # Dutch needed neither the loader nor a warning about it: unlike `uk` and
          # `mr`, which were both added to espeak-ng after this build's system
          # `espeak-ng-data` 1.50 was cut, `nl` has been in espeak-ng for a long time
          # and is present in the system package on PATH-less Ubuntu jammy --
          # confirmed with `EspeakBackend.supported_languages()` against the plain
          # system library, no `PHONEMIZER_ESPEAK_*` set, before even considering the
          # loader. Probed directly: `EspeakBackend('nl').phonemize(['Goedemorgen,
          # spreekt u Engels?'])` returns `ɣudəmɔrɣən spreːkt y ɛŋəls` -- ɣ for the
          # Dutch g (not Hindi's aspirate, not German's x), y for u (front rounded,
          # not English y), ʋ for w (labiodental approximant, not English [w]) all
          # correct on a second probe (`mɛɪn pɑspɔːrt kʋɛɪt` for "mijn paspoort
          # kwijt"). Built with `--only nl` against the same system library every
          # other already-built column was built with, so the two-libraries-disagree
          # hazard this comment block warns about for `uk`/`mr` does not apply here.
          "nl": "nl",
          # Malay has been in espeak-ng for a long time (unlike `uk`/`mr`,
          # recent additions), and the system package (1.50) carries it, so
          # no `espeakng_loader` is needed -- confirmed the same way `nl`'s
          # own entry was, by checking before reaching for the loader.
          "ms": "ms",
          # espeak-ng ships one Tamil voice and no regional variant, and it is used
          # rather than a romanisation route for one reason: **it implements Tamil's
          # positional voicing rule**, which the script itself does not write and
          # which no letter-by-letter table over `romanization_iso15919` could
          # recover, because the information is not in the letters. Probed on all
          # four environments before it was trusted -- word-initial voiceless
          # (கடை `kˈʌɖaɪ`, பால் `pˈaːl`), intervocalic voiced (அகம் `ˈaɡʌm`, எது
          # `ʲˈedʉ`), geminate voiceless (அப்பா `ˈappaː`, ஓட்டு `ˈoːʈʈʉ`) and
          # post-nasal voiced (தம்பி `tˈʌmbi`, ஐந்து `ˈaɪndʉ`, ஒன்பது `ˈonbʌdʉ`) --
          # and right in every one. See GRADE["ta"] for the two words it is wrong on.
          "ta": "ta",
          # Telugu, and **`te_dict` is in this build's installed 1.50 data tree**
          # beside `ta`, `kn` and `ml` under `espeak-ng-data/lang/dra/`, so the
          # `espeakng-loader` escape Ukrainian needed above is not needed here.
          # Checked before anything was installed.
          #
          # The reason it can be used at all is the opposite of Tamil's: Telugu
          # *writes* voicing and aspiration, all four series, so a romanisation route
          # over `romanization_iso15919` would have carried the same information. The
          # espeak route is taken because it also gets the things the letters do not
          # say -- vowel length is written but the anusvara's place of articulation is
          # not, and neither is the [m] it becomes word-finally, which is why
          # `te_anusvara` below exists. Probed on the four-way series before it was
          # trusted: ఖాళీ `kʰˈaːɭiː`, ఘంటం `ɡʰˈaɳʈam`, ధన్యవాదాలు `dʰˈanjaʋˌaːdaːlu`,
          # భోజనం `bʰˈoːdʒanam` -- aspiration emitted as a `ʰ` modifier on the stop and
          # right in every one, which is what makes this pack the first to put the
          # whole series in front of every reader table at once.
          "te": "te",
          # Romanian, and the opposite situation from Marathi/Ukrainian above:
          # checked before assuming the loader was needed, and it is not.
          # `/usr/lib/x86_64-linux-gnu/espeak-ng-data/lang/roa/ro` is already in
          # this build's system-package data (1.50), so `EspeakBackend('ro')`
          # finds it directly -- the Telugu precedent (`te_dict` already in the
          # 1.50 tree) rather than the Marathi/Ukrainian one. Never point
          # `PHONEMIZER_ESPEAK_LIBRARY`/`_DATA_PATH` at the loader for a `ro`
          # run: there is nothing here for the loader to fix, and doing it
          # anyway would risk the exact cross-language drift the `uk` comment
          # above describes, for zero benefit.
          "ro": "ro",
          # Czech, and the Telugu/Romanian situation rather than the Marathi/
          # Ukrainian one: `EspeakBackend.supported_languages()['cs'] == 'Czech'`
          # against the plain system library, no `PHONEMIZER_ESPEAK_*` set, so
          # this build's own 1.50 data tree already has it and the loader is
          # never touched for `--only cs`.
          #
          # Probed on exactly what Czech orthography is not transparent about,
          # matching the method `GRADE["pl"]`/`GRADE["hu"]` use for the same
          # kind of language. **ř devoicing after a voiceless consonant is
          # right**: `tři` -> `tr̝̊i`, `přes` -> `pr̝̊es`, both with the
          # voiceless ring correctly placed. **Word-initial stress is right on
          # every probe**, long words and proclitic fusion included
          # (`ˈaʊtomˌobil`, `do domu` -> `dˈodomu`) -- so, like Polish, stress
          # is looked up rather than derived: no `cs_stress` override function
          # is needed, because espeak already agrees with Czech's own
          # exceptionless first-syllable rule everywhere tried. **Syllabic r
          # and l are right** on every inflected form probed (krk, prst, smrt,
          # srp, trh, vlku, vlkodlak, vlna, plný, plzeň all correct) with one
          # dictionary-level exception: the bare headwords `vlk` (wolf) and
          # `plch` (dormouse) are spelled out letter-by-letter in isolation
          # (`veːelkaː`, `peːeltseːhaː`) regardless of context, which is a
          # defect in those two specific dictionary entries rather than in the
          # syllabic-consonant mechanism -- neither word is in this pack.
          # **What is wrong, and systematic**: word-initial/-medial `kd` never
          # voices to [ɡd] -- `kdo`, `kde`, `kdy`, `kdyby`, `nikdo`, `nikdy`
          # all keep a voiceless `k` where standard Czech has regressive
          # voicing assimilation (Palková, *Fonetika a fonologie češtiny*),
          # while the general assimilation rule is applied correctly
          # elsewhere (sbírka -> zbˈiːrka, prosba -> prˈozba, svatba ->
          # svˈadba, pod stromem -> pˈotstromem). Repaired below, because
          # `kdo/kde/kdy` are exactly the high-frequency interrogatives a
          # travel pack cannot avoid.
          "cs": "cs",
          # Punjabi, and **`pa_dict` is in this build's installed 1.50 data tree**
          # beside `hi`, `bn`, `ur`, `gu` and `mr` under `espeak-ng-data/lang/inc/`,
          # so the `espeakng-loader` escape Ukrainian and Marathi needed above is
          # **not needed here** -- checked with the plain system library and no
          # `PHONEMIZER_ESPEAK_*` set before anything was installed. Never point
          # those two variables at the loader for a `pa` run: there is nothing here
          # for the loader to fix and it would risk the cross-language drift the
          # `uk` comment describes for no benefit.
          #
          # **The reason this voice can be used is that it implements Punjabi
          # tonogenesis, which is the fact Punjabi is in the corpus to prove.** The
          # historical voiced aspirates ਘ ਝ ਢ ਧ ਭ are written and not said: word
          # initially they came out voiceless and unaspirated with a **low tone** on
          # the following vowel, and non-initially they left a **high tone** on the
          # preceding one. Probed word-initially before the voice was trusted, on all
          # five letters -- ਘੋੜਾ `kˈo+r.a`, ਘਰ `kˈʌ+ɾ`, ਝੂਠ `cˈu+ʈʰ`, ਢੰਗ `ʈˈʌ+nɡ`,
          # ਧੰਨਵਾਦ `tˌə+nnəvˈad`, ਭਾਰਤ `pˈa+ɾət` -- and right on every one, with the
          # tone written as an ASCII `+`, which is espeak's internal marker rather
          # than IPA and is repaired below. All 20 such words in the pack got it;
          # there is no lexicon miss of Tamil's kind.
          #
          # **What it does not do is the non-initial half**, and that is why
          # `pa_tone` below exists: ਦੁੱਧ comes back `dˈʊdʰ` and ਲਾਭ `lˈabʰ`, keeping a
          # voiced aspirate that modern Punjabi does not have, where the language says
          # [dʊ́d] and [lɑ́b]. The voice is internally inconsistent about the same
          # sound, which is what makes this an omission rather than a transcription
          # choice.
          "pa": "pa",
          # Swedish, confirmed with `EspeakBackend.supported_languages()` against
          # the plain system library (this build's espeak-ng-data 1.50 already
          # ships `sv`) before considering `espeakng_loader` at all -- no
          # `PHONEMIZER_ESPEAK_*` override needed, matching Czech's and Polish's
          # finding rather than Ukrainian's or Marathi's.
          #
          # **Probed for the one thing this language is in the corpus to prove --
          # lexical pitch (accent 1/accent 2, "anden" the duck against "anden" the
          # spirit) -- and the voice does not write it.** Both readings of `anden`
          # phonemize identically (`ˈandən`), and so do other standard minimal
          # pairs (`tomten`, `anden`); there is no tone letter, no extra stress
          # mark, nothing in the output that varies with which word was intended.
          # SAOL (Svenska Akademiens ordlista) *does* have a native notation for
          # this -- a superscript 3/4 after the long segment, in its own
          # pronunciation key -- so the omission is the G2P's, not the
          # orthography's; there is simply nothing here to carry to the `ipa`
          # column, and inventing marks espeak cannot produce would make every
          # unmarked row look like a claim of accent 1 rather than an absence of
          # data. See the reader-table notes below for what this means for
          # `sv__sv-SE.json`.
          #
          # **The sj/tj fricatives cost the corpus no new symbol.** `sjuk`,
          # `stjärna` and `sju` come back with the sj-sound written `sx` (ASCII
          # for /ɧ/, which `phonemesOf` splits into the already-common `s` + `x`);
          # `tjugo`, `kött` and `kyrka` get the tj-sound as plain `ɕ`, already in
          # the corpus from Polish's ś and Russian's palatalised sibilants. Loan
          # /ʃ/ (`garage`, `choklad`) is kept separate from both, correctly.
          #
          # **Vowel length is written on the vowel, as `ː`, which is what
          # `policy.length` in the reader table below needs** -- confirmed on
          # minimal pairs mat/matt, vit/vitt, sol/full (long vowel gets `ː`, short
          # vowel does not) rather than assumed from the orthography. What the
          # voice does *not* reproduce is Swedish's own spelling convention of
          # doubling the *following consonant* after a short stressed vowel
          # (väg/vägg): a handful of coda clusters before /t/ show the same
          # inconsistency un-repaired (`bort` keeps `rt`, `svart`/`kort` drop the
          # r entirely with no retroflex mark) with no single deterministic
          # substitution across them, unlike German's `??`, so it is left as a
          # graded weakness rather than patched.
          "sv": "sv",
          # espeak-ng ships one Gujarati voice and this build's **system**
          # espeak-ng-data 1.50 has it: `gu_dict` is in the installed tree and
          # `espeak-ng-data/lang/inc/gu` sits beside `hi`, `bn`, `pa`, `mr` and `ur`,
          # confirmed with `EspeakBackend.supported_languages()` against the plain
          # system library before reaching for anything else. So the
          # `espeakng_loader` escape `uk` and `mr` need is **not** needed here, and
          # per the warning on those two entries it must not be set for a run that
          # also touches an already-built language.
          #
          # It is used rather than a romanisation route over
          # `romanization_iso15919`, and unlike Tamil the reason is not that the
          # script hides something. Gujarati writes voicing and aspiration both, so a
          # letter-by-letter route would have carried the same information -- but the
          # voice supplies the three things the letters do not say and gets two of
          # them right: the ordinary reading of ઝ as [z] (see the fold list), the
          # deletion of the word-final inherent vowel (ઘર `ɡʰʌɾ`, હાથ `haːtʰ`,
          # પુરુષ `puɾuʂ`), and the anusvara's split between a nasal consonant before
          # a stop (પંજો `pʌɲɟoː`, રંગ `ɾʌŋɡ`, ઠંડી `ʈʰʌɳɖi`) and vowel nasalisation
          # elsewhere (હું `hũ`, નહીં `nʌhĩ`).
          #
          # **The four-way stop series survives intact**, which is the thing to probe
          # before trusting any Indic voice: ધન્યવાદ `dʰənjəʋaːd`, ભારત `bʰaːɾʌt`,
          # ખાવાનું `kʰaːʋaːnũ`, છે `cʰeː`, ઠીક `ʈʰiːk`, ફોન `pʰoːn`, દૂધ `duːdʰ`,
          # ઘર `ɡʰʌɾ`, થોડું `tʰoːɖũ`. Aspiration comes back as a `ʰ` modifier bound
          # to the stop, and over the finished column the count of `ʰ` is 655 and the
          # counts of the nine aspirated units sum to exactly 655 -- so there is no
          # bare `ʰ` anywhere and the Hindi `dʰ` bug cannot recur here for the
          # structural reason Telugu's entry gives rather than by luck.
          "gu": "gu",
          # Kannada, and **`kn_dict` is in this build's installed system
          # espeak-ng-data 1.50** -- `espeak-ng-data/lang/dra/kn` sits beside `ta`,
          # `te` and `ml`, and `EspeakBackend.supported_languages()['kn']` is
          # `'Kannada'` against the plain system library with no
          # `PHONEMIZER_ESPEAK_*` set, confirmed before reaching for anything else.
          # So the `espeakng_loader` escape `uk` and `mr` need is **not** needed
          # here, and per the warning on those two entries it must not be set for a
          # run that also touches an already-built language.
          #
          # Used rather than a romanisation route over `romanization_iso15919`, and
          # the reason is neither Tamil's nor Telugu's. Kannada writes voicing and
          # aspiration both, and it writes every vowel it pronounces including the
          # short/long e and o -- so a letter-by-letter route would have carried the
          # same segments. What the letters do **not** say is the anusvara's place of
          # articulation, and this voice gets it right in **every environment the
          # pack contains**, checked one by one before it was trusted: ಂಬ `mb`
          # (ತುಂಬಾ `tumbaː`), ಂಪ `mp`, ಂಭ `mbʰ`, ಂಸ `ms` (ಮಾಂಸ `maːmsɐ`), ಂತ `nt`,
          # ಂದ `nd`, ಂಧ `ndʰ`, ಂಟ `ɳʈ` (ಪಾಯಿಂಟ್ `paːjiɳʈ`), ಂಡ `ɳɖ`, ಂಕ `ŋk`,
          # ಂಖ `ŋkʰ`, ಂಗ `ŋɡ`, ಂಜ `ɲɟ` (ಸಂಜೆ `sɐɲɟe`), and word-finally `m`
          # (ಎಟಿಎಂ `eʈiem`). That is the whole of what `te_anusvara` had to be
          # written by hand for and what `pa_nasal` had to regularise, so **no new
          # per-language function is needed here** -- which is Gujarati's outcome
          # rather than Telugu's.
          #
          # **The full four-way stop series survives, all ten aspirates**, which is
          # the thing to probe before trusting any Indic voice: ಧನ್ಯವಾದ
          # `dʰɐnjɐvaːdɐ`, ಭಾರತ `bʰaːɹɐtɐ`, ಖಾಲಿ `kʰaːli`, ಘಂಟೆ `ɡʰɐɳʈe`, ಫೋನ್
          # `pʰoːn`, ಥಟ್ಟನೆ `tʰɐʈʈɐne`, ಛತ್ರಿ `cʰɐtɹi`, ಝರಿ `ɟʰɐɹi`, ಠೀಕು `ʈʰiːku`,
          # ಢಾಳ `ɖʰaːɭɐ`. Aspiration comes back as a `ʰ` modifier bound to the stop,
          # and over the finished column the count of `ʰ` is 152 while the counts of
          # the eight aspirated units the pack actually produces (`pʰ dʰ tʰ bʰ kʰ ʈʰ
          # cʰ ɡʰ`) sum to exactly 152 -- so there is **no bare `ʰ` anywhere** and
          # the Hindi `dʰ` bug cannot recur, for the structural reason Telugu's entry
          # gives rather than by luck. `ɟʰ` and `ɖʰ` have no row in this pack: ಝ and
          # ಢ are real Kannada letters that no concept in the bank happens to need,
          # which is a fact about the bank rather than about the language.
          #
          # **Gemination is written as a doubled consonant, not as a length mark**,
          # checked over the whole pack: ಇಲ್ಲ `illɐ`, ಇದ್ದಾರೆ `iddaːɹe`, ಗಡ್ಡೆ
          # `ɡɐɖɖe`, and there is **not one consonant+`ː` sequence in the column**.
          # So `GEMINATE_DOUBLES` is not needed, unlike Punjabi's and Gujarati's.
          "kn": "kn",
          # **espeak-ng has an Oriya voice and it is in the *system* 1.50 tree**, so
          # no `espeakng_loader` is needed -- checked the way `nl`'s and `kn`'s were,
          # by phonemising the pack under both libraries and comparing. The two
          # builds are **identical on every row**, including the two defects below,
          # so pointing this pack at the newer library would buy nothing and is not
          # done. See `GRADE["or"]`.
          #
          # The voice gets the one thing a Devanagari-shaped assumption gets wrong:
          # **Odia's inherent vowel is [ɔ] and not [ə]**, and it is not deleted
          # word-finally -- କଟକ comes back `kˈɔʈkɔ`, which is the word. Two things
          # it does not get are repaired on the way in and on the way out: `OR_WA`
          # and `or_nukta`.
          "or": "or",
          # Nepali is in this build's **system** espeak-ng-data (1.50) directly --
          # unlike `mr`/`uk`, no `espeakng_loader` is needed. Confirmed with
          # `EspeakBackend.supported_languages()['ne']` and a direct probe against the
          # plain system library, no `PHONEMIZER_ESPEAK_*` set:
          # `EspeakBackend('ne').phonemize(['नमस्ते'])` -> `'nəmʌsteː '`, a correct
          # reading with the schwa retained. See `REPAIR["ne"]` for the one defect
          # this voice shares with `hi`/`mr`.
          "ne": "ne",
          # Malayalam is in this build's **system** espeak-ng-data (1.50) directly:
          # `ml_dict` sits beside `kn_dict`, `ta_dict` and `te_dict`, and
          # `EspeakBackend.supported_languages()['ml'] == 'Malayalam'` against the
          # plain system library with **no `PHONEMIZER_ESPEAK_*` set**. So the
          # `espeakng-loader` escape `uk` and `mr` need is not needed here, checked
          # before installing or exporting anything.
          #
          # **This voice gets four things right that had to be repaired by hand for
          # one or more of its Dravidian siblings, and it is the only one of the four
          # that distinguishes the two rhotics.**
          #
          # **The two rhotics, and they are phonemic in Malayalam.** ര is `ɾ` and റ
          # is `r`, and the pair contrasts: കര `kˈɐɾɐ` *shore* against കറ `kˈɐrɐ`
          # *stain*. So both symbols are kept, which is the **opposite** of
          # `REPAIR["kn"]`'s `ɹ` -> `r` fold -- there one phoneme was coming back in
          # two symbols on no principle, here two phonemes are coming back in two
          # symbols correctly. 465 `ɾ` and 133 `r` in the finished pack, and the
          # chillu ർ (which is റ's chillu, not ര's) comes back `ɾ` only where sandhi
          # has resolved it to ര.
          #
          # **The chillu letters are read correctly.** ൺ `ɳ` (കൺ `kˈɐɳ`), ൻ `n`
          # (അവൻ `ˈɐvən`), ർ `ɾ` (അവർ `ˈɐvəɾ`), ൽ `l` (പാൽ `pˈaːl`), ൾ `ɭ`
          # (ആൾ `ˈaːɭ`) -- the standalone consonant forms that are Malayalam's
          # distinguishing feature against Tamil, Telugu and Kannada, and there is no
          # per-language function here for them because none is needed.
          #
          # **The samvrutokaram is emitted, as `ɨ`, and it is the reason this column
          # carries information the other three Dravidian ones do not.** A word-final
          # ് in Malayalam is not silence but a very short central vowel:
          # ടിക്കറ്റ് `ʈˈikːəʈʈɨ`, ഒന്ന് `ˈonnɨ`, വാക്ക് `vˈaːkːɨ`, ഉണ്ട് `ˈuɳʈɨ`.
          # `ɨ` has a rule in **all 41** reader tables (it is Polish's y and Russian's
          # ы), so keeping it costs nothing and dropping it would lose a syllable on
          # 436 cells.
          #
          # **The full four-way stop series survives**, which is the thing to probe
          # before trusting any Indic voice: ഭാരതം `bʰˈaːɾədəm`, ഖാലി `kʰˈaːli`,
          # ഘടികാരം `ɡʰˈɐɖiɡˌaːɾəm`, ഫോൺ `pʰˈoːɳ`, ഥ `tʰˈɐ`, ഛത്രം `cʰˈɐtɾəm`,
          # ഝ `ɟʰˈɐ`, ഠ `ʈʰˈɐ`, ധനം `dʰˈɐnəm`. Over the finished column the count of
          # `ʰ` and the counts of the aspirated units sum to the same number, so
          # there is no bare `ʰ` and the Hindi `dʰ` bug cannot recur.
          #
          # **One aspirate is wrong and it reaches no row.** ഢ (ḍha) comes back `ʈʰ`
          # -- voicing lost as well as aspiration kept on the wrong stop -- so the
          # voice has no `ɖʰ` at all. No concept in the bank needs ഢ, which is a fact
          # about the bank rather than about the language; recorded so that the next
          # row to reach it knows.
          #
          # **Gemination is written two ways and the split is by consonant.** `k`,
          # `t` and `p` come back with a length mark (`ʈˈikːəʈʈɨ`, 462 cells) and the
          # other thirteen consonants come back doubled (`ˈillɐ`, `ˈɐmmɐ`, `ʈʈ`, 515
          # cells) -- one phenomenon, two notations. So `ml` joins
          # `GEMINATE_DOUBLES`, unlike `kn`, which had no `Cː` at all.
          "ml": "ml",
          # Croatian, and the Czech/Romanian/Telugu situation rather than the
          # Marathi/Ukrainian one: `EspeakBackend.supported_languages()['hr'] ==
          # 'Croatian'` against the plain system library with no `PHONEMIZER_ESPEAK_*`
          # set, so 1.50's own data tree already has it and **the loader is never
          # touched for `--only hr`** -- there is nothing here for it to fix, and
          # setting it anyway would risk the cross-language drift the `uk` block above
          # describes for no benefit.
          #
          # What this voice gets right is the part Croatian orthography is genuinely
          # about: the digraphs and the two affricate pairs the alphabet distinguishes
          # and most foreigners merge. `č`/`ć` come back `tʃ`/`tɕ` and `dž`/`đ` come
          # back `dʒ`/`dʑ` -- four distinct sounds, four distinct transcriptions --
          # and `lj`/`nj` come back `ʎ`/`ɲ` rather than as l+j and n+j. Syllabic r is
          # right on every probe (vrh, prst, srce, četvrtak, trbuh) and regressive
          # voicing assimilation is applied across a word boundary as well as inside
          # a word (`zovite` after `vas` gives `vˈaz`, `Pred klasifikatorom` gives
          # `pɾˈɛt`).
          #
          # What it gets wrong is **allophonic noise on a five-vowel system**, and
          # it is systematic rather than lexical: over the pack's 904 chunks the
          # column came back with `ɪ` 963 times against `i` 338, `æ` 843 against `a`
          # 457, `ɛ` 725 against `e` 429, `ʊ` 355 against `u` 191, plus `ɑ` 105 and
          # `ɾ` 309 against `r` 251. Croatian has five vowels and one rhotic and no
          # reduction of any of them, so all six splits are folded in `REPAIR["hr"]`
          # -- which is the one repair in this file that makes a language contribute
          # *fewer* symbols to the other readers' tables rather than more.
          #
          # And **stress is not written above two syllables**: see `hr_stress`.
          "hr": "hr",
          # Finnish, and the Czech/Swedish/Croatian situation rather than the
          # Marathi/Ukrainian one: `EspeakBackend.supported_languages()['fi'] ==
          # 'Finnish'` against the plain system library with no `PHONEMIZER_ESPEAK_*`
          # set, so 1.50's own data tree already carries it and **the loader is never
          # touched for `--only fi`**. Checked before reaching for it, and there is
          # nothing here for it to fix.
          #
          # Finnish orthography is very nearly phonemic, so the interesting question
          # is not whether the letters are read correctly -- they are -- but what the
          # voice does with the three things the letters do not settle. Measured over
          # the finished pack, 909 chunks and 1,947 polysyllabic word tokens:
          #
          # **Vowel length is right, on all eight vowels.** Finnish writes it double
          # and espeak writes `ː`: tuli/tuuli `tˈuli`/`tˈuːli`, kala/kaala, mene/
          # meneekö, koto/kooto, kylä/kyylä, hätä/häätö, tori/toori, and `saapas
          # teeskennellä liikaa koodi kuuma hyytelö määrä möö` all with the mark.
          # This is the column `policy.length` in a reader table needs and it needs no
          # repair.
          #
          # **Consonant gradation needs nothing, because the orthography has already
          # done it**: katu/kadulla, tupa/tuvassa, sänky/sängyssä, apu/avun,
          # lukko/lukon, pankki/pankin, hattu/hatun all come back reading the letters
          # that are there. What gradation *does* cost is the geminate notation below,
          # because half of gradation is a length alternation.
          #
          # **Stress is a blind positional rule, and for Finnish that is the right
          # answer rather than a lucky one.** Croatian's check run on Finnish: the
          # primary mark lands on the first syllable of 1,790 of the 1,792 polysyllabic
          # tokens that carry one, and the rule fires on words no dictionary can hold
          # -- `kelpolattinen` -> `kˈelpolˌatːɪnen`, `murtovisaliokas` ->
          # `mˈurtovˌisalˌiokas`, `glaakkoteemus` -> `ɡlˈaːkːotˌeːmus` -- with the
          # secondary marks on the odd syllables where Finnish puts them. Finnish
          # primary stress is initial and exceptionless, so a rule is all it needs.
          # The two exceptions are inside `note` rows, which this script skips.
          #
          # **What it gets wrong is the Greek function-word case**, on 155 of those
          # 1,947 tokens (8.0%) and specifically the most frequent words in the
          # language: `minä` is `mˌinæ`, `tämä` `tˌæmæ`, `olen` `ˌolen`, `tässä`
          # `tˌæssæ`, `joka` `jˌoka` -- a secondary mark and no primary at all, or no
          # mark at all. A Finnish word with no stress is not a possible Finnish word.
          # Repaired in `fi_stress`.
          #
          # Two smaller findings. Word boundaries survive: unlike Hungarian's `nem`,
          # no Finnish proclitic is fused into the word after it (4 of 909 chunks
          # disagree on word count and all four are acronyms or digits), so `fi` stays
          # out of `WORD_AT_A_TIME`. And **Finnish costs the other reader tables
          # nothing**: the finished column emits 31 distinct characters and every one
          # is already somewhere in the corpus, so unlike Klingon's `ɬ` or Czech's
          # `r̝` no existing table gains a rule for it.
          "fi": "fi",
          # **Armenian, and `hy` rather than `hyw`, which is a language decision and
          # not a voice one.** espeak-ng 1.50 ships both -- this build's *system*
          # tree, no `espeakng_loader` and no `PHONEMIZER_ESPEAK_*` involved, checked
          # with `EspeakBackend.supported_languages()` against the plain system
          # library before anything else. `hy` is Eastern Armenian, the standard of
          # the Republic of Armenia; `hyw` is Western, the diaspora variety. The
          # difference is not an accent: Western has undergone a consonant shift
          # Eastern has not, so the two voices disagree on the *identity* of most
          # stops. Probed on the pack's own words rather than assumed -- բարև is
          # `baɹˈev` in `hy` and `pʰaɹˈev` in `hyw`, ջուր is `dʒˈur` against
          # `tʃʰˈur`, տուն is `tˈun` against `dˈun`, պանիր is `panˈir` against
          # `banˈir`, մեկ is `mˈek` against `mˈeɡ`. A card for a traveller in Armenia
          # has to be the Eastern one, and a Western column would have printed the
          # wrong sound on every stop in the pack.
          #
          # **Stress is a blind positional rule, and Armenian is Finnish's case in
          # mirror image**: the primary mark lands on the *final* syllable, which is
          # Armenian's own exceptionless rule, and the voice gets the one exception
          # right as well -- a final unstressable ը pulls the mark back, so սառը is
          # `sˈarə` and not *sarˈə*. So the mark is kept rather than stripped, unlike
          # Georgian's, where the sources disagreed and espeak's placement was a
          # constant and therefore not evidence either way.
          #
          # What it gets wrong is all notation, and is in `REPAIR["hy"]`.
          "hy": "hy"}

# Phonemised one word at a time rather than a phrase at a time, which every other
# espeak language is.
#
# Phrase-level is deliberate elsewhere: French liaison and Spanish cross-word
# assimilation only appear if the words are given to espeak together. Hungarian gets
# nothing from it and loses two things. Measured rather than assumed -- every phrase
# in the pack was phonemised both ways, and the *only* differences are word fusion
# and stress demotion, never a segment: `hat gyerek`, `vonat jegy` and every other
# assimilation environment come out identical.
#
# What it loses is word boundaries. espeak's Hungarian dictionary fuses a proclitic
# into the word after it -- `nem beszélek` is one token `nˈɛmbɛseːlɛk`, and so are
# `nem értem`, `nem tudom`, `nem kérek`, `ez az` and `elnézést kérek` -- and `nem` is
# the most frequent word in a phrasebook's negatives. A respelling then prints one
# unbroken word where the card shows two, so the two columns stop lining up.
WORD_AT_A_TIME = {"hu"}

# Languages read off a curated romanisation column instead, and which column.
#
# Klingon and Quenya are here for the opposite reason from the first three. Those
# have a native orthography a letter-by-letter route cannot read, so the
# romanisation is a *convenience*. These two have no published native text at all:
# every source prints Okrand's or Tolkien's Latin transcription, so the romanisation
# is the attested cell and `text` is transliterated *out* of it by
# `scripts/transliterate_native.py`. Reading `text` here would ask the `okrand` and
# `appendix-e` routes to phonemise pIqaD and tengwar codepoints, which is not what
# either of them is a table of.
ROMANISED = {"zh-Hans": "romanization_pinyin", "ja": "romanization_hepburn",
             "ko": "romanization_rr", "he": "romanization_bgn",
             "tlh": "romanization_okrand", "qya": "romanization_appendix-e",
             # **Amharic is here for a reason none of the other five has: the fidal
             # carries *less* information than the romanisation, so the romanisation
             # is the authored cell and `text` is derived from it.** Amharic
             # geminates phonemically -- አለ is both *ala* "he said" and *alla* "there
             # is", one and the same string of letters -- and the script does not
             # write gemination at all. Nor does espeak's `am` voice: probed over 90
             # words it emits **zero** length marks. So the `ipa` column is the only
             # column in an Amharic row that can carry it, which is Tamil's finding
             # about voicing arrived at from the other end. The same column also
             # resolves the sixth order, whose vowel is pronounced in ስንት /sɨnt/ and
             # not in ገንዘብ /ɡənzəb/ -- a distinction BGN/PCGN's own Note 1 delegates
             # to pronunciation and espeak gets wrong on most polysyllables.
             "am": "romanization_bgn",
             # **Arabic is the one romanised pack with a voice.** The voice reads
             # unvowelled script and guesses the short vowels it leaves out -- يوجد
             # came back as the bare consonants `jwdʒd` on twenty rows -- where the
             # pack's ALA-LC column writes every one. A row with no romanisation is
             # still read in the script by the voice: see `reads_script`.
             "ar": "romanization_ala-lc"}


def reads_script(code, romanisation):
    """Whether a row of `code` is read in its own script rather than its romanisation:
    in every pack with no romanisation route, and in a romanised pack with a voice
    wherever the row has no romanisation to read."""
    return code not in ROMANISED or (code in VOICES and not romanisation.strip())


# Whether espeak's word-level stress marks are kept.
#   keep    the language has lexical stress and espeak finds it
#   phrase  stress is phrasal, so only the last word of a run keeps its mark
#   none    the language has no lexical stress; espeak marks one anyway
#
# This is the curated `has_lexical_stress` boolean `content/RESPELL-PILOT.md` §7
# asks for, except that it lives here rather than in `data/registry/languages.csv`.
# A rule table cannot derive it -- espeak emits `ˈ` for Korean and Vietnamese,
# which have no lexical stress at all -- but it does not need to be told either, if
# the generator simply does not write a mark it cannot justify.
STRESS = {"fr": "phrase", "ko": "none", "vi": "none", "ja": "none",
          # **Punjabi stress is not contrastive and espeak's is the first syllable**,
          # which is Telugu's finding in another language and was measured the same
          # way. Over the 671 polysyllables of the finished pack, espeak's primary
          # mark agrees with "the first syllable" on **72%**, with "the penult" on
          # 62%, with "the leftmost heavy syllable" on 52% and with "the rightmost
          # heavy syllable" on 12% -- so it follows no rule Punjabi grammars state,
          # and ਗੁਰਮੁਖੀ comes back `ɡˈʊɾəmˌʊkʰi` where the word is [ɡʊɾmʊkʰˈi].
          #
          # And there is a second reason here that Telugu did not have: **this column
          # already carries prominence, as tone.** Punjabi's contrastive prominence is
          # the high/low tone `pa_tone` writes, and adding a non-contrastive stress
          # mark beside it would give one column two prominence devices -- an acute
          # for a Spanish reader on a syllable the language does not stress, next to a
          # tone the language does. Tamil refused a stress prime for the same reason.
          "pa": "none",
          # **Kannada stress is not contrastive and espeak's is the first syllable,
          # unconditionally** -- which is a sharper measurement than Punjabi's or
          # Gujarati's, because the number is not a percentage. Over the **1,772**
          # polysyllables of the finished pack the primary mark lands on the first
          # syllable **1,772 times**, so this voice is applying a rule rather than
          # looking anything up.
          #
          # The rule it is applying is roughly Kannada's own. Sridhar (*Kannada*,
          # Descriptive Grammars, 1990) and Schiffman both state that Kannada has no
          # phonemic stress and that such prominence as there is falls on the initial
          # syllable **unless that syllable is light and the next holds a long
          # vowel** -- ಪ್ರಯಾಣ, ವಿಮಾನ, ಸಹಾಯ. **77 of the pack's 858 distinct
          # polysyllables (9%) are in that environment by vowel length alone**, and
          # espeak never implements the exception. Deriving it the way `hu_stress`
          # does does not reach, for Telugu's reason: the exception is stated over
          # syllable *weight* and nothing here syllabifies.
          #
          # So the mark is dropped, which is what Tamil, Telugu, Punjabi and Gujarati
          # all do: it would be a capital for an English reader and an acute for a
          # Spanish one on a syllable the language does not contrast, and Kannada
          # vowels do not reduce, so an unmarked respelling is fully intelligible.
          "kn": "none",
          # **Malayalam is the one Dravidian voice here that implements the real
          # prominence rule rather than a blind initial one, and the mark is dropped
          # anyway.** Over the 1,759 polysyllables of the finished pack the primary
          # lands on the first syllable 1,571 times, elsewhere 182 times and nowhere
          # 6 times -- so, unlike Kannada's 1,772 of 1,772, this is not a positional
          # rule. **179 of the 182 exceptions have a long vowel in the stressed
          # syllable** and a short one in the first (`uɳɖˈoː`, `ʲendˈaːɳɨ`,
          # `mɐlˈeːrijɐ`, `pɐɾˈaːdi`), which is exactly the rule Asher & Kumari
          # (*Malayalam*, Descriptive Grammars, 1997) state: prominence on the
          # initial syllable **unless** it holds a short vowel and the next holds a
          # long one. So this voice is not guessing.
          #
          # It is dropped regardless, and for the reason Tamil, Telugu, Punjabi,
          # Gujarati and Kannada all drop theirs: Malayalam has no phonemic stress,
          # so the mark would print as a capital for an English reader and an acute
          # for a Spanish, Russian or Greek one on a syllable the language does not
          # contrast. What is lost is real and non-contrastive; recorded rather than
          # derived, because deriving it correctly is what the voice already does.
          "ml": "none",
          "zh-Hans": "none", "th": "none", "tlh": "none",
          # **Persian stress is not lexical, and espeak's is wrong in a systematic
          # direction, so this is the one place both halves of the rule agree.**
          #
          # Persian stress is predictable from morphology: the final syllable of a
          # nominal, the *prefix* of a prefixed verb (mi-, be-, na-), and never an
          # enclitic. espeak prefers the initial syllable of a nominal, which is the
          # opposite of the rule -- `kˈetɑb` for ketā́b, `xˈɑne` for khāné, `mˈardom`
          # for mardóm, `pˈolis` for polís, `pˈezeʃk` for pezešk, `kˈomak` for komák,
          # `bimˈɑrestˌɑn` for bimārestā́n. Keeping it would tell all twenty-two
          # reader tables to shout the wrong syllable.
          #
          # Deriving it the way `hu_stress` does was the alternative and it does not
          # work here: Hungarian's rule is positional and exceptionless, Persian's
          # runs in *opposite directions* for nominals and verbs, and nothing in this
          # pipeline knows which a word is. `می`/`نمی` are detectable from the text
          # and the rest of the verb prefixes are not, so a derived mark would be
          # right on the nouns and backwards on half the verbs -- and a mark in the
          # wrong place is worse than no mark, because a reader with no capital falls
          # back on their own language's default while a reader with the wrong capital
          # is actively misled.
          #
          # What it costs is small and that is the third reason: Persian vowels do not
          # reduce, so an unstressed syllable is spelt and said the same as a stressed
          # one and an unmarked respelling is fully intelligible. Russian, where the
          # vowel quality depends on the stress, could not have made this trade.
          "fa": "none",
          # **Tamil stress is not contrastive, and espeak's is wrong in exactly the
          # place the generalisation has an exception -- so this is Persian's case,
          # not Hungarian's.**
          #
          # Keane's IPA illustration of Tamil (Journal of the IPA 34(1), 2004) states
          # that stress is not contrastive, and that the first syllable tends to be
          # prominent *unless* it is short and the second syllable holds a long vowel.
          # espeak marks the first syllable and never that exception: விமானம் comes
          # back `vˈimaːnʌm` where the generalisation puts the prominence on `maː`,
          # and that shape covers a large class of the Sanskrit-derived nouns this
          # pack is full of -- சுற்றுலா, பரிசோதனை, மருத்துவமனை, கடவுச்சீட்டு.
          #
          # Deriving it the way `hu_stress` does was the alternative and it does not
          # reach: Hungarian's rule is positional and exceptionless, and Tamil's
          # exception is stated over *syllable weight*, which needs a syllabification
          # this script does not do. A mark in the wrong place is worse than no mark
          # -- the Persian argument -- and it costs less here than it does there,
          # because Tamil vowels do not reduce: an unstressed syllable is said
          # exactly as a stressed one, so an unmarked respelling is fully
          # intelligible rather than merely flat.
          "ta": "none",
          # **Telugu is Tamil's case exactly, and the exception is the same one.**
          #
          # Krishnamurti and Gwynn's *A Grammar of Modern Telugu* (OUP 1985) states
          # that stress is not contrastive and that the first syllable is prominent
          # *unless* it is light and the second holds a long vowel, in which case the
          # second takes it. espeak marks the first syllable unconditionally and never
          # that exception, and the exception is a large class in this pack -- the
          # Sanskrit-derived nouns in -āṇaṁ and -ānaṁ: విమానం comes back `ʋˈimaːnan`
          # where the rule puts the prominence on `maː`, and so do ప్రయాణం, సహాయం,
          # పరిశోధన. It is right where the first syllable is heavy (ధన్యవాదాలు
          # `dʰˈanja…`), which is what makes this a rule error rather than a lexicon
          # one.
          #
          # Deriving it the way `hu_stress` does does not reach, for Tamil's reason:
          # the exception is stated over syllable *weight*, and nothing here
          # syllabifies. A mark in the wrong place is worse than no mark, and it costs
          # less here than in Russian because Telugu vowels do not reduce -- an
          # unstressed syllable is said exactly as a stressed one.
          "te": "none",
          # **Filipino stress is lexical and contrastive** -- `buhay` "life"
          # [ˈbuhaj] against `buhay` "alive" [buˈhaj] is the textbook pair -- so
          # this is not Hungarian's case (positional, exceptionless, worth
          # deriving). It is closest to Persian's: there is nothing mechanical to
          # derive it from, and unlike Persian there is not even a morphological
          # rule to try, because there is no espeak voice and no machine-readable
          # pronouncing dictionary for Tagalog/Filipino to look one up from either
          # (`fil_to_ipa` never emits a stress mark at all, so this entry changes
          # nothing in practice -- it is here to make the decision explicit and
          # searchable rather than an accident of a function that happens not to
          # produce one).
          "fil": "none",
          # **Hausa has no stress system at all** -- prominence is carried by tone,
          # not by stress, and `ha_to_ipa` never emits a stress mark because there
          # is no mechanism here that writes tone either (see the note above
          # `ha_to_ipa`). This entry documents that absence rather than papering
          # over it with a positional guess Hausa grammars do not make.
          "ha": "none",
          # **Gujarati stress is not contrastive and espeak marks the penult even
          # when the penult is a schwa**, which is exactly the half of the rule the
          # language does not follow. Measured over the 1,650 polysyllables of the
          # finished pack: espeak's primary mark agrees with "the penult" on 84%,
          # with the first syllable on 54%, with the leftmost long vowel on 52%, with
          # the antepenult on 1% -- and with **Gujarati's own rule on only 67%**.
          # That rule is Mistry's (*Gujarati Phonology*, 1997) and Cardona's (*A
          # Gujarati Reference Grammar*, 1965): the penultimate vowel, unless it is
          # /ə/, in which case the one before it. કેટલો comes back `keːʈˈʌloː` where
          # the word is [ˈkeʈlo], and a third of the pack's polysyllables carry the
          # mark on a schwa in the same way.
          #
          # **Deriving it the way `hu_stress` does was considered and refused**, and
          # the reason is a property of this column rather than of the language: the
          # rule's condition is stated over vowel *quality*, and this voice writes
          # the one Gujarati inherent vowel two ways -- `ʌ` on 905 cells and `ə` on
          # 440, on no discernible principle beyond espeak's own stress placement --
          # so the predicate the derivation needs is the distinction the column does
          # not reliably carry. An unmarked respelling costs nothing here: Gujarati
          # vowels do not reduce, and a wrong mark is a capital for an English reader
          # and an acute for a Spanish one on a syllable the language does not
          # stress. Tamil, Telugu, Punjabi, Persian and Filipino all reached "none"
          # by one or other half of this argument.
          "gu": "none",
          # **Amharic stress is not lexical and this route writes none**, so the
          # entry is a decision made explicit rather than a filter on anything --
          # `am_to_ipa` emits no mark at all, the way `fil_to_ipa` does not. Amharic
          # prominence is phrasal and largely predictable from the gemination and
          # vowel length already in the column; Leslau's grammar and the *Handbook of
          # the IPA* illustration both state that it is not contrastive, and there is
          # no espeak mark to keep or drop because the espeak route is not used.
          "am": "none",
          # Lao has no phonemic stress -- prominence is at the phrase level and is
          # not lexical -- and `lao_to_ipa` emits no mark at all, the way
          # `am_to_ipa` and `fil_to_ipa` do not. So this entry documents rather than
          # strips, which is Amharic's and Filipino's shape. What Lao *does* write
          # is tone, and that is a property of the syllable rather than of the word.
          "lo": "none"}

# Which packs write `text` in something other than the Latin alphabet, so that a
# Latin run left in one is a loanword rather than the language. `tlh` and `qya` are
# in here because their `text` is pIqaD and tengwar; the gate finds nothing to
# refuse in either -- neither pack quotes a Latin loanword -- and they are named
# anyway so that the next row that does quote one is asked the same question.
NON_LATIN = {"zh-Hans", "ja", "ko", "th", "hi", "ar", "ru", "el", "tlh", "qya", "he",
             "fa", "ur",
             # Georgian writes most of its loanwords in Mkhedruli -- ვაი-ფაი,
             # სიმ ბარათი, პინ-კოდი, ბანკომატი, როუმინგი -- so this gate finds only
             # the three cells that really are Latin on a Georgian sign: `eSIM`,
             # the `QR` of `QR კოდი` and the `B2 · BPK · bakso` pork-code row, which
             # is Indonesian and is a `note`-like verbatim quote. The first two have
             # a `LOANWORDS["ka"]` reading.
             "ka",
             # Bengali writes every loanword in its own script -- ওয়াই-ফাই, এটিএম, সিম,
             # প্ল্যাটফর্ম -- so the pack quotes no Latin at all and this gate finds
             # nothing to refuse. Named anyway, so the next row that does quote a
             # Latin acronym is asked the same question.
             "bn",
             # Tamil writes its loanwords in its own letters too -- வைஃபை, சிம் கார்டு,
             # ஏடிஎம், க்யூஆர், போர்டிங் பாஸ் -- so no `text` cell in the pack quotes
             # Latin, checked over all 826. `atm-cash.pin` and `sim-data.esim` keep
             # `PIN` and `eSIM` in `text_alt`, which takes no `ipa`. Named anyway, so
             # the next row that does quote one is asked the same question.
             "ta",
             # Telugu writes its loanwords in its own letters too -- పాస్పోర్ట్,
             # ప్లాట్ఫారం, వైఫై, ఏటీఎం, సిమ్ కార్డు, బోగీ -- so no `text` cell that
             # this script transcribes quotes Latin, checked over all 828. `PIN`,
             # `eSIM` and `1,00,000` are in `text_alt`, which takes no `ipa`, and the
             # six rows that really do quote Latin (`shi yi`, `juuichi`, `saa moja`,
             # `B2`, `bakso`, `damn`) are all `note` rows, which this script skips on
             # principle. Named anyway, so the next row that does quote one is asked
             # the same question.
             "te",
             # Punjabi writes its loanwords in Gurmukhi too -- ਏਟੀਐਮ, ਵਾਈ-ਫ਼ਾਈ,
             # ਪਿਨ ਨੰਬਰ, ਈ-ਸਿਮ, ਕਿਊਆਰ ਕੋਡ, ਪਾਸਪੋਰਟ, ਪਲੇਟਫ਼ਾਰਮ -- so no `text` cell
             # this script transcribes quotes Latin, checked over all 831. `PIN`,
             # `eSIM`, `1,00,000` and the ASCII digits ride in `text_alt`, which takes
             # no `ipa`. Three rows really do quote Latin and all three are refused
             # here rather than guessed at: the two Chinese/Japanese `note` rows,
             # which this script skips on principle, and `common-signs.pork-code`,
             # whose whole content is `B2 · BPK · bakso` -- the gate doing exactly
             # the job its comment describes, which is what Telugu's own pork-code
             # row records.
             "pa",
             # Gujarati writes its loanwords in its own letters too -- એટીએમ,
             # વાઇ-ફાઇ, પિન, ઈ-સિમ, ક્યુઆર કોડ, પાસપોર્ટ, પ્લૅટફૉર્મ -- so no `text`
             # cell this script transcribes quotes Latin, checked over all 832.
             # `PIN`, `eSIM` and the ASCII digits ride in `text_alt`, which takes no
             # `ipa`. Four rows really do quote Latin and all four are refused here
             # rather than guessed at: the three `note` rows that name Chinese,
             # Japanese and Swahili readings, which this script skips on principle,
             # and `common-signs.pork-code`, whose whole content is
             # `B2 · BPK · bakso` -- the gate doing exactly the job its comment
             # describes, which is what the Telugu and Punjabi pork-code rows record.
             "gu",
             # Amharic writes its loanwords in the fidal -- ኤቲኤም, ዋይፋይ, ፒን, ኢ-ሲም,
             # ፓስፖርት, ሆስፒታል -- so no `text` cell this script transcribes quotes
             # Latin, checked over all 837. The one row that does is
             # `common-signs.pork-code`, whose whole content is `B2 · BPK · bakso`,
             # and `latin_survives` refuses it exactly as it does for `te`, `pa` and
             # `gu`. Worth stating separately for this pack because its route reads a
             # **romanisation** column, which is Latin from end to end: the narrower
             # question `latin_survives` asks -- does a Latin run of `text` survive
             # into the string the route reads -- is what makes that safe.
             "am",
             # Kannada writes its loanwords in its own letters too -- ಎಟಿಎಂ,
             # ವೈ-ಫೈ, ಪಿನ್, ಇ-ಸಿಮ್, ಕ್ಯುಆರ್ ಕೋಡ್, ಪಾಸ್ಪೋರ್ಟ್, ಪ್ಲಾಟ್ಫಾರ್ಮ್ -- so no
             # `text` cell this script transcribes quotes Latin, checked over all
             # 838. `PIN`, `SIM`, `eSIM`, `ATM` and the ASCII digits ride in
             # `text_alt`, which takes no `ipa`. Five rows really do quote Latin and
             # all five are refused here rather than guessed at: the four `note` rows
             # that name Chinese, Japanese, Thai and Swahili readings, which this
             # script skips on principle, and `common-signs.pork-code`, whose whole
             # content is `B2 · BPK · bakso` -- the gate doing exactly the job its
             # comment describes, which is what the Telugu, Punjabi and Gujarati
             # pork-code rows record.
             "kn",
             # Odia writes its loanwords in its own letters too -- ୱାଇ-ଫାଇ, ସିମ୍ କାର୍ଡ,
             # ଏଟିଏମ୍, ପିନ୍, ଇ-ସିମ୍, କ୍ୟୁଆର୍ କୋଡ, ପ୍ଲାଟଫର୍ମ -- so the only `text` cell
             # this gate finds is `common-signs.pork-code`, whose whole content is the
             # verbatim `B2 · BPK · bakso`, which is the gate doing exactly the job the
             # Telugu, Punjabi, Gujarati, Kannada and Malayalam pork-code rows record.
             # `PIN`, `ORS`, `ATM`, `eSIM`, `QR` and `112` ride in `text_alt`, which
             # takes no `ipa`.
             "or",
             # Malayalam writes its loanwords in its own letters too -- എടിഎം,
             # വൈ-ഫൈ, പിൻ, ഇ-സിം, ക്യുആർ കോഡ്, പാസ്പോർട്ട്, പ്ലാറ്റ്ഫോം -- so no
             # `text` cell this script transcribes quotes Latin, checked over all
             # 839. `PIN`, `SIM`, `eSIM`, `ATM` and the ASCII digits ride in
             # `text_alt`, which takes no `ipa`. Five rows really do quote Latin and
             # all five are refused here rather than guessed at: the four `note` rows
             # that name Chinese, Japanese, Thai and Swahili readings, which this
             # script skips on principle, and `common-signs.pork-code`, whose whole
             # content is `B2 · BPK · bakso` -- the gate doing exactly the job its
             # comment describes, which is what the Telugu, Punjabi, Gujarati and
             # Kannada pork-code rows record.
             "ml",
             # Lao writes its loanwords in its own letters too -- ວາຍຟາຍ, ເອທີເອັມ,
             # ຊິມ, ວີຊາ, ອີຊິມ -- so almost no `text` cell in the pack quotes Latin.
             # Two rows do and both are deliberate: `atm-cash.pin` keeps `PIN` in
             # `text_alt`, which takes no `ipa`, and `common-signs.pork-code`, whose
             # whole content is `B2 · BPK · bakso`, is refused by this gate exactly
             # as it is for Telugu, Punjabi, Kannada and Malayalam -- the gate doing
             # the job its comment describes. The two number notes quote a
             # romanisation and are `note` rows, which this script skips on
             # principle. Named anyway, so the next row that quotes Latin is asked
             # the same question.
             "lo",
             # Armenian keeps only what Armenian really keeps, which is Georgian's
             # answer measured again rather than copied: the loanwords go in Armenian
             # letters -- վայ-ֆայ, սիմ քարտ, պին կոդ, բանկոմատ, ռոումինգ -- so this
             # gate finds exactly three cells that are Latin on an Armenian screen or
             # sign. `eSIM` and the `QR` of `QR կոդով` have a `LOANWORDS["hy"]`
             # reading; the third is the `B2 · BPK · bakso` pork-code row, which is
             # Indonesian and a verbatim quote, and is refused here as it is in `ka`,
             # `am`, `te`, `pa`, `kn` and `ml`. The `WC` of the toilet row sits in
             # `text_alt` and this gate never sees it, which is what every other pack
             # does with that row.
             "hy"}


# ------------------------------------------------------------------- alphabet
def _ranges(*spans):
    return {chr(c) for lo, hi in spans for c in range(lo, hi + 1)}


# IPA Extensions, spacing modifier letters (which is where the Chao tone bars
# live), and combining diacritics. All three blocks are complete in every shipped
# Latin face, so anything from them is safe to emit.
IPA_BLOCKS = _ranges((0x250, 0x2AF), (0x2B0, 0x2FF), (0x300, 0x36F))
# The ASCII and Latin-1 letters IPA uses. `g` is absent on purpose: the IPA voiced
# velar stop is U+0261 ɡ, and a face can draw a different shape for each.
IPA_LETTERS = set("abcdefhijklmnopqrstuvwxyz") | set("æçðøœħŋɐ")
# U+03B8 GREEK SMALL LETTER THETA. The only symbol for /θ/, which English, Swahili
# and Arabic contrast, and the one character here no shipped face can draw.
IPA_GREEK = {"θ"}
# Carried through from the source text rather than produced by a G2P.
MARKS = {"{}", "/", ",", " "}
ALPHABET = IPA_BLOCKS | IPA_LETTERS | IPA_GREEK | set("".join(MARKS))

VOWELS = set("iyɨʉɯuɪʏʊeøɘɵɤoəɛœɜɞʌɔæɐaɶɑɒ")
GLIDES = set("jwɥ")
NONSYLLABIC = "\u032F"        # "this vowel is not a syllable" -- so, an offglide
TAIL = set("ːˑ̃") | {NONSYLLABIC}          # length, nasalisation, non-syllabic
STRESS_MARKS = set("ˈˌ")
TONE = set("˥˦˧˨˩ˀ")


# ---------------------------------------------------- Bengali, on the way *in*
# **The corpus and espeak want opposite normalisations of the same three letters.**
# ড় ঢ় য় -- U+09DC, U+09DD, U+09DF -- have canonical decompositions *and* are Unicode
# composition exclusions, so NFC leaves them as base + U+09BC NUKTA and never
# composes them. `validate_data.py` requires NFC, so that is the form the pack must
# store. espeak's Bengali dictionary only knows the precomposed codepoints, and
# handed the decomposed sequence it **drops the vowel sign that follows**: গাড়ি comes
# back `ɡaɽ` instead of `ɡaɽi`, পড়া `pɔɽ`, হারিয়ে `haɾi`, পয়েন্ট `pɔnʈɔ`. That is a
# whole syllable gone, on **202 rows** of an 824-row pack.
#
# So the route composes on the way in. **Only before a dependent vowel sign**, which
# is the case that is broken and is measured rather than assumed: composing
# everywhere also changes 48 further rows and every one of those changes is *wrong*,
# because espeak gives the precomposed letter an inherent vowel word-finally --
# কোথায় becomes `kotʰajo` for [kothae] and যায় `dʒajo` for [dʒae]. Conditioning on
# the following matra fixes the 202 and touches none of the 48.
#
# This is Persian's `clean()` trap in the other direction, and worth reading beside
# it: there a `Cf` character the pack needed was being thrown away, here a
# normalisation the validator requires is one the G2P cannot read.
BN_NUKTA = {"\u09a1\u09bc": "\u09dc",       # ড় BENGALI LETTER RRA
            "\u09a2\u09bc": "\u09dd",       # ঢ় BENGALI LETTER RHA
            "\u09af\u09bc": "\u09df"}       # য় BENGALI LETTER YYA
# The dependent vowel signs, U+09BE..U+09CC and U+09D7.
BN_BEFORE_MATRA = re.compile("(" + "|".join(BN_NUKTA)
                             + ")(?=[\u09be-\u09cc\u09d7])")


def bn_compose(text):
    """`text` with ড় ঢ় য় composed where a vowel sign follows. See `BN_NUKTA`."""
    return BN_BEFORE_MATRA.sub(lambda m: BN_NUKTA[m.group(0)], text)


# ------------------------------------------------------------- Odia, on the way *in*
# **This voice does not know ୱ U+0B71**, the letter modern Odia writes /w/ with, and
# falls back to spelling the *letter names* out loud: ଭୁବନେଶ୍ୱର comes back as
# `bʰˈɔ hɾˈɔʃʃoˌukaɾ bˈɔ dˈontenˌɔ ˈekaɾ tˈalbesˌɔ hˈalˈʌnt …`, twelve words of
# Odia alphabet recitation for one place name. It does know ଵ U+0B35, the old VA
# letter, and reads it correctly as [w]: ଦ୍ଵାର is `dwˈaɾɔ` and ଵାଇ-ଫାଇ is
# `wˈaipʰˈai`. The two letters are the same sound in Odia and ଵ is simply the
# spelling that has fallen out of use -- 7 occurrences against ୱ's 920 in 320k
# characters of running Odia -- so the route substitutes on the way in and the pack
# keeps the spelling Odia actually writes. 21 cells reach it.
OR_WA = ("\u0B71", "\u0B35")


def or_espeak(text):
    """`text` with ୱ written as ଵ, which this voice can read. See `OR_WA`."""
    return text.replace(*OR_WA)


# Substitutions applied to every route's output before the alphabet is checked.
# Each is either a G2P artefact or a codepoint no shipped face can draw; none of
# them is a phonemic distinction in any language in the corpus.
FOLD = [
    ("͡", ""),   # tie bar: t͡ɕ -> tɕ. Two units to core/respell.js, one sound.
    ("͜", ""),
    ("̚", ""),   # unreleased, which every Thai final stop is: t̚ -> t
    ("χ", "x"),       # uvular -> velar. No language here contrasts them, and χ is
                      # U+03C7, which no shipped Latin face can draw.
    ("ᵻ", "ɪ"),       # espeak's reduced /ɪ/, U+1D7B, likewise undrawable
]

# Per-language repairs, applied before FOLD. All of these are notation this
# espeak-ng build emits that is not IPA at all; the value is what it stands for.
REPAIR = {
    # **Two proper nouns whose `th` is not Javanese's retroflex.** `JV_G` reads the
    # digraph as [ʈ], which is right in every Javanese word and wrong in the two
    # borrowed names that contain the letter pair by accident: Thailand and
    # Marathi are [tailan] and [marati]. They are repaired rather than respelled
    # because `Thailand` and `Marathi` are the spellings Javanese writes -- and
    # rather than given `LOANWORDS` entries because `language_name_ipa` calls
    # `pieces` without loans, so a loan would fix the corpus row and leave the
    # `jv,th` and `jv,mr` cells of `language-names.csv` saying [ʈ].
    "jv": [("ʈaˈiland", "taiˈland"), ("maˈraʈi", "maˈrati")],

    # **A bare `ATM` is spelt out, as it is in every sentence around it.** Both voices
    # read the acronym letter by letter with lowercase context on either side and as
    # one unknown syllable, `ˈatm`, when the cell is the acronym alone; the reading
    # given is the one the same pack uses for `ATM di mana?` and `ATM iko wapi?`.
    #
    # **And one written r came back as two rhotics, a tap and then a trill**, `ɾr`:
    # `perlu` pˈəɾrlu, `terima` təɾrˈimə, `kaunter` kˈaʊntəɾr, on 127 cells (112 in the
    # pack, 13 country names, 2 language names) -- before a consonant, after ter-
    # before a vowel, and word-finally after e. The voice's own mnemonics show two
    # phonemes, `p'@*rlu` and `t@*R'im@`, where it gives one for the same r in `kerja`
    # `k'@RdZ@` and `serta` `s'@rt@`. Malay has one rhotic: Clynes & Deterding's
    # Illustration (Standard Malay (Brunei), JIPA 41(2), 2011) charts a single /r/, in
    # an inventory "the same as that in Peninsular Standard Malay" (p. 260), with "both
    # trill [r] and tap [ɾ] realisations", possibly "in free variation", and [r] in the
    # codas of sinarnya and bertengkar (p. 262); a non-final syllable closes on one
    # consonant, "/r/ before any consonant except /h/, /w/ or /j/ ... bersih /bərsih/
    # 'clean', terbang /tərbaŋ/ 'fly'" (p. 264). So the pair is one /r/, written `r` as
    # the column writes every other one. Every `ɾ` the column held was in this pair, so
    # none is left, and a written rr (Montserrat, Pierre, Sierra) keeps two.
    "ms": [("ˈatm", "ˌeːtˌiːˈɛm"), ("ɾr", "r")],
    # *tangu* "since" comes back `ʃˈu`; it is /taŋɡu/ (TUKI), stressed on the
    # penult as every Swahili word is. Spaced, because `ʃˈu` is inside *kushuka*.
    "sw": [("ˈatm", "ˌatˌiˈem"), (" ʃˈu ", " tˈaŋɡu ")],

    # espeak writes the trill as a doubled tap, gives <ll>/<y> as `jj` in some
    # words and `ʝ` in others, and has a pre-nasal allophone of /e/ that Spanish
    # does not contrast. β/ð/ɣ are folded to their stops for two reasons at once:
    # they are positional allophones with no phonemic status in Spanish, so the
    # phonemic column core/respell.js asks for wants the stops -- and U+03B2 is one
    # of the three characters no shipped face can draw.
    "es": [("ɾɾ", "r"), ("jj", "ʝ"), ("ɛ", "e"), ("β", "b"), ("ð", "d"), ("ɣ", "ɡ")],
    # espeak marks an elidable schwa with a trailing hyphen: `ʒə-` for *je*.
    #
    # **And it spells a one-letter word that ends what it is given.** A chunk stops at
    # every slot, so *Je suis allergique à {}* hands it `... allergique à`, and the à
    # comes back as its letter name, "a accent grave" -- on ten rows, both allergy rows
    # among them -- and *allez-y* before a slash as "i grec". Neither string is a word
    # any row means.
    "fr": [("-", ""), ("ˌaaksɑ̃ɡʁˈav", "a"), ("eziɡʁˈɛk", "ezˈi")],
    # `r.` is ड़ /ɽ/, and `r.h` is ढ़; the bare `.` that is left over is noise.
    # **`Cːj` is a `C्य` conjunct, not a geminate.** क्या comes back `kːjaː` where the
    # word is [kjaː] with one consonant; `gu`'s entry below carries the full argument
    # and reported this here rather than editing another language's column. Applied by
    # the coordinating session: 131 `hi` cells and 6 `mr` ones, and क्या is the yes/no
    # question particle heading a large share of the pack's questions, so the spurious
    # geminate was telling all thirty-seven readers to double the first consonant of
    # the most frequent interrogative in the language. `REPAIR` runs before
    # `GEMINATE_DOUBLES`, so the real geminates are untouched.
    "hi": [("kːj", "kj"), ("tːj", "tj"), ("cːj", "cj"),
           ("r.h", "ɽʰ"), ("r.", "ɽ"), (".", "")],
    # Marathi shares Devanagari and the same espeak defect, on six cells.
    "mr": [("kːj", "kj"), ("tːj", "tj"), ("cːj", "cj")],
    # Bengali's two nukta consonants, and its length marks.
    #
    # `r.` is ড় /ɽ/ as it is in Hindi, but ঢ় is **`hr.`** and not `r.h` -- this voice
    # writes the aspiration *before* the tap (আষাঢ় `aʃahr.ɔ`, দৃঢ় `dɾihr.ɔ`), so the
    # order of the two substitutions is the opposite of Hindi's. Nothing else can
    # produce `hr.`: no row in the pack has হ immediately before ড়, checked over the
    # whole column. No `(".", "")` mop-up after them, unlike Hindi and Arabic --
    # measured at zero surviving dots over all 824 rows, and a dot that did survive
    # would make `check_alphabet` refuse the row, which is a blank cell rather than a
    # wrong one.
    #
    # **The length mark is folded out after a vowel and kept after a consonant.**
    # Bengali has no vowel length contrast -- ই/ঈ and উ/ঊ are spelling variants of one
    # sound -- and espeak writes `ː` on the *letter* rather than the sound: ওষুধ comes
    # back `oːʃudʰ` while কোথায়, the same vowel written with a matra, comes back
    # `kotʰaj`. Left in, 134 rows would tell twenty-three reader tables to double a
    # vowel or reach for a length device, and the identical sound elsewhere would not.
    # Persian's blanket `("ː", "")` is wrong here and that is the reason this is
    # enumerated per vowel instead: Bengali's **consonant** geminates are real and
    # phonemic -- সত্যি /ʃɔtti/, বাক্য /bakko/, সাহায্য /ʃahaddʒo/ -- and espeak writes
    # those with the same mark, on eleven rows.
    "bn": [("hr.", "ɽʰ"), ("r.", "ɽ")]
          + [(v + "ː", v) for v in "aeiouɔæɑɜãẽĩõũ"],
    # Odia's two nukta consonants, and the aspirated one behaves exactly as
    # Bengali's does: ଢ଼ is **`hr.`** with the aspiration written *before* the tap,
    # not `r.h` as in Hindi. Nothing else can produce `hr.` -- no row in the pack
    # has ହ immediately before ଡ଼, checked over the whole column.
    #
    # ଡ଼ is `r.` as everywhere else, but this voice adds an inherent vowel after it
    # that the following matra should have suppressed, so the repair needs to look
    # ahead and is in `or_nukta` rather than here.
    # And **a bare letter is read as its *name***, which is Bengali's third
    # weakness and Hungarian's bare definite article in another script; here two
    # letters reach it and both are repaired. `ନ`, the pre-verbal negator, comes
    # back `dˈontenˌɔ` -- ଦନ୍ତ୍ୟ ନ, "dental na", what an Odia primer calls the
    # letter -- and the word is [nɔ], the letter with its inherent vowel. And a
    # bare `ଇ` or `ଉ` gets the prefix `hɾˌɔʃʃo`, ହ୍ରସ୍ୱ "short", so `ଇ-ସିମ୍` comes
    # back `hɾˌɔʃʃoˈisim` where the word is [isim]; dropping the prefix is enough
    # because the letter itself is read correctly after it. Three cells.
    #
    # The original note follows, kept because it names the row:
    # ଦନ୍ତ୍ୟ ନ, "dental na", which is what an Odia primer calls the letter. This is
    # Hungarian's defect in another script: `REPAIR["hu"]` repairs the bare definite
    # article `a` read as the letter for the same reason. One row reaches it --
    # `police-consulate.i-will-not-sign-anything-i-cannot-read`, where ନ is the
    # pre-verbal negator -- and the word is [nɔ], the letter with its inherent vowel.
    # **ଳ comes back as `l̩`**, l with a syllabicity mark, which is not what the
    # letter is: ଳ is the retroflex lateral [ɭ], and every other Indic pack in this
    # corpus writes it ɭ -- ta 223 cells, ml 118, kn 97, gu 68, mr 64, te 32, and
    # not one of them writes `l̩`. Left in it would be worse than a wrong symbol: it
    # is *Czech's* syllabic l, so all 52 reader tables would spell Odia's ଳ the way
    # they spell `vlk`. 67 cells.
    #
    # **ଜ and ଝ come back as `ɟ ɟʰ` while ଯ comes back `dʒ`**, and those are the
    # same sound in Odia -- ଜ and ଯ are homophones, which is why ISO 15919 has to
    # distinguish them by letter rather than by reading. So one of the two has to
    # go, and **it is `dʒ` that goes**: `ɟ` is what hi (198 cells), bn (124), pa
    # (155), gu (148), mr (91), ne (108), kn (40) and ml (30) all write, and
    # folding the other way was tried and reverted because it cost nine reader
    # tables a rule. `dʒʰ` splits into `dʒ` + `ʰ` in `phonemesOf`, and gu, hy, ka,
    # kn, ml, pa, pl, ta and te have no rule for a bare `ʰ` -- so eight cells of
    # this pack printed a raw IPA modifier letter on nine sheets until the fold was
    # turned round. That is Klingon's `ɬ` in miniature and it is why the file says
    # to prefer the repair that adds no new symbol.
    #
    # **The length marks are on the letter rather than the sound**, which is
    # Bengali's defect in another script and is enumerated per vowel for Bengali's
    # reason. Odia has no vowel length contrast at all -- ଇ/ଈ and ଉ/ଊ are spelling
    # variants of one sound, and ଶୀତ and ଶିତ both come back `sˈitɔ` -- yet ଦୂର comes
    # back `dˈuːɾɔ` and every word ending in ଳ comes back with `ɔː`. `ʰː` is the
    # third: ଲକ୍ଷ comes back `lˈɔkʰkʰː`, a length mark on an aspirate, which is not
    # notation at all.
    # And `ʌ`, which Odia's vowel inventory does not contain at all -- it has
    # a e i o u ɔ and their nasals and nothing else. One cell reaches it, ଜ୍ୱର
    # *fever*, where `ଵ` + ର comes back `wʌɾ`; the vowel is ɔ.
    "or": [("hr.", "ɽʰ"), ("dˈontenˌɔ", "nˈɔ"), ("hɾˌɔʃʃo", ""), ("hɾˈɔʃʃo", ""),
           ("l\u0329", "ɭ"), ("dʒ", "ɟ"), ("ʰː", "ʰ"), ("ʌ", "ɔ")]
          + [(v + "ː", v) for v in "aeiouɔʌãẽĩõũ"],
    # **Finnish has no vowel reduction, and this voice writes one.** Short /i/ comes
    # back as `ɪ` in every unstressed syllable and as `i` in every stressed one --
    # `tuli` is `tˈulɪ`, `poliisi` is `pˈolɪːsɪ`, `xylitoli` is `ksˈylɪtˌolɪ` -- and
    # the conditioning is exactly stress: over the finished pack `ɪ` occurs 547 times
    # and **not once** after a stress mark, primary or secondary. Finnish vowel
    # qualities do not change with stress; the eight vowels are the eight vowels
    # everywhere, which is one of the first things any description of the language
    # says. So the fold is not an approximation, it is the phoneme.
    #
    # It also makes the column internally consistent, which is the argument that
    # decides it: the same long /iː/ was being written two ways, `kˈiːtos` beside
    # `pˈolɪːsɪ`, because the mark went on whichever allophone the stress rule
    # produced. 21 of the 547 are that `ɪː`.
    #
    # And it is the one repair in this file that costs the other reader tables
    # nothing while making them *more* likely to be right: `ɪ` has a rule in fewer
    # tables than `i` does -- it is the symbol the espeak-loader drift was caught on
    # in its `ʏ` form -- so folding it removes a dependency rather than adding one.
    # **And `q` -> `k`, because Finnish has no uvular stop and the letter is read
    # [k].** espeak returns a literal `q` wherever a Finnish string spells one: it
    # gave `qˈuːˌær` for QR (repaired in `LOANWORDS` above, which also fixes the
    # letter reading) and `qˈuenyan` for the Finnish genitive of Quenya in
    # `language-names.csv`, which is the cell `{target}` substitutes into a Quenya
    # sheet's respelling. A general fold is the right shape rather than a second
    # lexical entry, for Persian's `q1` reason: it is not a Finnish phoneme in any
    # word, and leaving it in would ask forty-nine reader tables to spell a uvular
    # where Finnish says a velar. Safe by measurement -- the finished pack column
    # contains no `q` at all.
    "fi": [("ɪ", "i"), ("q", "k")],
    # Armenian, and all three are notation rather than phonology. Two of them exist
    # only to keep a **new symbol out of the other forty-eight reader tables**, which
    # is Persian's `q1` -> `q` decision and Georgian's `χ` -> `x` one:
    #
    # - **`ʀ` -> `ʁ`.** ղ is a voiced uvular *fricative* in every Eastern Armenian
    #   description; this voice writes the uvular *trill* U+0280, which is not an
    #   Armenian sound and occurs in **no cell of this corpus at all**. `ʁ` is
    #   already in 1,249 cells of `fr` and `he`, so every reader table has a rule
    #   for it and nothing gains one. 88 tokens in 1,200.
    # - **`ɹ` -> `ɾ`.** ր is a tap, and the voice writes the English approximant for
    #   it before a vowel while writing `r` for it (and for the real trill ռ) in a
    #   coda. The tap is the right symbol and is already in 8,726 cells of `es`,
    #   `tr` and `ja`. **The coda merge is left as it is and disclosed in
    #   `GRADE["hy"]`**: repairing it would mean aligning IPA back to letters, and
    #   both members of the merge are rhotics that nearly every reader table spells
    #   with its own single r.
    # - **`aɪ` -> `aj`.** այ is a vowel plus the glide յ, not a diphthong, and `ɪ`
    #   appears in this column **only** after `a` -- checked over 1,200 tokens, 123
    #   occurrences, no other environment -- so the substitution is exactly the
    #   digraph. Left in, a table that spells `aɪ` as its own "eye" would have read
    #   Հայաստան as *ha-EYE-a-stan* rather than *ha-ya-stan*; this is Croatian's
    #   `after_out` observation arriving in the column instead of in the table.
    #
    # `χ` needs no entry: խ comes back as U+03C7 and the global `FOLD` above already
    # takes it to `x`, for the reason stated there.
    # - **`ː` -> nothing.** Armenian has no vowel length contrast and this voice
    #   writes the mark in exactly one place: the *letter name* of an isolated ի,
    #   which arises on the three rows whose slot carries a hyphenated case ending
    #   (`{}-ի հետ`, `{}-ի ճանապարհն`, `{}-ի հերթն`). Measured over 1,200 real
    #   tokens and over the finished column: three cells, all of them that, and no
    #   geminate anywhere -- Armenian's own geminates come back doubled
    #   (`ˌastitʃˌanneɾˈi`) rather than marked, so nothing else can produce it. This
    #   is Persian's blanket `("ː", "")` for Persian's reason, and unlike Bengali's
    #   case there is no consonant length here for it to damage.
    "hy": [("ʀ", "ʁ"), ("ɹ", "ɾ"), ("aɪ", "aj"), ("ː", "")],
    # **Urdu is Hindi's phonology in another script, and the first three repairs are
    # Hindi's own**: this build writes ड़/ڑ /ɽ/ as `r.` and ढ़/ڑھ as `r.h` in the Urdu
    # voice exactly as it does in the Hindi one, and `.` was the *only* character
    # espeak's Urdu emitted that was nowhere in the corpus already -- so after these
    # three, Urdu costs the twenty-four existing reader tables nothing.
    #
    # The rest were measured over the 847 distinct words of the finished pack, and
    # each one is a place where this build's Urdu notation is not IPA or is not Urdu:
    #
    # `ph` for `پھ`: the aspirates come back with the modifier letter everywhere
    # (`ʈʰ ɟʰ kʰ bʰ dʰ ɡʰ cʰ tʰ`) except in `پھر`, where the dictionary entry gives a
    # plain `h`. A bare `ph` cannot arise any other way -- an Urdu `پ` followed by a
    # real /h/ always has a vowel between them (`پہلے` pˈʌhle, `پہنچانا` pahunchānā) --
    # so the substitution is unambiguous. Left as `ph`, `phonemesOf` splits it into
    # /p/ + /h/ and every reader spells two consonants where Urdu has one.
    #
    # `ʂ` and `ʐ`: the retroflex fricatives. Every one of the twelve `ʂ` came from a
    # ص (صبح, صرف, تصدیق, شخص, غصہ) and every one of the seven `ʐ` from a ظ (لفظ,
    # محفوظ, انتظار, حافظ) -- letters Urdu inherited from Arabic and pronounces as
    # plain /s/ and /z/. Urdu has no retroflex fricative at all, so neither symbol
    # can be right in this pack. (`ʂ` *is* right in Hindi, for ष, which is why this
    # is a per-language repair and not a FOLD.)
    #
    # `nahˈiːn` and `huːn`: espeak realises the noon ghunna as nasalisation nearly
    # everywhere -- `میں` mˈẽ, `ہیں` hẽ, `ہاں` hˈãː, `کیوں` kjˈũː, `بچوں` bˈʌcõː --
    # and as a full /n/ in exactly two words, which are the 1sg copula and the
    # negator: the two most frequent words in the pack. Both are lexical dictionary
    # defects rather than notation, so the repair is lexical, and it is safe by
    # measurement rather than by argument: over those 847 words `huːn` occurs only in
    # `ہوں` and `nahˈiːn` only in `نہیں`. A general rule was tried and refused -- a
    # real final /n/ after a long vowel exists (`مکین` məkˈiːn, `قانون` qˈaːnuːn,
    # `سکون` sʊkˈuːn), so `iːn -> ĩː` would have broken those.
    #
    # `w` -> `ʋ` and `r` -> `ɾ`, both for the reason `el`'s rhotic repair records.
    # Urdu has one labial approximant and one rhotic; espeak writes the labial as `ʋ`
    # in 51 places and `w` in one (`وہ`), and the rhotic as `r` in all 393. `r` is the
    # *trill*, and the English table spells a non-initial `r` as `rr`, so leaving it
    # would tell every reader to roll an Urdu tap. `ɾ` is also what Hindi's own column
    # carries for the same sound in 496 of its 524 rhotics -- Hindi and Urdu are one
    # spoken language, and the two packs must not disagree about a phoneme.
    "ur": [("r.h", "ɽʰ"), ("r.", "ɽ"), (".", ""), ("ph", "pʰ"),
           ("ʂ", "s"), ("ʐ", "z"),
           ("nahˈiːn", "nahˈĩː"), ("huːn", "hũː"),
           ("w", "ʋ"), ("r", "ɾ")],
    # Only what espeak still reads in Arabic -- the rows with no romanisation, one
    # language name and every country name -- since `ala_lc_to_ipa` reads the rest.
    # It inserts a stray `.` before a long vowel (`ʔalbɹiːt̪a.ːnˈijjah`, two country
    # names). And it writes ط as `t̪` and ص as `s̪`, which are dental marks rather than
    # emphatics, and ر as `ɹ`, a sound Arabic does not have; all three are folded to
    # the column's `tˤ`, `sˤ` and `r`, measured as the only sources of those symbols in
    # this voice's output. ظ comes back as `ð`, which is also ذ, so that one cannot be.
    "ar": [(".", ""), ("t̪", "tˤ"), ("s̪", "sˤ"), ("ɹ", "r")],
    # `u"` is the fronted /u/ between palatalised consonants, and `ɪ^` is what a
    # soft sign on a final consonant comes out as: `dvʲˈerɪ^` for дверь /dvʲerʲ/.
    # And espeak writes ы as `y`, which in IPA is the close front *rounded* vowel:
    # Russian has no such phoneme, so a bare `y` can only be /ɨ/, and leaving it
    # would have `добрый` respelled with the vowel of French `tu`.
    "ru": [("u\"", "ʉ"), ("ɪ^", "ʲ"), ("y", "ɨ")],
    # espeak writes Ukrainian в as β (voiced bilabial fricative), which is not IPA
    # for the sound and not one of the three characters `FOLD` already strips for
    # being undrawable -- Greek established U+03B2 in this corpus for its own /v/,
    # and only 5 of 26 reader tables have a rule for it, so a plain FOLD here would
    # cost the other 21 a new rule for a symbol this pack does not actually need.
    # Ukrainian в is not [b] either (`ALLOPHONE`'s fold in core/respell.js is a
    # syllable-clustering heuristic for Spanish, not a respelling rule, and does not
    # reach the printed page) -- it is a labiodental approximant, [ʋ], which is
    # already the corpus's own symbol for exactly that sound: Urdu's و forced a `ʋ`
    # rule into all 26 existing reader tables. Folding в to `ʋ` here is therefore
    # both the phonetically closer answer (the brief's own "в is /w/ or /ʋ/, not
    # /v/") and the one that costs no other table anything, checked with
    # `grep -c '"ipa": "ʋ"' data/respell/rules/*.json` returning nonzero for all 26.
    # This build's uk voice reads the onset cluster шв- as /ɬβ/ instead of /ʃβ/ --
    # "швидко" is `ɬβˈɪtko`, and plain ш is correct everywhere it is not followed
    # by в (кошик -> koʃˈɪk, подушка -> podˈuʃka) -- and /ɬ/ is not a Ukrainian
    # sound at all, so every occurrence is this one dictionary defect and not a
    # real lateral. Repaired to ʃ before the в->ʋ fold runs, so швидку comes out
    # ʃʋˈɪtku rather than ɬʋˈɪtku. Three rows in this pack hit it (швидку,
    # швидкісний x2), all in the frequent швидк- "fast/ambulance" family.
    #
    # This voice also marks dentality on nearly every т/д (565 of this pack's
    # cells carry U+032A), which no target in the corpus contrasts and which no
    # other reader table has a rule for -- Russian's own т/д carry no such mark,
    # so the symbol never had to be handled before. And it marks palatalisation
    # on a handful of consonants with a bare ʲ (14 cells), which this table's own
    # phoneme list already drops (`"ipa": "ʲ", "out": ""`) and Polish's table
    # does not, so leaving either in would cost every reader table that lacks a
    # rule a gap the moment uk landed as a target -- caught by
    # `node scripts/respell_check.mjs pl uk --gaps`. Both are dropped here, at
    # generation time, rather than patched into two dozen reader tables: neither
    # carries information any of them could use.
    "uk": [("̪", ""), ("ʲ", ""), ("ɬβ", "ʃβ"), ("β", "ʋ")],
    # Two repairs, both about ř and neither a guess.
    #
    # `("̊", "")` strips the ring this voice adds to mark ř's predictable
    # voiceless allophone after a voiceless consonant (tři -> tr̝̊i, přes ->
    # pr̝̊es, both probed and correct as *phonetics*). Czech spelling has
    # exactly one letter, ř, for both allophones, because the devoicing is
    # automatic and never contrastive -- the same argument REPAIR["uk"]
    # above makes for dropping a dentality mark no target contrasts. Left
    # in, every reader table gains a second ř-like phoneme (`r̝̊`) worth
    # nothing over the first, for zero rows any table needs it on: Czech's
    # own `core/respell.js` binds `r̝` (not `r̝̊`) into CONSONANT_TAIL,
    # by design, so a surviving ring would simply be an unbound stray mark.
    #
    # `("kd", "ɡd")` repairs word-initial/-medial /kd/ never voicing to
    # [ɡd] -- kdo, kde, kdy, kdyby, nikdo, nikdy all keep espeak's voiceless
    # k where standard Czech has regressive voicing assimilation (Palková,
    # *Fonetika a fonologie češtiny*; this is the textbook example of the
    # rule). Safe as a blanket string substitution: checked over the whole
    # built `cs` column for any word where a genuine /k/+/d/ sequence should
    # NOT assimilate, and none exists -- Czech's own assimilation rule is
    # general to the whole obstruent inventory, and every other cluster this
    # voice was probed on already gets it right (sbírka -> zbˈiːrka, prosba
    # -> prˈozba, svatba -> svˈadba, pod stromem -> pˈotstromem), so /kd/ is
    # this dictionary's own isolated gap rather than a different rule.
    "cs": [("̊", ""), ("kd", "ɡd")],
    # This voice reads a/ă written before an i-glide as a front rounded vowel
    # instead of the language's usual /ɨ/: mâine ("tomorrow") comes back
    # `mˈyɪne` and pâine ("bread") `pˈyɪne`, where the correct reading is
    # `ˈmɨjne`/`ˈpɨjne` -- the same â this voice gets right everywhere else
    # (vârf vˈɨrf, mâna mˈɨna, câmp kˈɨmp, românește rˌomɨnˈeʃte all read
    # correctly). Checked rather than assumed to be isolated: câini
    # ("dogs") shows the identical substitution (`kˈyɪnʲʲ` for `ˈkɨjnʲ`), so
    # this is one dictionary rule keyed on the following -i rather than a
    # one-word fluke. /y/ is not a Romanian phoneme and does not otherwise
    # appear in this voice's output, so the fold is unconditional rather
    # than needing a following-context guard.
    # This voice inserts a secondary-stress mark ˌ directly after a
    # palatalisation mark ʲ on a word-final consonant, in words whose primary
    # stress falls two or more syllables from the end -- astazi (today) is
    # `ˈastəzʲˌʲ`, vineri (Friday) `vˈineɾʲˌʲ`, faceti (2pl imperative "do")
    # `fˈatʃetsʲˌʲ`, and the same word plus an enclitic keeps it mid-string
    # (scrieti-mi "write to me" is `skrˈietsʲˌimʲ`). A secondary stress
    # belongs on a syllable, not wedged inside a single consonant's own
    # diacritics, so `ʲˌ` is folded to `ʲ` rather than kept: this is a
    # placement defect, not information a respelling could use. Found via
    # `node scripts/respell_check.mjs ro --gaps`, which showed `ˌ` reaching
    # all thirty other reader tables as a new, unmapped, mid-word artefact.
    #
    # **A second, independent defect, only visible after the first repair
    # runs**: this voice doubles the palatalisation mark itself on a
    # word-final consonant before Romanian's non-syllabic final -i --
    # bani (money) is `bˈanʲʲ`, marti (Tuesday) `mˈartsʲʲ`, luni (Monday)
    # `lˈunʲʲ`, imi (to me) `ˌɨmʲʲ`, and arata,ti (show, 4 syllables, no
    # embedded stress mark to confuse this with the first defect) is
    # `ˌaɾətˈatsʲʲ` -- clean of the first bug and still doubled. `ʲʲ` is
    # redundant by definition, the same argument Polish's own entry above
    # makes for a palatal nasal that already carries a bare `ʲ`: this is
    # about 100 rows across this pack, all at the same word-final
    # non-syllabic -i, and it reached `nl` as a target before it was
    # caught here -- `respell_check nl --units` showed a decomposed `ʃʲʲ`
    # reading Romanian, since a doubled modifier still decomposes into
    # base + `ʲ` + `ʲ` and both halves have rules, so `--gaps` alone never
    # saw it. Ordered after the `ʲˌ` fold, so `ʲˌʲ` collapses to `ʲʲ`
    # first and then to a single `ʲ`. No tripled `ʲʲʲ` form was found
    # anywhere in the corpus once both folds are checked.
    "ro": [("yɪ", "ɨj"), ("ʲˌ", "ʲ"), ("ʲʲ", "ʲ")],
    # This version of espeak emits a literal `??` for German short /ʊ/ before a
    # coda r -- `wurde` is `vˌ??də`, `Sturm` is `ʃtˈ??m` -- and `check_alphabet`
    # then refuses the whole row, which is why *Durchsage*, *Durchfall*, *gestohlen*
    # and *Sturm* had no `ipa` at all and so printed a blank respelling column.
    #
    # The substitution is not a guess. Probing the series shows `??` stands for
    # exactly one thing: every other vowel before a coda r comes out as `Vɾ` and is
    # correct -- Karte kˈaɾtə, Wort vˈɔɾt, Werk vˈɛɾk, Herz hˈɛɾts, warm vˈaɾm,
    # hart hˈaɾt -- and the mark appears only after a short u, in wurde, Sturm, Burg
    # and Furcht. Long /uː/ is unaffected (Kurs kˈuːɾs, Durst dˈuːɾst). So `??` is
    # `ʊɾ`, written the same way espeak writes the rest of the series.
    #
    # **`ɔø` is this espeak's spelling of the eu/äu diphthong, and it is the one
    # German vowel no reader could read.** *heute* is `hˈɔøtə`, *Freund* `frˈɔønt`,
    # *neun* `nˈɔøn`, *Euro* `ˈɔøroː`. The offglide set in `core/respell.js` is
    # `ɪʊ`, so a nucleus span stopped after the `ɔ` and `ø` started a syllable of
    # its own: fifty-one of the fifty-three reader tables spelt a two-syllable word
    # with three -- *HO-e-te* for a Croatian reader, *хо́-э-те* for a Russian one,
    # *ホ・エ・タ* for a Japanese one, where the word is *HOY-tuh*. The remaining two
    # (`ar`, `ur`) only escaped it by having a rule for the pair already.
    #
    # Written `ɔɪ` rather than the citation form `ɔʏ` because this column is
    # phonemic and `ɪ` is the offglide the engine already models -- with it every
    # one of the fifty-three tables spells the word correctly with no new rule,
    # since each already renders /ɔɪ/ in its own orthography (*oi*, *oj*, *ой*,
    # *オイ*, *ঐ*, *oy*). It is also a normal broad transcription of the diphthong
    # rather than an invention. The alternative -- teaching the syllabifier a
    # diphthong table -- was tried and reverted: this module's own header reserves
    # G2P normalisation for the generator, on the grounds that an engine which
    # second-guesses its input cannot be reasoned about.
    #
    # Unambiguous as a bare string replacement, which was checked rather than
    # assumed: all 17 German cells containing `ɔø` are the eu/äu diphthong, none is
    # `ɔøː`, and every standalone `ø` in the pack is a long `øː` (*schön*, *möchte*)
    # that never follows an `ɔ`.
    "de": [("??", "ʊɾ"), ("ɔø", "ɔɪ")],
    # Greek writes a few consonants double and pronounces every one of them single
    # -- and espeak follows the spelling for exactly one of them. Of the doubles in
    # the corpus (λλ, μμ, ππ, ββ, νν, γγ, κκ, ττ) it correctly gives a single
    # consonant for all but σσ: `θάλασσα` comes out `θˈalassˌa` and `τέσσερα`
    # `tˈesserˌa`. Modern Greek has no geminate, so a doubled `s` here is
    # orthography leaking through, and it would put a reader's respelling one
    # syllable out on `περισσότερο`.
    # And espeak writes the rhotic as `r`, the trill, where Modern Greek has a
    # single rhotic phoneme realised as an alveolar *tap*. The symbol is free for
    # Greek -- there is no contrast for it to carry -- and it is not free for the
    # readers: the English table spells a non-initial `r` as `rr`, fitted against
    # the curated Italian sheet where the trill is real, so 677 Greek rows were
    # telling an English reader to roll a tap (`kah-lee-MEH-rra`), and a Spanish or
    # Italian reader got their own doubled rhotic for the same reason. `ɾ` is what
    # the Spanish, Portuguese and Turkish columns already carry for the same sound.
    "el": [("ss", "s"), ("r", "ɾ")],
    # This voice writes Dutch short /ʏ/ (the vowel of nummer, munt, rug,
    # alstublieft) as U+0275 ɵ throughout rather than U+028F ʏ, the symbol this
    # corpus already uses for the identical sound in every other target that has
    # it. Checked rather than assumed: 134 rows carry it, all in a closed
    # syllable spelled with u, which is exactly `ʏ`'s own environment, and the
    # substitution is unconditional because this voice never emits ʏ at all --
    # so there is no real distinction being erased. Caught by
    # `node scripts/respell_check.mjs ru --gaps` the moment `nl` landed as a
    # target: 29 of 30 reader tables already carry a `ʏ` rule (the German-table
    # `ʏ` drift this file's own `VOICES` comment records), and folding here
    # rather than adding `ɵ` as a new symbol costs the thirtieth (Russian)
    # nothing extra either, per this project's own preference for a repair that
    # adds no new symbol over one that costs every reader table a rule.
    "nl": [("ɵ", "ʏ")],
    # Telugu. Five folds and eight assimilations, and the folds were chosen the way
    # Tamil's were: **every symbol this voice emits was looked up in all 29 shipped
    # rule tables before the column was generated**, because `--gaps` only reports a
    # hole after it has already reached a page. Two symbols had no rule anywhere --
    # `ʰ` and `ʲ`, both missing in `pl` and `ta` -- and they are the two this list
    # has to answer. `ʲ` is dropped; `ʰ` is *kept*, because a bare `ʰ` never reaches
    # a table (see `--units` in tmp/notes/telugu.md) and the aspirated units it forms all
    # have rules of their own.
    #
    #   `ʲ`  espeak inserts a y-onglide before a word-initial front vowel -- ఎక్కడ
    #        comes back `ʲˈekkaɖa` -- which is a real phonetic detail of spoken
    #        Telugu and is not phonemic, is not written, and has no rule in `pl` or
    #        `ta`. Dropped, exactly as `REPAIR["uk"]` drops the same symbol for the
    #        same reason.
    #   `c ɟ`  espeak gives చ and జ as palatal *stops*. **Telugu has no palatal stop
    #        series**; both are affricates -- Krishnamurti's *The Dravidian
    #        Languages* and Krishnamurti & Gwynn's grammar both describe them as
    #        palato-alveolar affricates in the modern standard -- so they fold to
    #        `tʃ` and `dʒ`, which every table already has a rule for and which the
    #        Hindi and Bengali packs use for च/চ and ज/জ. Doing it as a bare fold
    #        also repairs the aspirates for free: `cʰ` becomes `tʃʰ` and `ɟʰ`
    #        becomes `dʒʰ`. What it discards is the dental-affricate realisation
    #        [ts]/[dz] before back vowels, which is real in some Telangana and
    #        coastal speech and which the archaic letters ౘ/ౙ once wrote; the
    #        standard is [tʃ]/[dʒ] and one pack cannot carry both.
    #   `ɕ`  espeak gives శ as an alveolo-palatal fricative. The corpus's symbol for
    #        this sound is `ʃ` -- it is what Hindi's श and Bengali's শ carry -- and
    #        keeping `ɕ` would have Telugu disagree with them about a phoneme the
    #        three share. ష is already `ʂ`, so the fold gives Telugu the same ś/ṣ
    #        split Hindi has rather than collapsing it.
    #   `ɹ`  four occurrences against 571 `r`, and Telugu ర is a tap or trill, not
    #        an approximant. `el`'s and `ur`'s rhotic repairs record the argument.
    #
    # **The eight assimilations are the anusvara, and they are the largest thing
    # this voice gets wrong.** ం is a *place-neutral* nasal in the orthography and
    # assimilates to whatever follows; espeak writes `n` for it everywhere, which is
    # right only before a dental or alveolar. So ంక is [ŋk] and comes back `nk`, ంబ
    # is [mb] and comes back `nb`, ండ is [ɳɖ] and comes back `nɖ` -- 263 corrections
    # over the pack. Safe as a bare string replacement, which was checked rather than
    # assumed: every `nC` of these eight shapes in the whole pack comes from a ం, not
    # one from a న్, because Telugu does not write a heterorganic nasal cluster
    # inside a word and a word boundary is a space. `nt`, `nd`, `ns`, `nl` and `nn`
    # are deliberately left alone -- those are the environments where `n` is already
    # the right nasal. The `c`/`ɟ` folds run first, so the palatal pair is written
    # `ntʃ`/`ndʒ` by the time these see it.
    "te": [("ʲ", ""), ("ɕ", "ʃ"), ("c", "tʃ"), ("ɟ", "dʒ"), ("ɹ", "r"),
           ("nk", "ŋk"), ("nɡ", "ŋɡ"), ("ntʃ", "ɲtʃ"), ("ndʒ", "ɲdʒ"),
           ("nʈ", "ɳʈ"), ("nɖ", "ɳɖ"), ("np", "mp"), ("nb", "mb")],
    # Asked for one word at a time -- see `WORD_AT_A_TIME` -- espeak reads the bare
    # definite article `a` as the *letter* and returns `ˈɑː`. Hungarian has no such
    # vowel: the long partner of /ɒ/ is the unrounded /aː/, written `á`, which espeak
    # writes `aː` everywhere it belongs (`három` hˈaːrom, `kívánok` kˈiːvaːnok). So a
    # long back rounded vowel is only ever this artefact, and `a` is in a great many
    # rows of the pack.
    # And it reads `lj` as a palatal lateral. Standard Hungarian has none: the
    # yod-merger is complete, `ly` is /j/ everywhere (`melyik` comes back correctly
    # as mˈɛjik), and an orthographic `lj` assimilates to a long [jː] -- `forduljon`
    # is [fordujjon], `aktiválja` [ɑktivaːjjɑ]. espeak writes that as `ʎj` on eleven
    # rows and as `jj` on others (`álljon` ˈaːjjon), so one substitution fixes both
    # the phoneme and the length: `ʎj` becomes `jj` by rewriting the `ʎ` alone.
    "hu": [("ɑː", "ɑ"), ("ʎ", "j")],
    # Vietnamese's three centring diphthongs -- ia/iê/yê, ưa/ươ, ua/uô -- are
    # *falling*: Kirby (2011: 384) gives the inventory as nine vowel qualities and
    # "three falling diphthongs /iə ɯə uə/", the nucleus first and a centring
    # offglide second, which is also the direction of travel in his Figure 1. So the
    # second element is the one that is not a syllable, and U+032F belongs on it --
    # exactly where the `th` route already puts it (`tɕʰua̯j˥˩`, `plia̯n˨˩`).
    #
    # espeak spells the same phoneme two ways, following the orthography rather than
    # the phonology: `iə` in an open syllable (kia `kˈiə`, phía `fˈiəɜ`) and `iɛ` in
    # a closed one (biết `bˈiɛɜt̪`, tiếng `t̪ˈiɛŋ`). Both get the mark; correcting
    # the second element of the closed form to a schwa is a separate question about
    # vowel quality, not about syllabicity, and is not done here.
    #
    # Safe as a substring, and that is measured rather than assumed: espeak writes
    # the tone digit after the *whole* diphthong in all three (`bˈiɛɜt̪`, `mˈyə6n`,
    # `bˈuə2m`), never between the elements, so the pair is contiguous here and
    # still contiguous after `vi_tone`. The corpus's other vowel pairs are untouched
    # -- vi's own falling `əɪ aɪ` already syllabify correctly, and `iːɛ eɪ əʊ eɛ ea`
    # belong to English loanwords espeak read with English rules (ATM `eɪtiːɛm`,
    # data `deɪtə`), where the length mark keeps `iːɛ` from matching.
    #
    # `e-` is the rhyme orthographic `anh`/`ach` has, and the hyphen is espeak's own
    # mnemonic for "short", not IPA -- so it refused 31 rows, every *khách*, *hành*,
    # *cảnh* and *anh* in the corpus. Probing the front series shows espeak keeps
    # four heights before a palatal coda and this is the lowest of them: `binh bˈiɲ`,
    # `bênh bˈeɲ`, `benh bˈɛɲ`, `banh bˈe-ɲ`. The value is `a` rather than `ɛ`
    # because the only human reading of these rows in the repository says so: the
    # curated sheet respells `khách` *khak* and `anh` *ang* for an English reader,
    # against *khahk* for `khác`, so the contrast a reader has to hear is the one
    # espeak already writes as `a` (ă) against `aː` (a) -- `ɛ` would have given
    # *khek*. Hanoi actually diphthongises this rhyme to [ajŋ]/[ajk]; that detail is
    # below the resolution of this column, which keeps espeak's palatal coda.
    "vi": [("e-", "a"), ("iɛ", "iɛ̯"), ("iə", "iə̯"), ("yə", "yə̯"), ("uə", "uə̯")],
    # Two artefacts, and the first is the whole of what stands between this voice and
    # a usable column. espeak writes Persian's one voiced uvular -- the phoneme both
    # ق and غ realise in Tehrani speech -- as the two characters **`q1`**, its own
    # mnemonic and not IPA, so `check_alphabet` refused every row containing either
    # letter: چقدر, اتاق, قطار, دقیقه, قرص, برق, مرغ, غار. Measured over a 239-word
    # probe, a bare `q` never occurs -- the counts of `q` and of `1` are equal and
    # every one is part of a `q1` -- so this is a straight relabelling and not a
    # guess about which `q` is which.
    #
    # `q` rather than `ɢ` or `ʁ`, which are the narrower symbols. The corpus already
    # carries `q` from the Arabic pack, so all twenty-two reader tables already have a
    # rule for it and Persian adds no symbol to `--gaps`; `ɢ` would have been the
    # first voiced uvular stop the corpus ever held and would have cost twenty-two
    # table edits, which is exactly what Klingon's /ɬ/ cost. What is lost is voicing:
    # Arabic's `q` is voiceless and Persian's is not, so the two spell the same in
    # every reader's column. That is below this column's resolution -- it is a
    # respelling hint, and no reader table distinguishes uvular voicing anyway.
    #
    # **And length is folded out, because Persian has none.** Modern Persian has six
    # vowel qualities and no length contrast: the historical long/short pairs are now
    # /i u ɑ/ against /e o a/, distinguished by quality. espeak writes `ː`
    # inconsistently on exactly those three -- `pˈuːl` for پول beside `mˈamnun` for
    # ممنون, `bˈaleː` for بله beside `xˈoʃ` for خوش -- so the mark follows the
    # spelling rather than the sound and tells a reader table to double a vowel or
    # reach for a length device on some rows and not others.
    #
    # Safe as a bare substring, and that is measured rather than assumed: over the
    # probe and over the shipped pack, `ː` follows a **vowel** every time (e ɑ a u i)
    # and never a consonant, because espeak writes Persian gemination as a doubled
    # letter instead -- `q1ˈolleː` for قله, `ˈavval` for اول, `bˈannɑ` for بنّا,
    # `xˈatt` for خطّ. So nothing here shortens a geminate.
    #
    # And one word, which is the Hebrew word-list case arriving through this table
    # instead. espeak's Persian dictionary reads میگو -- shrimp -- as `mˈejɡu`,
    # taking the می for the verbal prefix *mey-*; the word is [miɡu] and nothing in
    # Persian orthography can force that reading (`مِیگو` gives the same answer,
    # `میگُو` gives `miɡov`, and every other spelling is a misspelling). It matters
    # more than a vowel usually would because the word is on an **allergy** row, and
    # a shellfish allergy respelled *MAY-goo* is a hint a shopkeeper will not
    # decode. `ejɡu` is the substring because the stress mark sits between the m and
    # the e at this stage; it fires on exactly the three میگو rows in the pack and
    # nowhere else, verified over the whole column.
    #
    # کیف is the same shape and is a genuine homograph rather than a dictionary
    # slip: [kif] is a bag and [kejf] is pleasure, and both are spelt کیف. espeak
    # picks the second, so `کیفم را دزدیدند` and `کیفِ پولم` came back as *keyfam*
    # and *keyf-e pulam*. In a phrasebook the word is always the bag, so `ejf` is
    # rewritten -- checked against every `ejf` in the finished column, which is
    # these five rows and nothing else.
    "fa": [("q1", "q"), ("ejɡu", "iɡu"), ("ejf", "if"), ("ː", "")],
    # **Three folds, and the first one is the whole cost of Polish to the other
    # twenty-three reader tables.** espeak writes `ń` and the palatalising `ni` as a
    # palatal nasal carrying U+02B2 -- a palatalisation mark on a consonant that is
    # already palatal, which is redundant by definition -- and that two-character
    # unit was the *only* thing in the Polish column that was nowhere else in the
    # corpus. Left in, `phonemesOf` binds the modifier to the nasal and every one of
    # the twenty-three existing tables, which all have a rule for the bare palatal
    # nasal and none for the pair, would have printed a bare IPA modifier letter on
    # 157 cells. Folding is the `q1` -> `q` decision one language later, and after it
    # Polish costs no table an edit: its other seven palatalised consonants are
    # already in the corpus from Russian.
    #
    # `ç` is the pre-front allophone of /x/ and occurs exactly once, in
    # `przeciwhistaminowy`, where the devoiced `w` puts the `h` before an `i`. This
    # column is phonemic, so it folds to `x`.
    #
    # `ː` is a phrase-level artefact and not a Polish contrast: the language has had
    # no vowel-length opposition since the sixteenth century, and all four instances
    # are a word-final vowel before a vowel-initial word (`do ubezpieczenia`, `tylko
    # oglądam`). Left in, four rows would tell every table to reach for a length
    # device on a vowel that is not long while the identical vowel elsewhere did not.
    "pl": [("ɲʲ", "ɲ"), ("ç", "x"), ("ː", "")],
    # **Three folds, and two of them are chosen by which symbols the other
    # twenty-six reader tables already have a rule for rather than by taste.** The
    # census that decided them is in tmp/notes/tamil.md: every symbol espeak's Tamil voice
    # emits was looked up in all twenty-six shipped tables *before* the column was
    # generated, because `--gaps` only reports a hole after it has already reached
    # the page.
    #
    # `ʲ` is espeak's onglide before a word-initial எ/ஏ -- `ʲˈeŋɡeː` for எங்கே,
    # `ʲˈeːɻʉ` for ஏழு -- and it is dropped for three reasons at once. It is
    # **inconsistent**: espeak writes it for எ/ஏ and never for ஒ/ஓ, which take a [w]
    # onglide by the same rule, so keeping it would tell twenty-six tables the two
    # vowels behave differently when they do not. It is the **wrong symbol**: in this
    # corpus U+02B2 is Slavic palatalisation *of a preceding consonant*, and word
    # initially there is no consonant, so `phonemesOf` hands every table a bare
    # standalone modifier. And `pl__pl-PL.json` has **no rule for it at all** --
    # Polish's own column is where most of the corpus's `ʲ` lives and a table never
    # respells its own language -- so shipping it would open a gap in exactly one
    # reader, which is the defect this fold exists to avoid.
    #
    # `ʉ` -> `ɯ` for the same class of reason and it is the sharper case. This is
    # Tamil's reduced ukaram, the centralised short உ that appears everywhere except
    # word-initially (சாப்பாடு `sˈaːppaːɖʉ` against உதவி `ˈudʌvi`) -- real, audible
    # and worth carrying. But `ʉ` occurs in the corpus **only in Russian's own
    # column**, 26 cells, so `ru__ru-RU.json` has never needed a rule for it and does
    # not have one, while `ɯ` has a rule in all twenty-six. `ɯ` is also the symbol
    # the Tamil phonetic literature uses for this vowel, so the fold is toward the
    # standard notation rather than away from it.
    #
    # `ɹ` -> `ɾ`: espeak writes ர as the English approximant and ற as a trill, which
    # keeps the two letters apart -- the right outcome by the wrong letter. Tamil ர is
    # a tap. `ɾ` is mapped in all twenty-six tables and is 5,109 cells of the corpus
    # already, so this costs nothing and fixes the symbol.
    #
    # **`ʌ` is deliberately *not* folded to `a`, and `ː` is deliberately kept.**
    # espeak writes Tamil's short அ as `ʌ` and its long ஆ as `aː`. Nineteen of the
    # twenty-six tables spell `a` and `ʌ` identically anyway, so the fold would be
    # invisible to most readers; three of the seven that do not (`th` เอ, `vi` ơ,
    # `id` ê) give `ʌ` a *mid* vowel that is wrong for Tamil, and two (`en` u, `ur`
    # اَ) give a short vowel that is right. It is left alone because it is the
    # phonetic quality Keane's illustration reports and because folding it would put
    # the whole length contrast on `ː`, which twenty-one tables drop by policy --
    # Tamil has real length minimal pairs (படம் [paɖam] a picture, பாடம் [paːɖam] a
    # lesson) and unlike Bengali it is not a spelling variant. Both halves of that
    # trade are honest and neither is free; the three tables with the wrong mid vowel
    # are the cost and are named here so a reviewer can find them.
    #
    # No `("f", ...)` fold: `f` is correct here. Tamil writes /f/ as ஃப (āytam plus
    # ப) and the pack uses it in வைஃபை, இபுபுரூஃபன், ஃபிராங்க் and சல்ஃபா.
    # **Eight lexical repairs after the three folds, and they are dictionary entries
    # rather than a broken rule.** Every one of the four voicing environments was
    # probed and espeak's rule is right in all of them (see `VOICES["ta"]`), so what
    # is left is individual words its Tamil lexicon has wrong. `tmp/lang/ta/audit.py`
    # finds them mechanically rather than by sampling: it walks `text` and `ipa` word
    # by word and flags a word whose Tamil letter is க ச ட த ப and whose ipa opens
    # with a voiced stop, which Tamil's own rule forbids word-initially, and a word
    # whose Tamil letter is an independent vowel and whose ipa does not open with a
    # vowel. Over 2,026 word pairs that is **17 occurrences of the first and 4 of the
    # second**, and the audit is a candidate list rather than a verdict: four of the
    # twelve flagged words are English loans -- பஸ் bus, பில் bill, பேங்க் bank,
    # போர்டிங் boarding -- where the voiced reading is exactly what a Tamil speaker
    # says, so espeak is right and the audit's rule is what is over-strict. Those
    # four are left alone. The other eight are repaired, and each prefix was checked
    # against the whole finished column for a second match before being written.
    #
    # இரத்தம் is the one that matters most: espeak **drops the initial vowel**,
    # giving [rattam] for [irattam], and the word is *blood* -- it is in
    # `medical-conditions.my-blood-sugar-is-low`, `.my-blood-type-is`,
    # `.i-take-blood-thinners` and `emergency-medical.i-am-bleeding-badly`, so the
    # repair lands on four safety-critical rows.
    "ta": [("ʲ", ""), ("ʉ", "ɯ"), ("ɹ", "ɾ"),
           ("ɾˈʌtt", "iɾˈʌtt"),          # இரத்தம் -- initial vowel dropped
           ("ɡˈʌrbb", "kˈʌrpp"),         # கர்ப்ப, கர்ப்பிணி -- and the geminate too
           ("dˈuːɾ", "tˈuːɾ"),           # தூரம், தூரமா
           ("dˈʌjʌv", "tˈʌjʌv"),         # தயவுசெய்து
           ("dˈʌɖipp", "tˈʌɖipp"),       # தடிப்பு
           ("bˈudʌn", "pˈudʌn"),         # புதன்கிழமை
           ("bˈaːdaːm", "pˈaːdaːm"),     # பாதாம்
           ("bˈaːɡʌm", "pˈaːɡʌm")],      # பாகம் -- same defect, and in language-names
    # **Punjabi, and every one of these is a place where this voice's notation is
    # not IPA or not Punjabi.** Measured over the 886 distinct Gurmukhi words of the
    # finished pack, not over probes.
    #
    # `("r.", "ɽ")` is ੜ, Hindi's and Urdu's repair in this build's third script.
    # **No `(".", "")` mop-up after it, and that was measured rather than assumed**:
    # over the whole column there is no `.` that is not preceded by `r` and no `r`
    # that is not followed by `.`, so the pair is exhaustive -- Bengali's argument,
    # and a dot that did somehow survive would make `check_alphabet` refuse the row,
    # which is a blank cell rather than a wrong one.
    #
    # `("+", "˩")` is **the low tone**, and `+` U+002B is not IPA at all -- it is
    # espeak's internal marker leaking through, the same class of thing as the `r.`
    # above. Written as U+02E9 MODIFIER LETTER EXTRA-LOW TONE BAR, which is the
    # notation the corpus already carries on `th`, `vi` and `zh-Hans`: 30 of the 33
    # reader tables are `policy.tone: "drop"` and strip U+02E5..02E9 in `respell()`
    # before anything is looked up, and the three that keep tone all have rules for
    # the bare bars already. So the tone costs **no symbol and no rule anywhere**,
    # which is the opposite of Klingon's `/ɬ/`. See tmp/notes/punjabi.md for the two
    # notations refused (combining acute/grave, which appears in no `ipa` column in
    # the corpus, and two-bar contours, of which `˩˧` has a rule in none of the three
    # tone-keeping tables).
    #
    # `("v", "ʋ")` is ਵ, which every description of Punjabi gives as /ʋ/ and which
    # `hi`, `mr` and `te` already write that way for the same letter. 79 cells, and
    # both symbols have a rule in all 33 tables, so this buys agreement with the
    # three packs Punjabi shares most of its vocabulary with rather than fixing a gap.
    #
    # The five aspirate geminates are folded with **the aspiration on the second
    # half**, which is the correct Punjabi phonetics: ਅੱਖ is [əkkʰ], not [əkʰː]. This
    # voice writes the same sound both ways in the same pack -- ਇਕੱਠੇ comes back
    # `ɪkˈʌʈʰʈʰe` doubled and ਅੱਖਰਾਂ `ˈʌkʰːəɾˌã` with a length mark -- so folding is
    # what makes the column internally consistent. The **unaspirated** geminates are
    # left to `GEMINATE_DOUBLES` below, which is the same job done by machinery that
    # already exists for Hungarian and Italian; between them the two cover all eleven
    # geminate bases the pack produces (k ɡ t d p b c ɟ kʰ tʰ pʰ). Doubling rather
    # than keeping `ː` matters for the reader and not only for the phonetics: the
    # addak is phonemic and frequent in Punjabi -- ਪਤਾ *address* against ਪੱਤਾ *leaf*,
    # ਦਸ *ten* against ਦੱਸ *tell* -- and `ː` has a map-to-nothing rule in most tables,
    # so keeping it would respell those pairs identically for most readers.
    "pa": [("r.", "ɽ"), ("+", "˩"), ("v", "ʋ"),
           ("kʰː", "kkʰ"), ("tʰː", "ttʰ"), ("pʰː", "ppʰ"),
           ("ʈʰː", "ʈʈʰ"), ("cʰː", "ccʰ")],
    # Gujarati: eight repairs, every one of them counted over the finished column
    # before it was written, and **not one of them adds a symbol the corpus did not
    # already carry** -- `ɭ ɾ ʋ cʰ ɛ ɔ ə j ã k t c d ʰ` all have a rule in all
    # thirty-six reader tables, checked table by table rather than assumed.
    #
    # **`r.` is ળ, the retroflex lateral, in this voice's ASCII fallback** -- the
    # same notation Hindi's and Urdu's voices use for ड़ and Punjabi's for ੜ, over a
    # different letter. `("r.", "ɭ")` needs **no `(".", "")` mop-up and that was
    # measured rather than assumed**: over the whole column there are 68 dots and 68
    # `r.` sequences, so the pair is exhaustive -- Bengali's argument -- and a
    # surviving dot would make `check_alphabet` refuse the row, which is a blank cell
    # rather than a wrong one. The 12 bare `r` that remain are the trill allophone
    # this voice writes inside `ર્ય`/`ર્જ` clusters (સૂર્યોદય, એલર્જી, કર્યો), and
    # they fold to `ɾ` because Gujarati has **one** rhotic and `ɾ` is the symbol
    # `hi`, `mr`, `te` and `pa` already give it.
    #
    # **`w` is વ, on 60 cells, where the same letter comes back `ʋ` on 220.** The
    # voice is simply inconsistent about one phoneme; `ʋ` wins for Punjabi's reason,
    # which is agreement with `hi`, `mr`, `te` and `ur` on the same letter.
    #
    # **`ch` is છ, and it is the shape of the Hindi `dʰ` bug caught before it
    # shipped.** One row -- `numbers-money.li`, the bare numeral six -- comes back
    # `chə` with an ASCII `c` + `h` where every other છ in the pack comes back
    # `cʰ` (છે `cʰeː`, ઓછું `oːcʰũ`, છોકરો `cʰoːkʌɾoː`, 305 cells in all). Left
    # alone, thirty-six readers would have spelt "six" with a separate /h/
    # consonant. Exhaustive: `ch` occurs once and only there.
    #
    # **ૈ and ૌ are monophthongs in Gujarati and this voice writes them as
    # diphthongs.** `aɪ` (7 cells: પૈસા, તૈયાર) and `aʊ` (10 cells: શૌચાલય, સૌથી)
    # are [ɛ] and [ɔ] -- Cardona's eight-vowel inventory /ə a i u e ɛ o ɔ/ has no
    # diphthong at all -- and the fold is also what makes the column agree with
    # `hi`, whose own committed cells give ऐ as `ɛ` and शौचालय as `ʃɔːcˈaːlˌɛj`.
    # Exhaustive and safe: every `aɪ`/`aʊ` in the column was traced to a ૈ or a ૌ,
    # and a genuine આઇ/આઈ hiatus comes back with the **long** `aː` (સાઇઝ `saːɪz`,
    # ભાઈ `bʰaːi`), which these two-character keys cannot match.
    #
    # **`ʌɛj` is a word-final `-અય` with a vowel inserted into it**, on 12 cells
    # (શૌચાલય, સૂર્યોદય, સમય). Folded to `ɛj`, which is what `hi`'s own column
    # writes for the identical ending (`sˈʌmˌɛj` for समय), rather than to the
    # phonetically better `əj`: Punjabi's `c`/`ɟ` decision in another place, where
    # agreement with the neighbouring Indo-Aryan pack on one unstressed final
    # syllable is worth more than a third reading of it. `ʌ̃ɛj` -- one cell, બાંય --
    # goes to `ãj` first, because a nasal vowel there would otherwise carry three
    # vowels in a row.
    #
    # **`Cːj` is a `C્ય` conjunct, and it is not a geminate.** ક્યાં comes back
    # `kːjʌ̃` and ત્યાં `tːjʌ̃` -- 43 cells across `kːj`, `tːj` and `cːj` -- where
    # the words are [kjã] and [tjã] with one consonant each. This one is repaired
    # rather than tolerated even though **`hi`'s own column ships the identical
    # defect** (`kːjaː` for क्या), because gemination is *phonemic* in Gujarati:
    # સિકો against સિક્કો, પતા against પત્તા. A spurious geminate is a different
    # word, not a shade, and it tells all thirty-six readers to double a consonant.
    # Reported for `hi` and `mr` rather than edited there, which is the precedent
    # `tmp/notes/punjabi.md` set for Czech's `r̝` in four Indic tables.
    #
    # **The real geminates are written two ways and the doubled one wins.** સિક્કો
    # comes back `sɪkːoː` with a length mark and છેલ્લો `cʰeːlloː` with a doubled
    # consonant, for the same orthographic conjunct. `dʰː` (શુદ્ધ) is folded here so
    # that the aspiration lands on the second half only -- `ddʰ`, which is the
    # correct [ʃuddʰ] -- and the ten plain ones are left to `GEMINATE_DOUBLES`
    # below, machinery that already exists for Hungarian, Italian and Punjabi. It
    # has to run after the `Cːj` folds, and it does: `REPAIR` is applied first.
    #
    # **`ʌ̃` has a rule in none of the thirty-six tables and `ã` has one in all
    # thirty-six.** 120 cells, and almost all of them are the locative postposition
    # `-માં` (`bɪlʌmʌ̃`, `aːmʌ̃`) and the interrogative ક્યાં -- so left in, the most
    # frequent grammatical morpheme in the pack would have relied on `̃` mapping to
    # nothing and quietly lost its nasal, which is the Hindi `dʰ` bug in another
    # place. `ã` is the better transcription anyway: -માં is [mã], a low central
    # nasal vowel. What survives is `ã ũ ĩ ẽ` -- 214 `ũ`, 120 `ã`, 37 `ĩ`, 2 `ẽ` --
    # and **no `õ`, `ɛ̃`, `ɔ̃`, `ʊ̃` or `ɪ̃` occurs at all**, which matters because
    # `õ` has no rule in `cs` and the other four have none in `cs`, `en` or `pl`.
    "gu": [("r.", "ɭ"), ("r", "ɾ"), ("w", "ʋ"), ("ch", "cʰ"),
           ("aɪ", "ɛ"), ("aʊ", "ɔ"),
           ("ʌ̃ɛj", "ãj"), ("ʌɛj", "ɛj"),
           ("kːj", "kj"), ("tːj", "tj"), ("cːj", "cj"),
           ("dʰː", "ddʰ"), ("ʌ̃", "ã")],
    # Kannada, and **three folds is the whole list** -- the shortest REPAIR entry any
    # Indic language here has, because this voice gets the anusvara, the aspirates,
    # the gemination and the word-final vowel all right on its own. Every one was
    # counted over the finished column first, and **not one adds a symbol the corpus
    # did not already carry**, which is this brief's hardest constraint.
    #
    # **`ɐ` -> `a`, 1,895 cells, and the argument is the length pair.** espeak writes
    # Kannada's short a as `ɐ` and its long ā as `aː`, so the one length pair the
    # language contrasts most often comes back as *two different vowel qualities*.
    # `ɐ` has a rule in all 39 tables, so this is not a gap -- it is a
    # disagreement: `policy.length` in a reader table is written for a `V`/`Vː`
    # pair, and `ɐ`/`aː` is not one. Folding also makes this column agree with
    # Telugu's and Tamil's on the commonest vowel in the pack, where `ɐ` occurs
    # today in only `en`, `pt` and `vi` (364 cells between them). What it discards is
    # the centralised realisation, which is real and is not contrastive.
    #
    # **`ɹ` -> `r`, 450 cells, and this voice is already inconsistent about it.** ರ
    # comes back `ɹ` as an onset (450) and `r` in the arkavattu coda (89, ಕುರ್ಚಿ
    # `kurci`, ಸಾರ್ವ `saːrvɐ`) -- one phoneme, two symbols, on no principle. `ɹ` is
    # the English approximant and Kannada's ರ is a tap or a trill; `ɹ` occurs in the
    # corpus only in `ar de en it ms vi`, which have one. `r` has a rule in all 39
    # tables. Telugu made the same fold for the same reason on four cells.
    #
    # **`ɕ` -> `ʃ`, 43 cells.** ಶ is [ʃ]. `ɕ` in this corpus belongs to `ja ko pl ru
    # sv th zh-Hans`, all of which really have an alveolo-palatal; `ʃ` is what
    # Hindi's श, Bengali's শ, Gujarati's શ, Telugu's శ and Tamil's ஸ் all carry, and
    # ಷ is already `ʂ`. Keeping `ɕ` would have Kannada disagree with five packs it
    # shares the phoneme with. Telugu's decision, unchanged.
    #
    # **`c` and `ɟ` are kept, which is Punjabi's and Gujarati's decision and not
    # Telugu's**, and it was decided on rule coverage rather than on phonetics.
    # ಚ and ಜ are affricates in every description of Kannada (Sridhar 1990;
    # Krishnamurti, *The Dravidian Languages*), so `tʃ`/`dʒ` would be the better
    # transcription and it is what `te` and `ta` write. Against that: `ɟ` has a rule
    # in **all 39** tables where `dʒ` has none in `ru` or `uk`, and `cʰ` has one in
    # 29 where `tʃʰ` has one in only 13 -- so folding would *create* two
    # decompositions and cost aspiration in sixteen more tables, on a language whose
    # entire Sanskrit-derived layer is cognate with the six packs that already write
    # `c`/`ɟ` (ಜ್ವರ/ज्वर, ಪ್ರಜ್ಞೆ/प्रज्ञा, ಅಸಭ್ಯ/असभ्य). Recorded as a cost.
    #
    # **`ɪ` and `ʊ` are kept and are not a defect**, checked rather than assumed:
    # all 67 occurrences are the second element of ಐ `aɪ` and ಔ `aʊ` (ವೈ-ಫೈ
    # `vaɪpʰaɪ`, ಶೌಚಾಲಯ `ʃaʊcaːlɐjɐ`), which is the right transcription of Kannada's
    # two diphthongs and is what `en`, `de` and `hi` already carry. Kannada has no
    # lax /ɪ/ or /ʊ/ of its own and this column contains none.
    "kn": [("ɐ", "a"), ("ɹ", "r"), ("ɕ", "ʃ")],
    # Nepali shares Devanagari and this build's espeak voice shares the same defect
    # `REPAIR["hi"]` names: क्या (the yes/no particle) comes back `kːjaː`, reading a
    # `C्य` conjunct as a doubled consonant. Probed directly before assuming the
    # defect carried over: `EspeakBackend('ne').phonemize(['क्या'])` -> `'kːjaː '`,
    # confirming it. Aspiration was probed separately and is not affected --
    # `धन्यवाद` -> `dʰənjəwaːd`, `भात` -> `bʰaːt`, both correct on their own.
    # `ʌ̃` has a rule in no reader table and `ã` has one in all of them -- Gujarati's
    # entry below makes the argument and folded 120 cells for it. Nepali kept `ʌ̃`,
    # and the seven rows that reach it were `en`'s only remaining gap: a bare U+0303
    # printed on the page because `ʌ` and `̃` each matched separately, which is the
    # decomposition fallback doing exactly what it is documented to do.
    #
    # **And every r before a consonant came back doubled**, which Hindi's and
    # Marathi's voices do not do: this one emits two `r` phonemes for a coda र् (its
    # own mnemonics give `गर्नु` `g'Vrrnu` and `कर्म` `k'Vrrm@`, where `hi` gives
    # `k'Vrm`), on 203 cells of the pack, its country names and its language names.
    # Nepali has no such geminate. Khatiwada's Illustration (JIPA 39(3), 2009, p.
    # 377) gives /r/ as a short trill or a tap with geminates only between vowels,
    # and transcribes the recorded गर्‍यो `ɡʌɾjo` and सूर्य `surjʌ`; Schmidt's
    # pronunciations write one r throughout (`parnu`, `paryo`, `parcha`, `garnu`,
    # `puryaaunu`, `bharyaang`) while writing a geminate where there is one (समस्या
    # `samassyaa`). The eyelash र्‍य reaches the voice as र्य because `clean()` drops
    # its joiner, and that is the input it needs: kept, the joiner reads as a word
    # break (`pˈʌɾ jˈoː`). A written र्र (अन्डोर्रा) keeps its second r, as the `ɾ`
    # before the vowel.
    "ne": [("ʌ̃", "ã"), ("kːj", "kj"), ("tːj", "tj"), ("cːj", "cj"), ("rr", "r")],
    # Malayalam. Every entry was counted over the finished column first and audited
    # against all forty-one reader tables' rule keys (`tmp/lang/ml/audit.py`), and **not
    # one adds a symbol the corpus did not already carry** -- which is Gujarati's and
    # Kannada's result and this brief's hardest constraint. Two of the six repair a
    # defect rather than settling a disagreement.
    #
    # **`r.` -> `ɻ`, 72 cells, and it is the class of defect Gujarati's `c`+`h` and
    # Hebrew's `chekit` belong to: a literal ASCII sequence that passes for IPA.**
    # ഴ, the retroflex approximant, comes back as the two characters `r` and `.` --
    # വഴി `vˈɐr.i`, മഴ `mˈɐr.ɐ`, കാഴ്ച `kˈaːr.cə`, കഴിയില്ല `kˈɐr.ijˌɪllɐ`. `.` is
    # U+002E and is **not in `ALPHABET`**, so `check_alphabet` would have refused all
    # 72 rows outright rather than shipping them silently -- which is the gate working
    # -- but 72 blank cells is not the right outcome either. `ɻ` is the correct
    # symbol, it is the one Tamil's ழ already carries on 82 cells, and it has a rule
    # in **all 41** tables, so this repair is free. It is the only ASCII digraph the
    # voice emits: `ch sh th ph kh gh dh bh jh zh t. d. n. l. s.` all occur zero
    # times, and the only other non-IPA ASCII character in the column is the `g`
    # inside the literal `{target}` marker, which every pack carries on four rows.
    #
    # **`ʲ` -> "" , 248 cells, and it is the Korean-jamo blind spot in another
    # script.** All 248 occurrences are word-initial and all 248 are followed by `e`:
    # espeak writes the y-onglide of word-initial എ/ഏ as `ʲ` *before* the vowel
    # (എനിക്ക് `ʲˈenikːɨ`, ഏത് `ʲˈeːtɨ`, എന്ത് `ʲˈentɨ`). `ʲ` is a modifier letter
    # meaning "the **preceding** consonant is palatalised", so word-initially it is a
    # mark with nothing to attach to -- exactly the shape of the bare Korean jamo
    # that `--gaps` reported as zero while emitting a mark with no base. It has a
    # rule in all 41 tables, so `--gaps` would say nothing here either.
    #
    # Dropped rather than mapped to `j`, and the choice was made rather than
    # defaulted. The onglide is **real** -- Asher & Kumari record it on word-initial
    # front vowels -- but espeak applies it to `e` and **not** to word-initial `o`
    # (ഒന്ന് is `ˈonnɨ`, no `ʷ`), so keeping it would make the column inconsistent
    # about one phenomenon; and writing `j` would put a full glide where the
    # orthography writes a plain vowel and would disagree with the pack's own
    # romanisation (`enikkŭ`) and with what `ta`, `te` and `kn` write for their
    # initial e. What is discarded is a real phonetic detail, recorded here.
    #
    # **`r̩` -> `ru`, 5 cells.** ഋ/ൃ comes back as a syllabic `r` -- ഹൃദയം
    # `hˈr̩dəjəm`, സുഹൃത്ത് `sˈuhr̩tːɨ`, വൃത്തി `vˈr̩tːi`, ദൃശ്യം `dˈr̩ɕjəm` -- and
    # `r̩` has a rule in **1 of 41** tables (Czech's, whose syllabic r it is). In
    # the other 40 it decomposes into `r` plus U+0329, and `̩` maps to nothing, so
    # the vowel would vanish: the Hindi `dʰ` bug in a different segment. Kerala reads
    # ഋ as [ru] -- *hrudayam*, *drushyam*, *vrutthi* -- which is Kannada's value for
    # its own ಋ and is what the pack's `romanization_iso15919` legend promises
    # (`r̥ = ru`). The voice itself agrees when ഋ stands alone: ഋതു -> `rˈɨdu`.
    #
    # **`ɐ` -> `a` and `ə` -> `a`, 908 + 749 cells, and the argument is the length
    # pair.** espeak writes Malayalam's short അ as `ɐ` under stress and `ə`
    # elsewhere, and its long ആ as `aː` -- so the one length pair the language
    # contrasts most often came back as *three* different vowel qualities
    # (മലയാളം `mˈɐləjˌaːɭəm`). Both have a rule in all 41 tables, so this is a
    # disagreement rather than a gap: `policy.length` in a reader table is written
    # for a `V`/`Vː` pair, and neither `ɐ`/`aː` nor `ə`/`aː` is one. Folding also
    # makes this column agree with Tamil's, Telugu's and Kannada's on the commonest
    # vowel in the pack. What it discards is the stress-conditioned reduction, which
    # is real and is not contrastive -- and which, unlike Kannada's, is audible;
    # `STRESS["ml"]` records why the prominence it depends on is not written either.
    #
    # **`ɪ` -> `i` and `ʊ` -> `u`, 97 + 20 cells, and here the fold is forced by the
    # standalone ones rather than by the diphthongs.** Kannada kept `ɪ`/`ʊ` because
    # all 67 of its occurrences were the second element of ಐ/ಔ. Malayalam's are
    # split: 39 of the 97 `ɪ` are the second element of ഐ (കൈ `kˈaɪ`,
    # വൈ-ഫൈ `vˈaɪpʰˈaɪ`) and **58 are an unstressed short ഇ** -- സുഖമില്ല
    # `sˈukʰəmˌɪllɐ`, അറിയില്ല `ˈɐrijˌɪllɐ`, കഴിയുന്നില്ല `kˈɐr.ijˌunnɪllɐ` -- which
    # is the same stress-conditioned allophony as `ɐ`/`ə` on a phoneme Malayalam
    # contrasts only for length. Folding globally rather than conditionally leaves
    # ഐ as `ai` and ഔ as `au`, which is what ISO 15919 and this pack's own
    # romanisation column write, so the two columns agree by construction. The cost
    # is that the 8 tables which carry `aɪ`/`aʊ` as single units stop matching them
    # and spell two nuclei instead; the other 33 already did.
    #
    # **`ɕ` -> `ʃ`, 57 cells.** ശ is [ʃ]. `ɕ` in this corpus belongs to
    # `ja ko pl ru sv th zh-Hans`, all of which really have an alveolo-palatal;
    # `ʃ` is what Hindi's श, Bengali's শ, Gujarati's શ, Telugu's శ and Kannada's ಶ
    # all carry, and ഷ is already `ʂ`. Telugu's and Kannada's decision, unchanged.
    #
    # **`c` and `ɟ` are kept**, which is Punjabi's, Gujarati's and Kannada's decision
    # and not Telugu's or Tamil's, and it was decided on rule coverage rather than on
    # phonetics. ച and ജ are affricates in every description of Malayalam
    # (Asher & Kumari 1997; Krishnamurti, *The Dravidian Languages*), so `tʃ`/`dʒ`
    # would be the better transcription -- but `ɟ` has a rule in all 41 tables where
    # `dʒ` has none in `ru` or `uk`, and folding would create two decompositions and
    # cost aspiration in ten more tables. Recorded as a cost.
    "ml": [("r.", "ɻ"), ("r̩", "ru"), ("ʲ", ""), ("ɐ", "a"), ("ə", "a"),
           ("ɪ", "i"), ("ʊ", "u"), ("ɕ", "ʃ")],
    # **Croatian's is the one repair here that shrinks the corpus's symbol
    # inventory instead of growing it.** Croatian has five vowels /a e i o u/, one
    # rhotic /r/, one /n/ and one /x/, and nothing reduces: the standard descriptions
    # (Barić et al., *Hrvatska gramatika*, §Fonologija; Landau et al. in the
    # *Handbook of the IPA*, "Croatian") give five vowel qualities with a length
    # contrast and no quality alternation by stress. This voice writes each of them
    # two ways, split by stress and by neighbouring consonant rather than by anything
    # phonemic, and the counts over the finished pack's 904 chunks say so plainly:
    #
    #   `ɪ` 963 : `i` 338      Oprostite `ˈopɾostˌɪtɛ`, hrvatski `xrvˈaːtskɪ`
    #   `æ` 843 : `a` 457      Hvala `xvˈalæ`, žena `ʒˈɛnæ`
    #   `ɛ` 725 : `e` 429      džem `dʒˈɛm` beside Gdje je `ɡdjˈe je`
    #   `ʊ` 355 : `u` 191      hitnu `xˈitnʊ`
    #   `ɑ` 105                Dobar dan `dˈobɑr dˈan` -- the pre-r allophone
    #   `ɾ` 309 : `r` 251      razumijem `ɾˈazʊmˌɪjem` beside Dobar `dˈobɑr`
    #
    # So six folds, and the direction is chosen by which member is the phoneme rather
    # than by which is more frequent -- `REPAIR["es"]`'s `ɛ`->`e` decision, made the
    # same way and for the same reason: `core/respell.js` is handed phonemes. What
    # falls out is that Croatian asks the other forty-five reader tables for *no*
    # symbol they do not already have, and specifically not `æ ɑ ɪ ʊ ɾ`, four of
    # which are exactly the class of thing that cost six scripts a letter they could
    # not draw when the German column drifted.
    #
    # `ŋ` -> `n` is the same argument one step further: [ŋ] is Croatian /n/ before a
    # velar (banka `bˈaŋkomæt`, lozinka, šunke, dengu -- 21 chunks, every one in that
    # environment), with no more phonemic status than Spanish's [β ð ɣ], which
    # `REPAIR["es"]` folds to their stops.
    #
    # `h` -> `x` is the last one and the only one with a stated cost. Croatian ⟨h⟩ is
    # a single phoneme and the standard realisation is the velar fricative; espeak
    # splits it positionally, writing `x` in an onset (hitno `xˈitno`, hodati
    # `xˈodætɪ`, hvala) and `h` in a coda or between vowels (bih `bˈih`, trbuh
    # `trbˈuh`, inhalator `ˈinhælˌætor`). Folding to `x` costs an English reader `kh`
    # where they would otherwise have got `h`, on `hvala` among others, which slightly
    # over-states a fricative Croatian articulates weakly -- taken over the
    # alternative, because `h` would tell every reader that ⟨h⟩ is a laryngeal, and
    # because a positional split is exactly what a phonemic column must not carry.
    "hr": [("æ", "a"), ("ɑ", "a"), ("ɛ", "e"), ("ɪ", "i"), ("ʊ", "u"),
           ("ɾ", "r"), ("ŋ", "n"), ("h", "x")],
}


# ---------------------------------------------------------- Lao, orthography -> IPA
# There is no espeak `lo` voice in *either* library -- checked in both, and neither
# has an `lo_dict` or a `lang/tai/lo`; `espeak-ng-data/lang/tai/` holds only Shan.
# So Lao takes a hand-authored G2P on **Amharic's** model rather than Filipino's:
# one parse produces the IPA *and* the BGN/PCGN romanisation, so the two columns
# agree by construction the way Malayalam's `iso15919.py` and its espeak column do.
#
# The route is orthography -> IPA and **not** romanisation -> IPA, and the deciding
# reason is in BGN/PCGN 1966's own note 3: "Tone marks should not be romanized. For
# example ນາ, ນ່າ, ນ້າ, ນ໊າ, ນ໋າ should all be romanized na." BGN also merges ຂ with
# ຄ, ຖ with ທ and ຜ with ພ -- every high/low consonant-class pair -- so a
# romanisation route could derive neither the tone nor the class that determines it,
# which is most of what a Lao `ipa` column has to carry. `lo` is therefore in
# `NON_LATIN` and **not** in `ROMANISED`.
#
# Lao orthography is shallow and was reformed to be read directly, so the parse is a
# rhyme table over four orthogonal slots. See tmp/notes/lao.md section 6 for the sources
# and for the one contested cell of the tone rule, which `GRADE["lo"]` names.

# ---------------------------------------------------------------- consonants
# (initial IPA, BGN initial, tone class). The three classes are what decide the
# tone, so they are part of the letter's identity here rather than a lookup.
LAO_HIGH, LAO_MID, LAO_LOW = "h", "m", "l"
LAO_INITIALS = {
    # High class: the six plain letters plus every ຫ-prefixed sonorant. A silent ຫ
    # exists only to move the following sonorant into the high class, which is the
    # single most important fact about Lao tone spelling.
    "ຂ": ("kʰ", "kh", LAO_HIGH), "ສ": ("s", "s", LAO_HIGH), "ຖ": ("tʰ", "th", LAO_HIGH),
    "ຜ": ("pʰ", "ph", LAO_HIGH), "ຝ": ("f", "f", LAO_HIGH), "ຫ": ("h", "h", LAO_HIGH),
    "ໜ": ("n", "n", LAO_HIGH), "ໝ": ("m", "m", LAO_HIGH),
    "ຫງ": ("ŋ", "ng", LAO_HIGH), "ຫຍ": ("ɲ", "gn", LAO_HIGH), "ຫນ": ("n", "n", LAO_HIGH),
    "ຫມ": ("m", "m", LAO_HIGH), "ຫລ": ("l", "l", LAO_HIGH), "ຫຼ": ("l", "l", LAO_HIGH),
    "ຫວ": ("w", "v", LAO_HIGH), "ຫຣ": ("r", "r", LAO_HIGH),
    # Mid class.
    "ກ": ("k", "k", LAO_MID), "ຈ": ("c", "ch", LAO_MID), "ດ": ("d", "d", LAO_MID),
    "ຕ": ("t", "t", LAO_MID), "ບ": ("b", "b", LAO_MID), "ປ": ("p", "p", LAO_MID),
    "ຢ": ("j", "y", LAO_MID), "ອ": ("ʔ", "", LAO_MID),
    # Low class.
    "ຄ": ("kʰ", "kh", LAO_LOW), "ຊ": ("s", "x", LAO_LOW), "ທ": ("tʰ", "th", LAO_LOW),
    "ພ": ("pʰ", "ph", LAO_LOW), "ຟ": ("f", "f", LAO_LOW), "ຮ": ("h", "h", LAO_LOW),
    "ງ": ("ŋ", "ng", LAO_LOW), "ຍ": ("ɲ", "gn", LAO_LOW), "ນ": ("n", "n", LAO_LOW),
    "ມ": ("m", "m", LAO_LOW), "ຣ": ("r", "r", LAO_LOW), "ລ": ("l", "l", LAO_LOW),
    "ວ": ("w", "v", LAO_LOW),
    # The one live consonant cluster, C + ຼ (semivowel lo). Modern Lao has kept it
    # only in a handful of loans; ຫຼ above is the frequent one and is a class
    # marker rather than a cluster.
    "ກຼ": ("kl", "kl", LAO_MID), "ຂຼ": ("kʰl", "khl", LAO_HIGH), "ຄຼ": ("kʰl", "khl", LAO_LOW),
    "ປຼ": ("pl", "pl", LAO_MID), "ພຼ": ("pʰl", "phl", LAO_LOW), "ຜຼ": ("pʰl", "phl", LAO_HIGH),
    # C + ວ, romanised character by character per BGN note 6.
    "ກວ": ("kw", "ko", LAO_MID), "ຂວ": ("kʰw", "kho", LAO_HIGH), "ຄວ": ("kʰw", "kho", LAO_LOW),
}
# C + ຣ and C + ລ, which modern Lao writes only in loanwords -- and writes a great
# deal of: ຝຣັ່ງ "France", ບຣາຊິນ "Brazil", ອາຟຣິກາ "Africa", ໂປແລນ "Poland". BGN
# note 6 says to romanise these "character by character ... even where the second
# character may represent no pronounced sound", which is what the two loops below
# do. The tone class is the *first* letter's, as it is for every Lao cluster.
for _c, (_ipa, _bgn, _cls) in list(LAO_INITIALS.items()):
    if len(_c) != 1 or _ipa in ("ŋ", "ɲ", "n", "m", "l", "r", "w", "j", "ʔ", "h", "s"):
        continue
    for _second, _si, _sb in (("ຣ", "r", "r"), ("ລ", "l", "l"), ("ວ", "w", "o")):
        LAO_INITIALS.setdefault(_c + _second, (_ipa + _si, _bgn + _sb, _cls))
# ຟ and ສ do take a following ຣ/ລ/ວ in loans even though they are fricatives, and ຫ
# already has its own ຫຣ/ຫລ/ຫວ digraph entries above, which must not be overwritten.
# ຊວ is the one that made this necessary: ICU's Lao name for Swahili is ຊວາຮີລິ.
for _c in ("ຟ", "ຝ", "ສ", "ຊ", "ຍ", "ມ", "ນ", "ງ", "ລ", "ຮ"):
    _ipa, _bgn, _cls = LAO_INITIALS[_c]
    for _second, _si, _sb in (("ຣ", "r", "r"), ("ລ", "l", "l"), ("ວ", "w", "o")):
        if _c == _second:
            continue
        LAO_INITIALS.setdefault(_c + _second, (_ipa + _si, _bgn + _sb, _cls))
# Longest first, so ຫຍ beats ຫ and ກຼ beats ກ.
LAO_INITIAL_KEYS = sorted(LAO_INITIALS, key=len, reverse=True)

# ---------------------------------------------------------------- finals
# All eight Lao finals plus the two written with a vowel letter. `son` says whether
# the syllable is live (sonorant coda or open long vowel) or dead (stop coda),
# which is the other half of the tone rule.
LAO_FINALS = {
    "ກ": ("k", "k", False), "ດ": ("t", "t", False), "ບ": ("p", "p", False),
    "ງ": ("ŋ", "ng", True), "ນ": ("n", "n", True), "ມ": ("m", "m", True),
    "ຍ": ("j", "y", True), "ວ": ("w", "o", True),
    # ຣ and ລ occur syllable-finally only in loanwords -- ອູແກຣນ "Ukraine",
    # ບຣາຊິນ -- and Lao pronounces both as /n/, exactly as Thai does with its
    # cognate ร and ล. BGN gives ຣ a syllable-final value of `r` (consonant row 22)
    # and lists none for ລ, so `l` is used for symmetry and is what the standard's
    # own note 6 asks for -- "character by character".
    "ຣ": ("n", "r", True), "ລ": ("n", "l", True),
    # **Every other consonant is a legal coda in a loanword**, neutralised to the
    # canonical stop of its own place. This is Lao's (and Thai's) transliteration
    # rule and it is not an edge case: it is how ICU's own Lao name for Spanish is
    # spelt, ສະແປນນິຊ, whose final ຊ is a bare consonant with no vowel sign -- which
    # is what this table was missing when `language_name_ipa` first ran.
    #
    # BGN's third consonant column ("full syllable within a word") gives these the
    # Sanskrit-style doubled forms `kkha`, `tcha`, `tsa`, `tta`, `ttha`, `ppa`,
    # `ppha`, `pfa`; that column is for a consonant *within* a word carrying an
    # inherent vowel, not for a coda, so the plain coda letter is used here and the
    # departure is recorded in tmp/notes/lao.md.
    "ຂ": ("k", "k", False), "ຄ": ("k", "k", False),
    "ຈ": ("t", "t", False), "ສ": ("t", "s", False), "ຊ": ("t", "s", False),
    "ຕ": ("t", "t", False), "ຖ": ("t", "t", False), "ທ": ("t", "t", False),
    "ປ": ("p", "p", False), "ຜ": ("p", "p", False), "ຝ": ("p", "f", False),
    "ພ": ("p", "p", False), "ຟ": ("p", "f", False),
}

# ---------------------------------------------------------------- the rhyme table
# A Lao syllable is
#
#     [pre-base vowel] initial [above/below vowel] [tone mark] [spacing tail] [final]
#
# and **the tone mark sits in the middle of the vowel**, which is the fact the first
# version of this got wrong: the combining vowel signs ັ ິ ີ ຶ ື ຸ ູ ົ come *before*
# the tone mark and the spacing ones ະ າ ວ ຽ ອ ຳ ໍ come *after* it. So ຄ້າ is
# ຄ + ້ + າ and a parser that looks for the whole vowel before the tone mark cannot
# read it. Confirmed at r12a.github.io/scripts/laoo: "Tone marks should be typed and
# stored after any combining vowel mark ... However, the tone mark should be typed
# before ຳ, even though it will be displayed above the nikhahit."
#
# The table is therefore keyed on (pre, combining, tail) -- three orthogonal slots,
# no guessing -- and covers the whole standard Lao vowel set.
# Value: (IPA nucleus, BGN nucleus, long?).
LAO_PRE_VOWELS = "ເແໂໃໄ"
LAO_COMB = "ັິີຶືຸູົໍ"
# ໍ is a *superscript* vowel sign, so it sits in LAO_COMB before the tone mark; ຳ is
# the one sign that follows the tone mark, which is why it alone is a tail.
LAO_TAILS = ["ວະ", "ຽະ", "າະ", "ະ", "າ", "ວ", "ຽ", "ຍ", "ອ", "ຳ"]
LAO_TONE_MARKS = {"່": "ek", "້": "tho", "໊": "ti", "໋": "catawa"}
LAO_RHYMES = {
    # short/long pairs written with a combining sign alone
    ("",  "ັ", ""):    ("a",   "a",   False),
    ("",  "ິ", ""):    ("i",   "i",   False),
    ("",  "ີ", ""):    ("iː",  "i",   True),
    ("",  "ຶ", ""):    ("ɯ",   "u",   False),
    ("",  "ື", ""):    ("ɯː",  "u",   True),
    ("",  "ຸ", ""):    ("u",   "ou",  False),
    ("",  "ູ", ""):    ("uː",  "ou",  True),
    ("",  "ົ", ""):    ("o",   "ô",   False),
    # written with a spacing tail alone
    ("",  "",  "ະ"):   ("a",   "a",   False),
    ("",  "",  "າ"):   ("aː",  "a",   True),
    ("",  "ໍ", ""):    ("ɔː",  "o",   True),
    ("",  "",  "ອ"):   ("ɔː",  "o",   True),
    ("",  "",  "ວ"):   ("ua̯", "oua", True),
    ("",  "",  "ຽ"):   ("ia̯", "ia",  True),
    ("",  "",  "ຳ"):   ("am",  "am",  False),
    # combining + tail
    ("",  "ັ", "ອ"):   ("ɔ",   "o",   False),
    ("",  "ົ", "ວ"):   ("ua̯", "oua", True),
    ("",  "ັ", "ວ"):   ("ua̯", "oua", False),
    ("",  "ົ", "ວະ"):  ("ua̯", "oua", False),
    ("",  "ັ", "ຽ"):   ("ia̯", "ia",  False),
    ("",  "ິ", "ວ"):   ("iw",  "iou", True),
    ("",  "ີ", "ວ"):   ("iːw", "iou", True),
    ("",  "ົ", "ຽ"):   ("oːj", "oy",  True),
    # ເ
    ("ເ", "",  ""):    ("eː",  "é",   True),
    ("ເ", "",  "ະ"):   ("e",   "é",   False),
    ("ເ", "ັ", ""):    ("e",   "é",   False),
    ("ເ", "ິ", ""):    ("ɤ",   "eu",  False),
    ("ເ", "ີ", ""):    ("ɤː",  "eu",  True),
    ("ເ", "ິ", "ະ"):   ("ɤ",   "eu",  False),
    ("ເ", "ຶ", "ອ"):   ("ɯa̯", "ua",  False),
    ("ເ", "ື", "ອ"):   ("ɯa̯", "ua",  True),
    ("ເ", "ົ", "າ"):   ("aw",  "ao",  True),
    # ເ◌າ without the ົ is a live alternative spelling of the same /aw/ vowel --
    # ຫົວເຂ່າ "knee" writes it that way. Unambiguous, because າ cannot open a
    # syllable, so the sequence has no other reading.
    ("ເ", "",  "າ"):   ("aw",  "ao",  True),
    ("ເ", "",  "າະ"):  ("ɔ",   "o",   False),
    ("ເ", "ັ", "ຽ"):   ("ia̯", "ia",  True),
    ("ເ", "",  "ຽ"):   ("ia̯", "ia",  True),
    ("ເ", "ັ", "ຽະ"):  ("ia̯", "ia",  False),
    # ຍ spells the ia vowel wherever ຽ does. BGN's consonant row 8 lists "ຍ, ຽ"
    # together and its vowel row 10 keys on ◌ຽ; both spellings are current, and
    # ເບຍ "beer" writes ຍ where ດຽວ "single" writes ຽ. The tail is matched at one
    # position only, so this never competes with a final ຍ: in ຫຼາຍ the tail is າ
    # and ຍ is the /j/ coda.
    ("ເ", "",  "ຍ"):   ("ia̯", "ia",  True),
    ("ເ", "ັ", "ຍ"):   ("ia̯", "ia",  True),
    ("",  "ັ", "ຍ"):   ("ia̯", "ia",  False),
    ("",  "",  "ຍ"):   ("ia̯", "ia",  True),
    # ແ ໂ ໄ ໃ
    ("ແ", "",  ""):    ("ɛː",  "è",   True),
    ("ແ", "",  "ະ"):   ("ɛ",   "è",   False),
    ("ແ", "ັ", ""):    ("ɛ",   "è",   False),
    ("ໂ", "",  ""):    ("oː",  "ô",   True),
    ("ໂ", "",  "ະ"):   ("o",   "ô",   False),
    ("ໄ", "",  ""):    ("aj",  "ai",  True),
    ("ໃ", "",  ""):    ("aj",  "ai",  True),
}
# Longest first, so ວະ beats ວ and າະ beats າ.
LAO_TAIL_KEYS = sorted({t for _, _, t in LAO_RHYMES if t}, key=len, reverse=True)
# Anything that can only belong to a syllable whose *initial precedes it*, so a
# consonant standing before one of these is that syllable's initial rather than the
# previous syllable's final.
#
# **The pre-base vowels are deliberately not in this set**, and getting that
# backwards is what turned ຂອບໃຈ into ຂອ-ບ-ໃຈ: a pre-base vowel always *opens* a
# syllable, so the consonant in front of one can only be the previous syllable's
# final. `ຼ` is here because it is part of the initial it subjoins to.
LAO_STARTS_RHYME = set(LAO_COMB) | set(LAO_TONE_MARKS) | set("ະາຳຼ")

# ---------------------------------------------------------------- the tone rule
# Wikipedia's *Indication of tones* table, which is the only source found that
# covers all fifteen cells at once, mapped onto Osatananda 1997 p.40's Chao letters
# for Vientiane. `live` is a sonorant coda or an open long vowel; a stop coda or a
# short open syllable is dead.
#
# ONE CELL IS CONTESTED and is recorded in GRADE["lo"] rather than hidden: for
# (low class, short vowel) this table gives mid `˧`, where the same article's
# *checked syllables* table gives ຮັກ "love" as Low.
LAO_TONE = {
    #              live      long+stop        short            mai ek    mai tho
    LAO_HIGH: {"live": "˩",  "deadlong": "˧˩", "deadshort": "˧˥", "ek": "˧", "tho": "˧˩"},
    LAO_MID:  {"live": "˩",  "deadlong": "˧˩", "deadshort": "˧˥", "ek": "˧", "tho": "˥˨"},
    LAO_LOW:  {"live": "˧˥", "deadlong": "˥˨", "deadshort": "˧",  "ek": "˧", "tho": "˥˨"},
}
# The two rare marks, named by the same source: ໊ = high, ໋ = rising (= low here).
LAO_TONE_RARE = {"ti": "˧˥", "catawa": "˩"}


class LaoParseError(ValueError):
    pass


def _lao_parses(s, i):
    """Every legal reading of one syllable at `i`, in preference order.

    A generator rather than a function, because **Lao syllable division is
    genuinely ambiguous at three points** and no amount of look-ahead settles it:

    - ກວດ is ກ + ວ(/uːə/) + ດ, but ແຂວງ is ຂວ(/kʰw/) + າ + ງ, so whether a
      consonant plus ວ is a cluster or a consonant plus a vowel depends on what
      follows.
    - ຕາມອນ is ຕາ + ມອນ where ຫຼາຍ is ຫຼ + າ + ຍ, so whether a consonant before
      ອ/ວ/ຽ/ຍ is this syllable's final or the next one's initial depends on
      whether the remainder parses.
    - ດຽວ is ດ + ຽ + ວ, so the same question again for a consonant before ຽ.

    So `lao_parse_word` searches instead of guessing, which is cheap -- a Lao
    orthographic word is a dozen characters at most -- and removes a whole class of
    heuristics. Preference order is longest initial, then longest tail, then *with*
    a final before *without*, which makes the result deterministic.
    """
    pre = ""
    if i < len(s) and s[i] in LAO_PRE_VOWELS:
        pre = s[i]; i += 1
    for k in LAO_INITIAL_KEYS:
        if not s.startswith(k, i):
            continue
        j = i + len(k)
        comb = ""
        if j < len(s) and s[j] in LAO_COMB:
            comb = s[j]; j += 1
        tone_mark = ""
        if j < len(s) and s[j] in LAO_TONE_MARKS:
            tone_mark = LAO_TONE_MARKS[s[j]]; j += 1
        for tail in LAO_TAIL_KEYS + [""]:
            if tail and not s.startswith(tail, j):
                continue
            if (pre, comb, tail) not in LAO_RHYMES:
                continue
            t = j + len(tail)
            ipa_v, bgn_v, long_v = LAO_RHYMES[(pre, comb, tail)]
            # A rhyme that closes its own syllable takes no final: a tail ending in
            # ະ (the short open vowels), ຳ (which carries its own /m/), and ໍ (the
            # long ɔː written without ອ -- before a final Lao writes ອ instead).
            closed = tail.endswith("ະ") or tail == "ຳ" or comb == "ໍ"
            options = []
            if not closed and t < len(s) and s[t] in LAO_FINALS:
                options.append(s[t])
            options.append("")
            # A pre-base vowel, a consonant and ວ with nothing after it in the syllable
            # is that consonant, the vowel and a final /w/ -- BGN note 6: "at the end of
            # a syllable, ວ should be romanized o: ... ແກວ -> kèo"; Kerr 1972 ແຖວ tʰɛ̌ːw,
            # ແນວ nɛ́ːw, ແຄວ kʰɛ́ːw -- never the cluster Cw before an open vowel. ແຂວງ keeps
            # its cluster because a final follows (BGN: Khoèng).
            if pre and not comb and not tail and len(k) == 2 and k[1] == "ວ" and k != "ຫວ":
                options = [f for f in options if f]
            for fin in options:
                # ໌ U+0ECC, the cancellation mark, silences the consonant it sits
                # on -- ໄຟລ໌ "file", ອາເມຣິກ໌, and BGN's own example ເບີຣ໌ -> Beur
                # (note 8). It is a live Lao loanword device and it sits *after* the
                # final, which is why it cannot be handled in the tone-mark slot.
                # The IPA drops the cancelled consonant; the romanisation keeps it,
                # which is what BGN does.
                killed = fin and t + len(fin) < len(s) and s[t + len(fin)] == "\u0ecc"
                ipa_c, bgn_c, cls = LAO_INITIALS[k]
                if tail == "ຳ":
                    ipa_f, bgn_f, son = "", "", True   # ຳ carries its own /m/
                elif fin and killed:
                    ipa_f, bgn_f, son = "", LAO_FINALS[fin][1], long_v
                elif fin:
                    ipa_f, bgn_f, son = LAO_FINALS[fin]
                else:
                    ipa_f, bgn_f, son = "", "", long_v
                if tone_mark in LAO_TONE_RARE:
                    tone = LAO_TONE_RARE[tone_mark]
                elif tone_mark:
                    tone = LAO_TONE[cls][tone_mark]
                elif son:
                    tone = LAO_TONE[cls]["live"]
                elif long_v:
                    tone = LAO_TONE[cls]["deadlong"]
                else:
                    tone = LAO_TONE[cls]["deadshort"]
                # A short open syllable ends in a glottal stop, which Lao does not
                # write and every description records. It is written because /ʔ/ has
                # a unit rule in 43 of 43 reader tables and dropping it would merge
                # ຈະ with ຈາ in every reader's respelling.
                coda = ipa_f or ("ʔ" if not son and not long_v and not fin else "")
                # A second consonant cancelled after a live final is silent too:
                # ເຟຣນຊ໌ "French", where CLDR keeps the English -nch. Kept in the
                # romanisation, as a cancelled final is.
                after = t + len(fin) + (1 if killed else 0)
                silent = (s[after] if fin and not killed and after + 1 < len(s)
                          and s[after + 1] == "\u0ecc" and s[after] in LAO_INITIALS else "")
                yield ({"init": k, "pre": pre, "comb": comb, "tail": tail,
                        "tone_mark": tone_mark, "fin": fin, "cls": cls,
                        "ipa": ipa_c + ipa_v + coda + tone,
                        "bgn": bgn_c + bgn_v + bgn_f + (LAO_INITIALS[silent][1] if silent else "")},
                       after + (2 if silent else 0))


def lao_parse_word(w):
    """Every syllable of one Lao orthographic word, by depth-first search.

    Returns the first parse that consumes the whole word, which is why `_lao_parses`
    yields in preference order. Raises rather than returning a partial parse: a
    string this cannot read is a string that is wrong, and that is the round-trip
    check `tmp/lang/lo/write.py` runs over every authored cell.
    """
    best_reach = [0]

    def walk(i):
        if i >= len(w):
            return []
        # ໆ is consumed by the branch below, where the syllable it repeats is in
        # hand. Reaching it here means it had nothing to repeat, which is not Lao.
        if w[i] == "ໆ":
            return None
        for rec, nxt in _lao_parses(w, i):
            if nxt <= i:
                continue
            best_reach[0] = max(best_reach[0], nxt)
            if nxt < len(w) and w[nxt] == "ໆ":
                rest = walk(nxt + 1)
                if rest is not None:
                    return [rec, dict(rec)] + rest
                continue
            rest = walk(nxt)
            if rest is not None:
                return [rec] + rest
        return None

    got = walk(0)
    if got is None:
        raise LaoParseError(
            f"no parse of {w!r}; the longest prefix that reads is "
            f"{w[:best_reach[0]]!r}")
    return got



def lao_to_ipa(word):
    """One Lao orthographic word, tone and all."""
    return "".join(r["ipa"] for r in lao_parse_word(word))


def lao_to_bgn(word):
    """The same word in BGN/PCGN 1966, from the same parse as the IPA."""
    return "".join(r["bgn"] for r in lao_parse_word(word))


# ------------------------------------------------------- Vietnamese tone letters
# espeak's `vi` voice writes five of the six tones as a digit after the nucleus and
# the sixth, sắc, as a stray `ɜ`. Hanoi values, as Chao tone letters. The mark
# moves to the end of its syllable, which for Vietnamese is the whole token: the
# language is written one syllable per word.
VI_LEVEL = "˧"                                 # ngang, which espeak usually leaves bare
# `1` is ngang written out, which espeak does for the `âu` rhyme and inside its
# number dictionary and nowhere else: probing the tone series on one rhyme gives
# `câu kˈə1w`, `cầu kˈə2w`, `cấu kˈəɜw`, `cẩu kˈə4w`, `cẫu kˈə5w`, `cậu kˈə6w`, so
# the digit sits in exactly the slot the other five do and means the sixth tone.
# Leaving it out of this table refused 40 rows -- every *ở đâu* and *bao lâu* in the
# corpus -- and mapping it to the same bars `VI_LEVEL` already supplies for the bare
# form is what makes `ɗə1w˧` and `xoŋ˧` agree.
VI_TONES = {"1": VI_LEVEL, "2": "˨˩", "ɜ": "˧˥", "4": "˧˩˧", "5": "˧ˀ˥", "6": "˨˩ˀ"}


# `ɜ` is the one key here that is also a real IPA vowel, so it needs a guard the five
# digits do not: espeak's stray tone-6 marker always sits *beside* a nucleus, where a
# genuine `ɜ` **is** the nucleus. Without the guard the Amharic birr came through as
# `bː˧˥` -- the vowel eaten and a tone appended to a bare consonant. One cell of the
# pack was affected, found by looking for a token that carries tone bars and no vowel
# at all; the forty *ở đâu* and *bao lâu* rows the table exists for all keep a real
# nucleus beside the marker, so they are untouched.
VI_VOWELS = set("aeiouyɐɔəɛɪɨʊʌɤɯœø")


def vi_tone(token):
    """One espeak Vietnamese token with its tone digit moved to the end, as bars."""
    keys = {c for c in token if c in VI_TONES}
    if "ɜ" in keys and not (set(token) & VI_VOWELS):
        keys.discard("ɜ")          # the `ɜ` is the vowel, not a tone
    tone = "".join(VI_TONES[c] for c in token if c in keys) or VI_LEVEL
    return "".join(c for c in token if c not in keys) + tone


# ------------------------------------------------------------- Hepburn -> IPA
# Japanese is a closed set of morae, so this is a table rather than a G2P: 106
# entries, longest match first. The Hepburn column it reads was written and
# reviewed by a fluent speaker, so the only thing that can be wrong here is the
# table. /u/ is written ɯ, which is the usual broad transcription of a vowel that
# is compressed rather than rounded.
HEPBURN = {
    # Hepburn writes length with a macron on the vowel, so `hepburn_to_ipa`
    # decomposes its input and this reads the mark on its own: `dō` is `do` + this.
    "\u0304": "ː",
    "kya": "kja", "kyu": "kjɯ", "kyo": "kjo", "gya": "ɡja", "gyu": "ɡjɯ",
    "gyo": "ɡjo", "sha": "ɕa", "shu": "ɕɯ", "sho": "ɕo", "shi": "ɕi",
    "cha": "tɕa", "chu": "tɕɯ", "cho": "tɕo", "chi": "tɕi", "tsu": "tsɯ",
    "nya": "ɲa", "nyu": "ɲɯ", "nyo": "ɲo", "hya": "ça", "hyu": "çɯ", "hyo": "ço",
    "bya": "bja", "byu": "bjɯ", "byo": "bjo", "pya": "pja", "pyu": "pjɯ",
    "pyo": "pjo", "mya": "mja", "myu": "mjɯ", "myo": "mjo",
    "rya": "ɾja", "ryu": "ɾjɯ", "ryo": "ɾjo", "ja": "dʑa", "ju": "dʑɯ",
    "jo": "dʑo", "ji": "dʑi", "fu": "ɸɯ", "hi": "çi",
    "ka": "ka", "ki": "ki", "ku": "kɯ", "ke": "ke", "ko": "ko",
    "ga": "ɡa", "gi": "ɡi", "gu": "ɡɯ", "ge": "ɡe", "go": "ɡo",
    "sa": "sa", "su": "sɯ", "se": "se", "so": "so",
    "za": "za", "zu": "zɯ", "ze": "ze", "zo": "zo",
    "ta": "ta", "te": "te", "to": "to", "da": "da", "de": "de", "do": "do",
    "na": "na", "ni": "ɲi", "nu": "nɯ", "ne": "ne", "no": "no",
    "ha": "ha", "he": "he", "ho": "ho",
    "ba": "ba", "bi": "bi", "bu": "bɯ", "be": "be", "bo": "bo",
    "pa": "pa", "pi": "pi", "pu": "pɯ", "pe": "pe", "po": "po",
    "ma": "ma", "mi": "mi", "mu": "mɯ", "me": "me", "mo": "mo",
    "ya": "ja", "yu": "jɯ", "yo": "jo", "wa": "wa",
    # The extended katakana. These exist only in loanwords, which is exactly what a
    # phrasebook's hotel and pharmacy rows are made of -- チェックイン, アセトアミノフェン,
    # アナフィラキシー -- and without them `longest` matched nothing, the tail was
    # carried out whole, and ten rows shipped as raw Hepburn: `chekkuin`.
    "che": "tɕe", "she": "ɕe", "je": "dʑe",
    "fa": "ɸa", "fi": "ɸi", "fe": "ɸe", "fo": "ɸo",
    "ti": "ti", "di": "di", "tu": "tɯ", "du": "dɯ",
    "tsa": "tsa", "tsi": "tsi", "tse": "tse", "tso": "tso",
    "wi": "wi", "we": "we", "wo": "wo",
    # ヴ, which only appears in loanwords but does appear: ヴィーガン.
    "va": "va", "vi": "vi", "vu": "vɯ", "ve": "ve", "vo": "vo",
    "ra": "ɾa", "ri": "ɾi", "ru": "ɾɯ", "re": "ɾe", "ro": "ɾo",
    "a": "a", "i": "i", "u": "ɯ", "e": "e", "o": "o",
    "n": "ɴ",                                     # moraic n, ん
    # Hepburn writes one long /iː/ two ways -- `ī` for い+ー and `ii` for い+い --
    # and the curated respelling reads both as one syllable (`tah-dah-shee` for
    # `tadashii`), so they transcribe the same way here.
    "ii": "iː",
}

# --------------------------------------------------- Revised Romanization -> IPA
# Read after the vowel table, so `ng` cannot swallow the `n` of a `n`+vowel.
RR_VOWELS = {"yae": "jɛ", "yeo": "jʌ", "wae": "wɛ", "ae": "ɛ", "eo": "ʌ",
             "eu": "ɯ", "oe": "we", "ui": "ɰi", "ya": "ja", "yu": "ju",
             "yo": "jo", "ye": "je", "wa": "wa", "wo": "wʌ", "we": "we",
             "wi": "wi", "a": "a", "e": "e", "i": "i", "o": "o", "u": "u"}
# The tense series takes U+0348, which is the IPA notation for it and which every
# shipped face has. `g d b j` are the lenis series, voiceless in isolation and
# voiced between voiced segments -- RR writes them the same way in both positions,
# so the value is decided by context in `rr_to_ipa` rather than here.
RR_ONSETS = {"kk": "k͈", "tt": "t͈", "pp": "p͈", "ss": "s͈",
             "jj": "tɕ͈", "ch": "tɕʰ", "ng": "ŋ", "g": "k", "d": "t",
             "b": "p", "j": "tɕ", "k": "kʰ", "t": "tʰ", "p": "pʰ", "s": "s",
             "h": "h", "n": "n", "m": "m", "r": "ɾ", "l": "l"}
RR_LENIS = {"g": "ɡ", "d": "d", "b": "b", "j": "dʑ"}
# RR spells a syllable-final ㄱㄷㅂ with the same letters as an initial ㅋㅌㅍ. A
# vowel after it means it opened a syllable and is aspirated; anything else means
# it closed one and is not.
RR_UNASPIRATED = {"k": "k", "t": "t", "p": "p"}
VOICED_END = set("aeiouɯʌɛɰjw") | set("nmŋɾl")


def longest(table, text, i):
    """The longest key of `table` that `text` starts with at `i`, or None."""
    for size in (3, 2, 1):
        if text[i:i + size] in table:
            return text[i:i + size]
    return None


def hepburn_to_ipa(word):
    """One Hepburn word. Gemination is the doubled letter Hepburn writes it as."""
    word = unicodedata.normalize("NFD", word)
    out, i = "", 0
    while i < len(word):
        # An apostrophe marks a moraic n before a vowel (`kin'en`) and a hyphen a
        # morpheme boundary (`sochira-sama`); neither is a sound.
        if word[i] in "'-":
            i += 1
            continue
        # A consonant that duplicates the onset of the following mora is っ. `tch`
        # and `ssh` are the two places Hepburn writes that doubling with a
        # different letter than the one it doubles.
        #
        # Only obstruents. `m n r` are excluded because Japanese has no geminate of
        # any of them: a doubled `n` is always the moraic nasal plus an n-row mora,
        # so `konnichiwa` is /koɴɲitɕiwa/ and not /koɲɲitɕiwa/, and `onna` is
        # /oɴna/.
        nxt = longest(HEPBURN, word, i + 1)
        if nxt and word[i] in "kstpgdbzjc" \
                and (word[i] == word[i + 1] or word[i:i + 3] in ("tch", "ssh")):
            # The first consonant of the following mora, which is what っ is:
            # /tɕ/ geminates as [t] (`matcha` -> `mattɕa`) and /ɕ/ as [ɕ].
            onset = ""
            for ch in HEPBURN[nxt]:
                if ch in VOWELS or ch in GLIDES:
                    break
                onset += ch
            if onset:
                out += onset[0]
                i += 1
                continue
        mora = longest(HEPBURN, word, i)
        if not mora:
            # Nothing is dropped: the unreadable tail is carried out so that
            # `check_alphabet` refuses the row and names the character.
            return out + word[i:]
        out += HEPBURN[mora]
        i += len(mora)
    return out


def rr_to_ipa(word):
    """One Revised Romanization word, with the lenis series voiced in context."""
    out, i = "", 0
    while i < len(word):
        if word[i] == "-":                        # RR's disambiguating hyphen
            i += 1
            continue
        vowel = longest(RR_VOWELS, word, i)
        if vowel:
            out += RR_VOWELS[vowel]
            i += len(vowel)
            continue
        onset = longest(RR_ONSETS, word, i)
        if not onset:
            return out + word[i:]
        after = word[i + len(onset):]
        opens = bool(after) and longest(RR_VOWELS, after, 0) is not None
        if onset in RR_UNASPIRATED and not opens:
            out += RR_UNASPIRATED[onset]          # syllable-final ㄱㄷㅂ, not ㅋㅌㅍ
        elif onset in RR_LENIS and out and out[-1] in VOICED_END and opens:
            out += RR_LENIS[onset]
        else:
            out += RR_ONSETS[onset]
        i += len(onset)
    return out


# The RR spelling of each jungseong, in jungseong order. A block's *vowel* is the
# one part of its RR spelling that assimilation cannot rewrite -- 약물 is `yangmul`
# and 신라 is `silla`, but ㅑ is `ya` and ㅣ is `i` wherever they stand -- and RR's
# vowel letters `a e i o u w y` are disjoint from its consonant letters, so
# matching this sequence in order against a word recovers its block boundaries.
JUNGSEONG_RR = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae",
                "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"]
# The jongseong RR spells with a bare `n`: ㄴ, ㄵ, ㄶ. A `g` after one of those
# opens the next block, which is the whole of the `chin-gu` question.
N_FINALS = {4, 5, 6}
RR_VOWEL_LETTERS = set("aeiouwy")
HANGUL = re.compile(r"[가-힣]+")
# A word of the romanisation column: its letters, and whatever punctuation the
# sentence hung on either end.
RR_WORD = re.compile(r"([^A-Za-z]*)([A-Za-z]+)([^A-Za-z]*)$")


def hangul_blocks(text):
    return sum(1 for ch in text if 0xAC00 <= ord(ch) <= 0xD7A3)


def ko_hyphenate(hangul, rr):
    """One RR word carrying RR's disambiguating hyphen at every block boundary a
    longest match would read across, or None if it cannot be aligned.

    Two digraphs cross a block boundary in this corpus and both are then read as a
    unit that is not there. `ng` is both the velar nasal and an ㄴ+ㄱ sequence, so
    친구가 `chinguga` is *chin-gu-ga* and not /tɕʰiŋuɡa/; and two vowels in a row
    are also a vowel digraph, so 기차에 `gichae` is *gi-cha-e* and not /kitɕʰɛ/ and
    투입 `tuip` is *tu-ip* and not /tʰɰip/. Both were refused rather than read.

    The Hangul settles both, because it is a syllable-block script: line the
    blocks' vowels up against the RR and the boundaries fall out. Only where the
    reading would change -- a hyphen everywhere would be wrong, since RR
    resyllabifies a coda onto a following null onset (있어요 `isseoyo` is
    /i.s͈ʌ.jo/, so `is-seoyo` would lose the tense /s͈/).
    """
    blocks = [ord(c) - 0xAC00 for c in hangul]
    spans, at = [], 0
    for block in blocks:
        vowel = JUNGSEONG_RR[block // 28 % 21]
        start = rr.find(vowel, at)
        if start < 0:
            return None
        at = start + len(vowel)
        spans.append((start, at))
    if RR_VOWEL_LETTERS & set(rr[at:]):           # more RR syllables than blocks
        return None
    cuts = []
    for i, (_, end) in enumerate(spans[:-1]):
        run = rr[end:spans[i + 1][0]]
        if not run:                               # two vowels, and so two blocks
            cuts.append(end)
        elif run.startswith("ng") and blocks[i] % 28 in N_FINALS:
            cuts.append(end + 1)                  # the `g` is the next block's onset
    out, last = [], 0
    for cut in cuts:
        out.append(rr[last:cut])
        last = cut
    return "-".join(out + [rr[last:]])


def ko_romanization(hangul, rr):
    """The row's RR column hyphenated word by word against its Hangul, or None if
    an all-Hangul word cannot be aligned to the RR word standing opposite it.

    Word by word because that is the unit the two columns share: RR is written with
    the Hangul's own spacing. A word either column writes in something other than
    Hangul or Latin letters -- `{target}로`, `1월`, `₩` -- is left as it is, since
    there are no blocks there to align against; None then only ever means the two
    columns disagree about a word that is nothing but blocks, which is a fault in
    the data rather than an ambiguity, and the row is refused.
    """
    words, romanised = hangul.split(), rr.split()
    if len(words) != len(romanised):
        return None
    out = []
    for word, piece in zip(words, romanised):
        parts = RR_WORD.fullmatch(piece)
        if not HANGUL.fullmatch(word) or not parts:
            out.append(piece)
            continue
        split = ko_hyphenate(word, parts[2])
        if split is None:
            return None
        out.append(parts[1] + split + parts[3])
    return " ".join(out)


# ----------------------------------------------------------------- syllables
def syllable_count(ipa, split_rising=False):
    """How many syllables `core/respell.js` will find in an IPA word.

    Mirrors the nucleus-span half of `syllabify` there, which is the only half
    that decides the count: a vowel takes its *falling* glides, and a glide
    between two vowels is rising, so it opens the second syllable instead.
    Duplicated rather than shared because the consumer is JavaScript; the report's
    agreement rate against the curated sheets is only meaningful if it counts the
    same way the renderer will.

    `split_rising` counts a rising /j/ as a syllable of its own, which is what
    `applySplits` does when a rule file asks for it -- an English reader cannot
    read /sja/, so `farmacia` is respelled `far-MAH-see-ah`, four syllables from
    three. Only /j/: English orthography has no `Cy` onset but it does have `Cw`,
    so the same curator who writes `tee-EM-po` for /tjempo/ writes `KWAN-toh` for
    /kwanto/. It is a source-side reader preference rather than a fact about the
    target, so it is a second column rather than folded into the first.
    """
    # U+032F binds to the vowel before it rather than being stripped with the rest
    # of `TAIL`, because it is the one tail mark that changes the *count*: to
    # `syllabify` it says "this vowel is not a syllable", so the vowel can neither
    # begin a nucleus nor be one. Stripping it counted every Thai and Vietnamese
    # centring diphthong as two syllables.
    ph = []
    for c in ipa:
        if c == NONSYLLABIC and ph:
            ph[-1] += c
        elif c not in TAIL and c not in STRESS_MARKS and c not in TONE:
            ph.append(c)
    n, i, count = len(ph), 0, 0
    while i < n:
        if ph[i][0] not in VOWELS or NONSYLLABIC in ph[i]:
            if split_rising and ph[i] == "j" and i and ph[i - 1][0] not in VOWELS:
                count += 1
            i += 1
            continue
        hi = i
        while hi + 1 < n and (ph[hi + 1][0] in GLIDES or ph[hi + 1][0] in "ɪʊ"
                              or NONSYLLABIC in ph[hi + 1]):
            hi += 1
        while hi > i and ph[hi][0] in GLIDES and hi + 1 < n and ph[hi + 1][0] in VOWELS:
            hi -= 1
        count += 1
        i = hi + 1
    return count


def curated_syllables(respell):
    """Syllables in a curated respelling: hyphen-separated pieces that have letters."""
    return sum(len([p for p in word.split("-") if re.search(r"[A-Za-z]", p)])
               for word in respell.split() if re.search(r"[A-Za-z]", word))


# ------------------------------------------------------------------- the text
# `{}` is a blank the reader fills and `/` separates two alternatives; both are
# carried into the IPA, and a comma is attached to the word before it.
MARKER = re.compile(r"(\{\}|\{target\}|\{source\}|/|[,，、])")
LANGUAGE_SLOT = re.compile(r"\{(?:target|source)\}")
# An all-capital Latin run is an acronym or a loanword, and espeak spells one out
# letter by letter in the target language. Sometimes that is right -- `QR` really is
# *cu-erre* in Spanish -- and sometimes it is the one thing worse than a blank cell:
# `SIM` comes out `ˌeseˌiˈeme` where the curator wrote `seem`. Nothing here can tell
# the two apart, so the row is written and counted rather than refused, and the
# count is the shortest reviewer queue in the report.
ACRONYM = re.compile(r"(?<![A-Za-z])[A-Z]{2,5}(?![A-Za-z])")
# The same problem one step worse. A Latin-script word inside a non-Latin language
# is a loanword -- `Wi-Fi`, `eSIM`, `cm` -- and every route here reads it with the
# wrong letter-to-sound rules, or in the table routes passes it through unchanged
# where lowercase Latin is indistinguishable from IPA: `SIM` lowercased is three
# letters no Hepburn mora matches, so it is carried out as `sim` and every one of
# `s i m` is legal IPA.
LATIN_RUN = re.compile(r"[A-Za-z]+")

# The reading a non-Latin language gives a Latin acronym its own orthography keeps
# in Latin letters. Per token and per language, because that is the only shape the
# evidence has: the reviewed Japanese Hepburn column, which already fills these
# same rows, reads `SIM` as a word (`shimu`), `ATM` letter by letter (`ētīemu`) and
# `Wi-Fi` as the brand (`wai-fai`) -- one language doing all three things depending
# on the token, which no rule over either axis alone can express.
#
# **Why these rows get a reading rather than carrying the Latin through, which is
# the other thing the curators did.** The sixteen curated sheets disagree, and it
# takes reading all of them to see that they are not answering the same question.
# `zh-Hans__en` respells `Wi-Fi` as `wee-fye` and `eSIM` as `ee-sim`; `th__en` gives
# `ee-sim`; `ja__en` gives `wah-i-fah-i`, `ehh-tee-eh-mu`, `shih-mu` and
# `kyoo aah-ru` across fourteen rows. `ru__en` leaves the letters standing --
# `oo vas yest Wi-Fi`, `pa QR-KOH-doo` -- and so does `ko__en`, with `{}cm-yeh-yo`.
#
# But an override file is `<target>__en__en-US.csv`: a respelling *of* the target
# *for an English reader*. "Say Wi-Fi" is a true and useful instruction to somebody
# who reads English and no instruction at all to the Arabic, Hindi, Japanese,
# Korean, Russian and Thai readers whose tables emit no Latin letter -- and those
# sixteen files are exactly the pairs where the curated layer already wins, so the
# Russian curator's `Wi-Fi` still prints on ru<-en whatever this table says. What
# the generated column has to serve is the other eighteen readers. The Mandarin and
# Thai curators wrote down a sound; the Russian and Korean ones wrote down a
# presentation. Only the first is a fact about the target, so only the first
# generalises past the reader it was written for.
#
# IPA rather than the target's own spelling of the sound, which was the other
# candidate and would have been reviewable by more people: Mandarin cannot be
# spelt. `fai` is not a Mandarin syllable, so there is no Pinyin for `Wi-Fi` at all
# and `pinyin_to_ipa` refuses it. One mechanism for five languages beats an
# orthographic one for four plus a hand-written exception.
#
# Each value is checked twice. `check_alphabet` reviews it like any other cell, and
# the reading is chosen so that the *English* table reproduces the curated string
# where there is one: `wifaɪ` respells to `wee-fye`, which is the Mandarin
# curator's own spelling, where the Pinyin-legal `weɪfaɪ` (`wēi`) gives `way-fye`,
# which is not. One IPA word each, because that is what the curators' hyphens say.
LOANWORDS = {
    "el": {
        # γουάι-φάι, but `ου` before a vowel is Greek's digraph for /w/ --
        # Ουάσιγκτον is [ˈwasiŋgton] -- so espeak's letter reading `ɣuˈaɪ fˈaɪ`
        # hands every reader a syllable nobody says: `goo-ay-FYE`, `гу-ай-фа́й`.
        "Wi-Fi": "waɪˈfaɪ",
        "eSIM": "isˈim",                          # ισίμ
        "SIM": "sˈim",                            # σιμ
        "PIN": "pˈin",                            # πιν
        # κιου-αρ. Greek /k/ before a front glide is [c] and this column writes
        # espeak's `c` throughout, but that is the allophone and `core/respell.js`
        # is given phonemes: `cjuˈaɾ` comes out `chee-oo-AR` for an English reader
        # and `추-아르` for a Korean one, and neither of those is a Q.
        "QR": "kjuˈaɾ",
    },
    "ru": {
        "Wi-Fi": "vajˈfɑj",                       # вай-фа́й
        "eSIM": "iˈsʲim",                         # и-си́м
        "QR": "kʲjuˈɑr",                          # кью-а́р
    },
    # Georgian keeps two of these in Latin letters and no others -- see the
    # `NON_LATIN` note. Both readings are the Georgian letter-names, which is how a
    # Georgian speaker says an acronym: `eSIM` is *i-simi* (ი-სიმი) and `QR` is
    # *kiu-ari* (ქიუ-არი), with the ejective-free aspirated ქ that the letter's own
    # name has. Read through `KA` rather than written by ear, so the two cells are in
    # the same phonology as the sentence around them.
    "ka": {"eSIM": "isimi", "QR": "kʰiuari"},
    # Armenian keeps the same two in Latin and no others -- see the `NON_LATIN` note.
    # Both readings are what an Armenian speaker says rather than what the letters
    # are: `eSIM` is *isim* (իսիմ) and `QR` is *kyu-ar* (քյու-առ), with the aspirated
    # ք the Latin letter's name has in Armenian and the trill ռ of *ar*. Read through
    # the `hy` voice on those two Armenian spellings and then put through
    # `REPAIR["hy"]`, so the two cells are in the same phonology as the sentence
    # around them -- Georgian's rule, and the reason `QR` is not simply copied from
    # `ru`'s `kʲjuˈɑr`.
    "hy": {"eSIM": "isˈim", "QR": "kʰjuˈar"},
    "th": {"eSIM": "ʔiː˧sim˧"},                   # อีซิม, straight out of thaig2p
    # No tone letters: the loan has no lexical tone to carry, and the readers who
    # keep tone would otherwise be shown one that was invented here.
    "zh-Hans": {"Wi-Fi": "wifaɪ", "eSIM": "isim"},
    # 센티미터. The one entry that is not an acronym, and the one place a curator's
    # Latin is left in on purpose elsewhere: `cm` is a unit symbol glued to the `{}`
    # the traveller fills, and Korean reads it out in full.
    "ko": {"cm": "sentʰimitʰʌ"},
    # Israeli Hebrew writes these three in Latin letters -- on the router, on the
    # sign in the phone shop, in the newspaper -- so the pack keeps them there and
    # gives the reading. `w` is not a Hebrew consonant: `Wi-Fi` is [vajfaj], which
    # is also how it is spelt when somebody does write it out, ווי-פיי.
    "he": {"Wi-Fi": "vajˈfaj", "eSIM": "iˈsim", "QR": "kjuˈar"},
    # Filipino keeps these six in Latin letters exactly as Hebrew's press and
    # routers do, and for the same reason: they are said with (Filipino-accented)
    # English sounds, not read letter-by-letter through `FIL`, which would give
    # `card` the vowel of `cat` rather than the vowel it is actually said with.
    # Letter names (`ATM`, `WC`) follow DepEd's own Alpabetong Filipino names for
    # the Latin letters, which is where a Filipino schoolchild is taught to read
    # an acronym aloud -- `ATM` is `ey-ti-em`, not `a-t-m`.
    # `U-turn` is the driver's own word, on the MMDA's "U-TURN SLOT" signs as in speech,
    # said "yu-tern" with the tap `card` has.
    "fil": {"Wi-Fi": "wajfaj", "eSIM": "isim", "SIM": "sim", "PIN": "pin",
            "QR": "kjuar", "ATM": "eitiɛm", "WC": "dobolyusi", "CR": "siar", "card": "kaɾd",
            "U-turn": "jutɛɾn"},
    # Hausa keeps these in Latin letters exactly as Hebrew's and Filipino's press
    # and routers do, for the same reason: a Nigerian speaker says them with
    # English letter-names or the English word, not by reading `ha_to_ipa`'s
    # letter table over them -- which would give `SIM` a Hausa /i/ where the loan
    # is actually said with a fuller vowel, and would read `ATM`'s `t` and `m` as
    # bare Hausa consonants rather than as the letter names "tee" and "em".
    # `CFA` is the third letter of `numbers-money.franc-symbol`'s "F CFA", read
    # the same way: English letter names, because that is how the abbreviation on
    # a BCEAO banknote is actually pronounced in Hausa, not spelled out as a word.
    "ha": {"Wi-Fi": "wajfaj", "eSIM": "iːsim", "SIM": "sim", "PIN": "pin",
           "QR": "kjuːɑːr", "ATM": "eːtiːɛm", "AC": "eːsiː", "CFA": "siːɛfeː",
           # Hesperian retains this English drug-class name. Use the English
           # pack's reading so the Hausa spelling rules don't voice its final e.
           "antihistamine": "ˌæntɪhˈɪstɐmˌiːn"},
    # Yoruba keeps these in Latin letters for the same reason Hausa's own press and
    # routers do: a Nigerian speaker says them with English letter-names, not by
    # reading `yo_to_ipa`'s consonant table over them -- which would give `SIM` a
    # Yoruba /i/ where the loan is said with a fuller vowel, and would read `PIN`'s
    # `p` as the labial-velar `/k͡p/` rather than the letter name "pee". Values
    # copied from `LOANWORDS["ha"]`: the same Nigerian-English letter-names, said the
    # same way regardless of the speaker's other native language.
    # `CFA` is the third letter of `numbers-money.franc-symbol`'s "F CFA", read
    # the same way Hausa's own franc-symbol row reads it: English letter names,
    # because that is how the abbreviation on a BCEAO banknote is actually
    # pronounced in Nigeria and Niger alike. The plain "F" beside it needs no
    # loan entry -- it is read letter-by-letter through `YO` like any other
    # word, and `f` happens to already be the right sound either way.
    "yo": {"Wi-Fi": "wajfaj", "eSIM": "iːsim", "SIM": "sim", "PIN": "pin",
           "QR": "kjuːɑːr", "ATM": "eːtiːɛm", "CFA": "siːɛfeː"},
    # Uzbek keeps these five in Latin letters -- on the router, on the toilet door,
    # in the phone shop -- exactly as Hebrew's, Filipino's and Croatian's press do,
    # so the pack writes them that way and this gives the reading. Two of them
    # would otherwise come out wrong through `UZ` rather than merely flat: `w` is
    # not a letter of the Uzbek alphabet at all and would be carried out and
    # refused by `ROUTE_FORBIDS["uz-g2p"]`, and `QR` lowercased is `qr`, two
    # letters `UZ` reads happily as /qr/, which is a consonant cluster Uzbek
    # phonotactics does not allow.
    #
    # `SIM` and `PIN` are said as words and not spelled out -- *sim karta*, *pin
    # kod* -- so they take the plain reading. `Wi-Fi` is *vayfay*, which is also
    # how it is written when somebody writes it out. `eSIM` is *i-sim*, the shape
    # `he`, `fil`, `ha`, `yo` and `ka` all give it. `QR` and `WC` are spelled out,
    # and the letter names are the ones the 1995 alphabet itself gives -- Q is
    # *qu*, R is *er*, and W, which the alphabet has not got, takes the *ve* of V
    # with C's *tse*, which is how *vetse* is said and often written.
    "uz": {"Wi-Fi": "vajfaj", "eSIM": "isim", "SIM": "sim", "PIN": "pin",
           "QR": "quer", "WC": "vetse"},
    # Javanese keeps these in Latin letters exactly as Indonesian's and Filipino's
    # press, routers and hotel signs do, and says them with Indonesian letter-names
    # or as Indonesian-accented loans -- not by reading `JV_G` over them, which
    # would give `WC` a [wtʃ] with no vowel in it and `check-out` a [tʃhətʃʔoʊt].
    # The letter names are the Indonesian alphabet's (a, bé, cé, … èm, èn, pé, èr,
    # ès, té, wé), which is what a Javanese schoolchild is taught to read an
    # acronym aloud with, and the stress is on the last letter, which is where an
    # Indonesian acronym takes it.
    #
    # The multi-word entries are one token each rather than two, because
    # `loan_pattern` sorts longest first and a bare `bank` or `in` would match
    # inside an ordinary Javanese word. `P3K` reads its digit as the Indonesian
    # numeral, *pé-tiga-ka*, which is how the first-aid sign is said.
    "jv": {"Wi-Fi": "wifi", "eSIM": "isim", "SIM": "sim", "PIN": "pin",
           "QRIS": "kris", "ATM": "ateˈɛm", "HP": "haˈpe", "WC": "weˈtʃe",
           "AC": "aˈtʃe", "MRT": "ɛmɛrˈte", "PPN": "pepeˈɛn",
           "P3K": "petiɡaˈka", "Rp": "ɛrˈpe", "cm": "sɛntiˈmetər",
           "check-in": "tʃɛˈkɪn", "check-out": "tʃɛˈkaʊt",
           "Check-in": "tʃɛˈkɪn", "Check-out": "tʃɛˈkaʊt",
           "power bank": "ˈpawər ˈbaŋ", "Money changer": "ˈmɔni ˈtʃendʒər",
           "Dry cleaning": "ˈdraj ˈklinɪŋ", "Boarding pass": "ˈbɔrdɪŋ ˈpas",
           "Laundry": "ˈlɔndri", "Gate": "ˈɡɛt", "Bank": "ˈbaŋ",
           "online": "onˈlain", "tap in": "ˈtɛp ˈɪn",
           "Shinkansen": "ʃinkanˈsɛn"},
    # Croatian, and **every entry here is a row espeak read as a string of letter
    # names**, which is a different failure from Greek's or Russian's: those got the
    # wrong vowel, these got a schwa Croatian does not have. `WC` came back
    # `dvˈostɾʊkˌo vətsˌə` -- *dvostruko ve ce*, "double v, c", spelled out as words
    # -- on the eight rows of the toilets section, which is the single highest-value
    # section on the sheet; `SIM` came back `sˈəˌɪmˌə`, `QR` `kvˈərˌə`, `PDV`
    # `pˈədˌəvˌə` and `cm` `tsˈəmˌə`. All 18 of the pack's `ə` cells were one of
    # those five, so the schwa count is the check that this table is complete.
    #
    # The readings are the ordinary Croatian ones. `WC` is *vece*, so common that it
    # is often written that way; `PDV` is read as its three letter names *pe-de-ve*
    # with the last one stressed, which is what a Croatian acronym does and the
    # recognised exception to the no-final-stress rule `hr_stress` relies on; `cm` is
    # read out in full as *centimetara*, the genitive plural the numeral in the slot
    # governs, which is `LOANWORDS["ko"]`'s entry for the same row in another
    # language. `Wi-Fi` is *vajfaj* and not espeak's `vˈifˈi`: the letter W is not
    # Croatian and the word is said the English way, as it is in Hebrew and Russian.
    # `shuttle` is *šatl* -- the pack prints the English spelling because that is what
    # a Croatian shuttle-bus sign prints, and says the Croatian nativisation, which is
    # the same split `boarding pass` and `check-in` avoid by living in `text_alt`.
    #
    # `PIN` needs no entry: this voice already returns `pˈin`, which is right.
    #
    # A loan value skips `normalise`, so these are written in the folded alphabet
    # `REPAIR["hr"]` leaves behind -- `x` not `h`, `r` not `ɾ`, five vowels -- and
    # they keep their own stress mark past two syllables, because a hand-written
    # reading is the one place in this column the position is known.
    "hr": {"Wi-Fi": "vˈajfaj", "eSIM": "esˈim", "SIM": "sˈim", "QR": "kjuˈar",
           "PDV": "pedeˈve", "WC": "vˈetse", "cm": "tsentimˈetara",
           "shuttle": "ʃˈatl", "Tax Free": "tˈaks frˈi"},
    # Finnish, and Croatian's list is the model: espeak reads an acronym out in the
    # language's own letter names, which is right for some languages and wrong for
    # Finnish, where these four are said as words.
    #
    # `wc` is the one that matters, because it is on seven rows and they are the
    # toilet rows. The Finnish name for the letter W is *kaksois-vee* ("double v"),
    # so espeak returns `kˈaksoisveːsˌeː` -- and nobody in Finland says that: the
    # sign is read *vee-see*, which is where the everyday word *vessa* comes from.
    # `SIM` is *sim* as a word and never *äs-ii-äm*, exactly as Croatian's is, and
    # `eSIM` is *ee-sim*. `cm` is read out in full, and the case is the partitive
    # singular a Finnish numeral governs (*kuusikymmentä senttiä*) -- Croatian's and
    # Korean's entry for the same row, in the case Finnish wants.
    #
    # **`QR` is here for a different reason: espeak returns a phoneme Finnish does
    # not have.** `qˈuːˌær` writes the letter-name *kuu* with a uvular /q/, which is
    # correct as a letter name and wrong as a sound -- Finnish has no uvular stop, and
    # every reader table would have spelled one. The reading is otherwise right, so
    # the entry only repairs the consonant.
    #
    # **`wifi` needs no entry**, which was checked rather than assumed: this voice
    # returns `vˈifi`, and *vifi* is what a Finn says. `PIN` needs none either,
    # because the pack writes *tunnusluku* in `text` and keeps `PIN-koodi` in
    # `text_alt`, which takes no IPA.
    #
    # A loan value skips `normalise`, so these are written in the alphabet the
    # finished column uses -- geminates doubled, no `ɪ` -- and they carry their own
    # initial stress mark, which is where Finnish always puts it.
    "fi": {"eSIM": "ˈeːsim", "SIM": "sˈim", "QR": "kˈuːær", "wc": "vˈeːseː",
           "cm": "sˈenttiæ"},

    # **A homograph rather than a loan mis-read, which is the same defect wearing
    # another hat.** Persian writes the Uzbek som سوم, and unvocalised سوم is also
    # the ordinary word *sevvom* "third" -- so espeak returns the ordinal, and the
    # cell read `sevvom` for a currency. Twelve spellings were probed and none
    # reaches /suːm/ from the letters: a damma gives `sovm`, and it is the wrong
    # diacritic anyway, since a damma marks /o/ where this word wants /uː/ and the
    # unvocalised spelling already says /suːm/ for the loanword. So the text stays
    # correct and the reading is named here instead.
    #
    # `سوم` occurs on exactly one Persian row, so keying the whole string is safe;
    # the pack has no ordinal row that would collide with it.
    "fa": {"سوم": "suːm"},
}


def loan_pattern(loans):
    """One regex over `loans`' tokens, longest first so `eSIM` is not read as `SIM`.

    The seam hyphen comes out with the token, because it joins the acronym to the
    word after it and is not a sound: Russian writes `QR-коду` and the two halves
    are transcribed separately.
    """
    if not loans:
        return None
    return re.compile("-?(" + "|".join(re.escape(t) for t in
                                       sorted(loans, key=len, reverse=True)) + ")-?")


def latin_survives(text, source, loans=()):
    """Whether a Latin run of `text` is still Latin in the string a route will read.

    The gate this replaces asked whether `text` contains a Latin letter, which is
    the wrong question for the three languages read off a romanisation column: that
    column is Latin from end to end, and for these rows it is also *the answer*.
    A fluent speaker wrote `SIM` as `shimu`, `ATM` as `ētīemu`, `QR` as `kyū āru`
    and `Wi-Fi` as `wai-fai` in `romanization_hepburn`, so all fourteen Japanese
    rows the old gate refused transcribe from already-reviewed data -- there was
    never a loanword left in them to mishandle. Asking the narrower question keeps
    the refusal exactly where the loanword really does survive: the Pinyin column
    leaves `Wi-Fi` and `eSIM` in Latin, the RR column leaves `cm`, and Thai and
    Russian have no romanisation column, so their route reads `text` itself.

    A token `LOANWORDS` has a reading for is not a survivor: `pieces` takes it out
    of the chunk before any route sees it. So what is left after they are stripped
    is the honest question -- a Latin run this language has no reading for -- and
    the refusal stays exactly there.
    """
    pattern = loan_pattern(loans)
    if pattern:
        text = pattern.sub(" ", text)
    # As a word of the source, not a string inside one: the `U` of `Uターン` is `yū`
    # in the Hepburn column, and read as a substring it "survived" in `kudasai`.
    lower = source.lower()
    return any(re.search(rf"(?<![^\W\d_]){re.escape(run.lower())}(?![^\W\d_])", lower)
               for run in LATIN_RUN.findall(LANGUAGE_SLOT.sub("", text)))


def clean(chunk):
    """A run of real text, with everything that is not a sound taken out.

    Letters *and marks*: `str.isalpha` is false for a Thai vowel sign, a Devanagari
    matra and an Arabic short vowel, all of which are Unicode category Mn or Mc, so
    testing it dropped every one of them -- `เปิด` came out `เปด` and `है` came out
    `ह`, and the G2P dutifully phonemised the wreckage instead of failing.

    An apostrophe and a hyphen survive because they are load-bearing in the input:
    French elision (`l'eau`), a Pinyin syllable break (`wúzhàng'ài`), a compound
    (`check-out`). Everything else -- `¿ ? ! . : ; … ~ +`, quotes, brackets, the
    CJK marks -- goes, so that the table routes never see a character they would
    pass through and the espeak routes never get one back out.

    **And the zero-width non-joiner, U+200C, which is category Cf and was therefore
    being thrown away with the punctuation.** It is not punctuation in Perso-Arabic:
    it is a letter-level part of the spelling, the نیم‌فاصله the Academy of Persian
    Language and Literature prescribes between a verb and its `می` prefix, between
    a noun and its `ها` plural, and before the enclitic `ام`. Strip it and espeak
    reads a different word -- `بچه‌ام` (bachche-am, 'my child') became `بچهام` and
    came back `batʃhɑm`, and `آمده‌ام`, `بقیه‌اش`, `روبه‌رو` and `سریع‌السیر` all
    lost a syllable boundary the same way. Wrong on 195 rows of the Persian pack,
    including `lost-rescue.my-child-is-missing`.

    U+200D is deliberately not added beside it. Nepali writes its eyelash RA with
    the joiner (र्‍य, in three rows), and espeak reads a kept joiner as a word break
    -- `पर्‍यो` came back `pˈʌɾ jˈoː` -- where without it the voice reads the word.
    Adding U+200C changed no other language -- it appeared in `fa` and in no other
    pack, in no registry file and in no override, so `build_ipa.py --check` was
    unmoved for the other twenty-two.
    """
    return "".join(c for c in chunk
                   if unicodedata.category(c)[0] in "LMN" or c.isspace()
                   or c in "'-\u200c").strip()


LABEL_TAIL = re.compile(r"\s*[（(][^()（）]*[)）]\s*$")
SLOT = re.compile(r"\s*\[[^\]]*\]")
JOINED_SLOT = re.compile(r"\s\+\s.*$")
# `alérgico/a`, `perso/a`: a Latin gender suffix after an unspaced slash, which the
# variants table already says properly and which read aloud as "alérgico slash a".
# Latin letters only, so `丈夫/妻子` and `बस/रेल` -- two words either side -- stay.
GENDER_SUFFIX = re.compile(r"(?<=[a-zà-ÿ])/[a-zà-ÿ]{1,2}\b")
# `1,000`, `100 000`: a thousands separator, which espeak reads as "one, zero zero
# zero". Collapsed to the bare numeral; a dot is left alone because Dutch writes
# `100.000` and its voice reads that correctly.
DIGIT_GROUP = re.compile(r"(?<=\d)[,\u00a0 ](?=\d{3}\b)")


# A template's words that agree with what fills its slot, one per gender: `¿Dónde
# está [el|la] {} más cercan[o|a]?` (core/alternation.js). Each gender's sentence is
# read in full, and the readings are joined back the way `joinAlternates` there joins
# the respellings of the same cell.
GROUP = re.compile(r"\[([^\[\]{}]*\|[^\[\]{}]*)\]")
MIN_STEM = 3
MIN_TAIL = 6


def alternatives(text):
    """The cell as said for each gender in turn, or just the cell."""
    first = GROUP.search(text)
    if not first:
        return [text]
    return [GROUP.sub(lambda m: m.group(1).split("|")[i], text)
            for i in range(first.group(1).count("|") + 1)]


STRESS_MARK = re.compile("[ˈˌ]")


def shared_start(forms):
    """How far all the forms agree from the start, never stopping before a combining mark."""
    n = 0
    while n < len(forms[0]) and all(f[n:n + 1] == forms[0][n] for f in forms):
        n += 1
    while 0 < n < len(forms[0]) and unicodedata.category(forms[0][n]).startswith("M"):
        n -= 1
    return n


def shared_end(forms):
    """How far all the forms agree from the end, never starting on a combining mark."""
    m = 0
    while m < len(forms[0]) and all(f[len(f) - 1 - m:len(f) - m] == forms[0][len(forms[0]) - 1 - m] for f in forms):
        m += 1
    while m and unicodedata.category(forms[0][len(forms[0]) - m]).startswith("M"):
        m -= 1
    return m


def join_word(forms):
    """One word's forms as a single word, as `joinWord` in core/alternation.js makes it:
    the start they share when it is at least `MIN_STEM` characters (`θeɾkˈan[o|a]`) and
    the end when it is at least `MIN_TAIL` (`[d|t]ˈɪxtst…`), the whole forms otherwise
    (`[el|la]`); forms apart
    only in where a stress mark falls are one reading. IPA has no hyphens, so the
    respelling's syllable rule there has nothing to stop at here."""
    if all(STRESS_MARK.sub("", f) == STRESS_MARK.sub("", forms[0]) for f in forms):
        return forms[0]
    head = shared_start(forms)
    tail = min(shared_end(forms), min(len(f) for f in forms) - head)
    head = head if head >= MIN_STEM else 0
    tail = tail if tail >= MIN_TAIL else 0
    word = forms[0]
    return word[:head] + "[" + "|".join(f[head:len(f) - tail] for f in forms) + "]" + word[len(word) - tail:]


def join_alternates(readings):
    """Readings of one sentence, one per gender, back into one cell word by word
    (`join_word`): `joinAlternates` in core/alternation.js, which the respelling of the
    same cell goes through."""
    if len(readings) == 1:
        return readings[0]
    words = [r.split(" ") for r in readings]
    if any(len(w) != len(words[0]) for w in words):
        raise ValueError(f"alternatives do not line up word for word: {' | '.join(readings)}")
    return " ".join(join_word(forms) for forms in zip(*words))


def spoken(text):
    """The part of a row's text that is said aloud.

    A trailing parenthesis is a label for the eye -- `Hello (polite)`, `yen (symbol)`,
    `Forint (Zeichen)` -- that tells two rows apart on the card, and a bracketed slot
    -- `want to [verb]` -- stands for a word the reader supplies. Twenty packs write
    that slot with a bare plus instead, `quero + infinitivo`, `2 + classifier`, and
    the grammatical label after the plus is the slot's name too; all 96 such rows in
    the corpus have the plus spaced and nothing spoken after it. None of this is
    speech, and transcribing it put `pəlˈaɪt`, `vˈɜːb` and `infinitˈivo` into the ipa
    column, from where the respelling read them back as words. The same rule,
    character for character, is `sayable` in core/pack.js.
    """
    text = LABEL_TAIL.sub("", text)
    text = SLOT.sub(" ", text)
    text = JOINED_SLOT.sub("", text)
    text = GENDER_SUFFIX.sub("", text)
    text = DIGIT_GROUP.sub("", text)
    return re.sub(r"\s{2,}", " ", text).strip()


# **A unit abbreviation is said as the unit.** `{} cm` came out as the letter names
# -- "see em", "tseh em", "es em" -- in the languages below, where every other pack
# writes or says the word; the expansion is the word the sentence wants after a
# number, and espeak transcribes it like any other. Whole tokens only.
UNITS = {
    "de": {"cm": "Zentimeter"}, "en": {"cm": "centimeters"}, "es": {"cm": "centímetros"},
    "it": {"cm": "centimetri"}, "nl": {"cm": "centimeter"}, "pl": {"cm": "centymetrów"},
    "sv": {"cm": "centimeter"}, "ru": {"см": "сантиметров"}, "uk": {"см": "сантиметрів"},
    "tr": {"cm": "santimetre"}, "hy": {"սմ": "սանտիմետր"}, "ka": {"სმ": "სანტიმეტრი"},
    "uz": {"sm": "santimetr"}, "id": {"cm": "sentimeter"}, "vi": {"cm": "xentimét"},
    # سم in the ALA-LC column the route reads; the vowels the script leaves out of
    # سنتيمتر are supplied from the French, as the LC table's rule 22 has it.
    "ar": {"sm": "santīmitr"},
}


def expand_units(code, text):
    for abbr, word in UNITS.get(code, {}).items():
        text = re.sub(rf"(?<![^\W\d_]){re.escape(abbr)}(?![^\W\d_])", word, text)
    return text


def pieces(text, loans=()):
    """`text` as a list of ('text'|'loan'|'marker', value), splitting on `{}`,
    `{target}`, `{source}`, `/`, `,` and on any `loans` token.

    Both language slots ride through as markers rather than being phonemised, and
    the renderer substitutes the IPA of the language's name -- see the `ipa` column
    of `data/registry/language-names.csv`, which `language_name_ipa` fills. The two
    are the same mechanism and different amounts of table: `{target}` in a Japanese
    row is Japanese naming itself, one string per language, where `{source}` names
    whichever of the other sixteen is reading, so it wants the whole matrix.

    A `loan` piece carries its IPA already -- it is the `LOANWORDS` value, not
    something to transcribe -- so the route never sees the Latin, which is the whole
    point: espeak language-switches on `Wi-Fi` and returns English phonology inside
    a Russian sentence, and the table routes pass the letters through as IPA.
    """
    out = []
    pattern = loan_pattern(loans)
    for part in MARKER.split(text):
        if part in ("{}", "{target}", "{source}", "/"):
            out.append(("marker", part))
        elif part in (",", "，", "、"):
            out.append(("marker", ","))
        else:
            for i, chunk in enumerate(pattern.split(part) if pattern else [part]):
                if pattern and i % 2:
                    out.append(("loan", loans[chunk]))
                elif clean(chunk):
                    out.append(("text", clean(chunk)))
    return out


def assemble(parts):
    """Join transcribed pieces: a comma sticks to the word before it, the rest space."""
    out = ""
    for kind, value in parts:
        if kind == "marker" and value == ",":
            out += ","
        else:
            out += (" " if out else "") + value
    return out


# ------------------------------------------------------------------ the routes
def espeak_lexicon(voice, chunks):
    """Phonemise a language's chunks in one batch. Phrase-level, so that French
    liaison and Spanish cross-word assimilation survive; the chunks are already cut
    at every comma, slot and slash, which are the only places a pause belongs."""
    from phonemizer.backend import EspeakBackend
    backend = EspeakBackend(voice, with_stress=True, language_switch="remove-flags",
                            words_mismatch="ignore")
    unique = list(dict.fromkeys(chunks))
    return dict(zip(unique, backend.phonemize(unique, strip=True, njobs=1)))


def apply_stress(ipa, policy):
    """One primary stress per word at most, and none at all where none exists."""
    if policy == "none":
        return "".join(c for c in ipa if c not in STRESS_MARKS)
    words = ipa.split()
    if policy == "phrase":
        # French stress is phrasal: the last word of the run carries it and the
        # others carry nothing. Marking each word is wrong by design, not by error
        # -- 177 of 466 French words in the curated sheets have no capital at all.
        #
        # And the word that keeps its mark keeps exactly one, the *last*. espeak
        # renders a hyphenated compound as a single IPA word and marks both halves
        # -- `sèche-linge` is `sˈɛʃlˈɛ̃ʒ`, `venez-vous` is `vənˈevˈu` -- and this
        # branch used to return before the one-primary-per-word pass below, so 26
        # rows carried two. Every reader saw it: two capitals for an English reader,
        # two acutes for a Spanish, Russian or Greek one, which is a spelling no
        # orthography has. The last rather than the first, because a phrasal accent
        # falls at the end of its group, which is where these compounds put it.
        head = ["".join(c for c in w if c not in STRESS_MARKS) for w in words[:-1]]
        tail = words[-1]
        last = tail.rfind("ˈ")
        if last >= 0:
            tail = tail[:last].replace("ˈ", "") + tail[last:]
        return " ".join(head + [tail])
    # espeak occasionally marks two primaries in one word. Keep the first.
    out = []
    for word in words:
        first = word.find("ˈ")
        if first >= 0:
            word = word[:first + 1] + word[first + 1:].replace("ˈ", "")
        out.append(word)
    return " ".join(out)


# ---------------------------------------------------------------- Greek stress
# espeak's Greek dictionary flags a closed class of function words as unstressable
# and gives them a *secondary* mark and no primary one at all: `είμαι` is `ˌime`,
# `έχετε` is `ˌeçetˌe`, `από` is `apˌo`. In connected speech that is defensible --
# they are clitic-like -- but a Greek word with no stress at all is not a possible
# Greek word: monotonic orthography accents every polysyllable, exactly once. So
# `Έχετε` printed with no capital for an English reader and no acute for a Russian
# one, on 8.5% of the words in the pack and specifically the most frequent ones.
#
# The position is recoverable, and not from espeak: it is in the *spelling*, which
# marks it unambiguously. Counting nuclei from the end of the Greek word gives the
# syllable, and Greek IPA has one vowel character per syllable -- no length marks,
# no phonemic diphthongs, glides written `j`/`w` -- so the same count lands on the
# right vowel in the transcription. The mark goes immediately before that vowel
# rather than before the onset, which is where espeak itself puts it (`θˈelo`,
# `apˈo`), so the column stays internally consistent.
EL_ACCENTED = "άέήίόύώΐΰ"
EL_VOWELS = "αεηιουω" + EL_ACCENTED + "ϊϋ"
# A vowel digraph is one nucleus. An accent on its *first* element breaks it
# (`ρολόι` is ro-LO-i), on its second does not (`είναι` is EE-neh), so only the
# unaccented-first forms are listed.
EL_DIGRAPHS = {a + b for a in "αεουηω" for b in "ιυίύ"} - {"ηι", "ωι", "ηί", "ωί"}


def el_nucleus_from_end(word):
    """How many nuclei follow the accented one, or None if the word has no accent."""
    low = word.lower()
    nuclei, i = [], 0
    while i < len(low):
        if low[i:i + 2] in EL_DIGRAPHS:
            nuclei.append(low[i:i + 2])
            i += 2
        elif low[i] in EL_VOWELS:
            nuclei.append(low[i])
            i += 1
        else:
            i += 1
    marked = [n for n, v in enumerate(nuclei) if any(c in EL_ACCENTED for c in v)]
    return len(nuclei) - 1 - marked[0] if marked else None


def el_stress(text, ipa):
    """Put back the primary stress espeak's function-word entries dropped.

    Word-aligned, and it declines to guess: if espeak returned a different number
    of words than the text has, or the vowel count cannot reach the syllable the
    spelling names, the transcription is left exactly as it came.
    """
    words, out = text.split(), []
    if len(words) != len(ipa.split()):
        return ipa
    for word, unit in zip(words, ipa.split()):
        k = el_nucleus_from_end(word)
        vowels = [n for n, c in enumerate(unit) if c in VOWELS]
        if "ˈ" in unit or k is None or len(vowels) <= k:
            out.append(unit)
            continue
        at = vowels[-1 - k]
        if at and unit[at - 1] == "ˌ":                 # replace, never stack
            unit, at = unit[:at - 1] + unit[at:], at - 1
        out.append(unit[:at] + "ˈ" + unit[at:])
    return " ".join(out)


# -------------------------------------------------------------------- geminates
# **A long consonant is two letters, not a letter and a length mark**, in every
# language here that writes gemination at all -- and espeak splits its own notation
# by manner rather than by phonology. Hungarian comes back with the stops and
# affricates as `Cː` (`kettő` kˈɛtːøː, `jobb` jˈobː, `meggy` mˈɛɟː) and the sonorants
# and fricatives as `CC` (`holló` hˈolloː, `össze` ˈøssɛ, `könnyű` kˈøɲɲyː); Italian
# is the same mixture, 158 rows of `Cː` beside 165 of `CC`. One phoneme, two
# spellings, and the corpus would carry both.
#
# `CC` is the form to keep, for two reasons that point the same way. Every reader's
# table maps a bare `ː` to nothing, so `Cː` silently *erases* a phonemic contrast for
# eighteen readers -- Hungarian `hal` fish against `hall` hears, Italian `fato`
# against `fatto` -- while `CC` survives as a coda plus an onset. And `syllabify`
# treats `Cː` as one unit between two vowels, which opens the next syllable: an
# English reader got `KEH-tur` for `kettő` where the doubled form gives `KET-tur`,
# and `ghè-ttee` for the Italian one where it gives `ghèt-tee`. Doubled is also the
# division both orthographies make themselves (`ket-tő`, `ott-hon`, `asz-szony`;
# `fat-to`).
#
# **Measured, and only where it measures.** Folding Italian raises the English
# reader's agreement with the curated Italian sheet from 7.3% to 8.3% exact and 7.9%
# to 9.3% loose. `ar`, `hi` and `tr` also carry `Cː` -- 56, 144 and 18 rows -- and
# folding them moves nothing at all (0.5%, 2.7%, 3.8%, unchanged to three figures),
# because their curated English respellings do not record gemination either. The
# length would still reach the other seventeen readers, so this is a live proposal
# rather than a closed question; it is left out because there is no evidence for it
# here and the four packs would all need re-rendering to find out.
#
# The affricates are captured whole so that `tsː` becomes `tsts` rather than `tss`,
# which `phonemesOf` would read as /t/ + /s/ + /s/.
GEMINATE = re.compile(r"(ts|tʃ|dz|dʒ|tɕ|ʈʂ|[pbtdkɡcɟqfvszʃʒçxhmnɲŋlrɾjʋ])ː")
# Punjabi joins for its addak and Gujarati for the same conjunct written the other
# way: see the geminate paragraph in REPAIR["pa"] and in REPAIR["gu"].
# Malayalam joins because its voice writes gemination **two ways, split by
# consonant**: `k`, `t` and `p` come back with a length mark (323 + 78 + 61 = 462
# cells -- ടിക്കറ്റ് `ʈˈikːəʈʈɨ`, വാക്ക് `vˈaːkːɨ`, പൈപ്പ് `pˈaɪpːɨ`) while the
# other thirteen consonants come back doubled (515 cells -- ഇല്ല `ˈillɐ`, അമ്മ
# `ˈɐmmɐ`, `ʈʈ`, `ɭɭ`, `ŋŋ`). One phenomenon, two notations, and the orthography
# writes both as two letters (ക്ക, ത്ത, പ്പ), so doubling the 462 is what makes the
# column internally consistent rather than a preference about respelling. The 1,255
# vowel+`ː` sequences are real length and `GEMINATE` does not match them.
# Finnish joins, and it is the strongest case in this set rather than another
# instance of it. The notation is split by manner exactly as Hungarian's and
# Italian's are -- over the finished pack 285 geminate stops come back with a length
# mark (`t` 188, `k` 80, `p` 17: `lˈukːo`, `hˈatːu`, `pˈaŋkːi`) and 381 other
# geminates come back doubled (`l` 173, `s` 104, `n` 55, `m` 33, `ŋ` 10, `r` 6:
# `kˈadulla`, `kˈamman`, `ˈespresso`) -- and Finnish writes both as two letters.
#
# What makes it the strongest case is that **half of Finnish consonant gradation is
# a length alternation**, so `Cː` does not merely erase a lexical contrast, it erases
# a grammatical one: hattu/hatun, lukko/lukon, pankki/pankin, kukka/kukan are
# nominative against genitive, and every reader whose table maps a bare `ː` to
# nothing would have printed the two identically. tuli/tulli, kuka/kukka and
# mato/matto are the lexical half. `syllabify` gives the second reason Hungarian's
# entry gives: `Cː` between two vowels is one unit and opens the next syllable, so
# `hattu` would divide ha-tu where Finnish divides hat-tu, which is also where
# Finnish hyphenates it.
GEMINATE_DOUBLES = {"hu", "it", "pa", "gu", "ml", "fi"}


# ------------------------------------------------------------- Hungarian stress
# Hungarian stress is on the **first syllable of every word**, without exception and
# without lexical contrast, so it does not have to be recovered from espeak at all --
# it is a property of the word's position, and the generator can simply write it.
#
# Which is as well, because espeak does not supply it. Even asked one word at a time
# it demotes some words to a secondary mark and no primary (`vagyok` is `vˌɑɟok`), and
# asked a phrase at a time it demotes most non-initial words. A word with no primary
# mark prints unmarked -- no capital for an English reader, no acute for a Spanish,
# Russian or Greek one -- and for the accented scripts an unmarked polysyllable is not
# a possible word.
#
# Marking every word slightly over-marks: Hungarian clitics -- the article `a`/`az`, a
# postposition after its noun, the verb after negative `nem` -- are prosodically weak.
# Monosyllables are filtered downstream by each reader's `stress_min_syllables`, which
# covers the articles; the rest is a prosodic nicety against a missing mark, and a
# missing mark is the worse error.
#
# Immediately before the vowel rather than before the onset, which is where espeak
# itself puts it (`kˈeːrɛm`, `ʃˈɛɡiːtʃːeːɡ`), so the column stays internally
# consistent with the other eighteen.
def hu_stress(ipa):
    out = []
    for word in ipa.split():
        bare = "".join(c for c in word if c not in STRESS_MARKS)
        at = next((i for i, c in enumerate(bare) if c in VOWELS), None)
        out.append(bare if at is None else f"{bare[:at]}ˈ{bare[at:]}")
    return " ".join(out)


# --------------------------------------------------------------- Finnish sandhi
# **Loppukahdennus, and it is folded out.** Finnish geminates the initial consonant
# of a word after certain preceding forms -- an e-stem, an allative in -lle, the
# imperative, the first infinitive -- so `ole hyvä` is said [ole hhyvæ] and `tänne
# pyörätuolilla` is said [tænne ppyørætuolilla]. Finnish spelling writes none of it,
# which is why it is called hidden gemination, and espeak writes it **on either side
# of the space with no principle**: 13 rows of the pack come back with the geminate
# on the following word (`ppˈyørætuolilla`, `ttˈætæ`, `kkˈestæː`) and 12 with the
# same consonant hung on the end of the *preceding* one (`ˈoleh hˈyvæ`, `tˈullam
# mˈukaːnne`, `runsaːstiv vˈerta`). One phenomenon, two notations -- which is the
# argument `GEMINATE_DOUBLES` already rests on -- and the second notation invents
# words Finnish does not have: `oleh`, `tullam`, `virhel`, `tilapäisestis`, printed
# beside a card that reads `Ole hyvä`.
#
# So it goes, on the rule this file already applies to Spanish's β/ð/ɣ and to Czech's
# voiceless ř: **the column is phonemic, and this has no phonemic status at all.** It
# is automatic, conditioned by the word before it, and unwritten.
#
# **What is *not* folded is the place assimilation beside it**, and the distinction is
# the reason rather than an inconsistency: `en puhu` comes back `ˈem pˈuhu` and `onko`
# comes back `ˈoŋko`, which substitute one consonant every reader table can spell for
# another, exactly as Czech's `pod stromem` -> `pˈotstromem` and Croatian's `vas
# zovite` -> `vˈaz zˈovite` do. Gemination *adds a segment*, and in half the cases it
# adds it to the wrong word.
#
# Word-aligned, and it declines to guess: a chunk espeak returned with a different
# number of words -- a digit read out, an acronym spelled out -- is left alone. The
# condition is orthographic and cannot misfire on a real geminate, because it only
# fires where the *preceding written word ends in a vowel*, and Finnish writes no
# word-initial geminate and no vowel-final word that ends in a consonant sound.
FI_VOWEL_LETTERS = "aeiouyäöå"


def fi_sandhi(text, ipa):
    words, units = text.split(), ipa.split()
    if len(words) != len(units):
        return ipa
    units = list(units)
    for i, word in enumerate(words):
        if word[-1].lower() not in FI_VOWEL_LETTERS:
            continue
        # The geminating consonant written on the end of this word.
        if units[i] and units[i][-1] not in VOWELS and units[i][-1] != "ː":
            units[i] = units[i][:-1]
        # Or as length, or a doubled letter, on the next word's initial consonant.
        if i + 1 < len(units):
            nxt = units[i + 1]
            at = 1 if nxt[:1] in ("ˈ", "ˌ") else 0
            if len(nxt) > at + 1 and nxt[at] not in VOWELS \
                    and nxt[at + 1] in ("ː", nxt[at]):
                units[i + 1] = nxt[:at + 1] + nxt[at + 2:]
    return " ".join(units)


# --------------------------------------------------------------- Finnish stress
# Finnish primary stress is on the first syllable of every word, without exception,
# and espeak already applies that rule -- it fires on words invented for the probe
# (`kelpolattinen`, `glaakkoteemus`), which is what shows it is a rule and not a
# lookup. So unlike Hungarian's, this stress does not have to be written from
# scratch, and unlike Croatian's it does not have to be argued about.
#
# What has to be repaired is the Greek function-word case, and only that. espeak's
# Finnish dictionary demotes a closed class of high-frequency words to a secondary
# mark with no primary, or to no mark at all: `minä` is `mˌinæ`, `tämä` `tˌæmæ`,
# `olen` `ˌolen`, `tässä` `tˌæssæ`, `en` nothing. In connected speech that is
# defensible -- they are prosodically weak -- but the card prints a headword, and a
# word with no primary mark prints unmarked: no capital for an English reader, no
# acute for a Spanish, Russian or Greek one. 155 of the pack's 1,947 polysyllabic
# tokens, 8.0%, and they are the pronouns and the copula.
#
# Immediately before the vowel rather than before the onset, which is where espeak
# itself puts it (`kˈiːtos`, `hˈætæ`), so the column stays internally consistent.
# A word that already has a primary is left exactly as it came: `apply_stress`
# downstream keeps one primary per word, so this only ever adds the missing one.
def fi_stress(ipa):
    out = []
    for word in ipa.split():
        at = next((i for i, c in enumerate(word) if c in VOWELS), None)
        if at is None or "ˈ" in word:
            out.append(word)
            continue
        # Replace a secondary mark on that vowel rather than stacking a second one.
        if at and word[at - 1] in STRESS_MARKS:
            word, at = word[:at - 1] + word[at:], at - 1
        out.append(word[:at] + "ˈ" + word[at:])
    return " ".join(out)


# ------------------------------------------------------------- Croatian stress
# **Croatian stress is lexical, and espeak's is the first syllable.** Measured the
# way `STRESS["kn"]` measures it, and the number is nearly as blunt: over the
# finished pack's 1,016 distinct polysyllables the primary mark lands on the first
# syllable **1,015 times** (the one exception, `ili`, gets a secondary mark and no
# primary at all, which is the Greek function-word case). So this voice is applying
# a rule rather than looking anything up, and Croatian's stress is not derivable --
# ljekarna is lje-KAR-na, putovnica is pu-TOV-ni-ca, policija is po-LI-ci-ja, and
# nothing in the spelling says which.
#
# But unlike Kannada's, half of that blind rule is **right by rule rather than by
# luck**, which is why the mark is not simply dropped. Standard Croatian does not
# accent the final syllable of a polysyllable at all -- the falling accents occur
# only word-initially and the rising ones only on a non-final syllable, which is the
# same statement twice -- so a **two-syllable** word is stressed on its first
# syllable, always. A monosyllable is trivially right too. So the mark is kept at up
# to two syllables and dropped above that, and the split is not arbitrary: every
# mark this column prints is correct, and the words that carry none are exactly the
# ones where espeak was guessing.
#
# What that buys, counted on the finished column: 1,274 of its 2,453 word tokens
# carry a mark and every one of them is right by rule, and 1,179 (48%) print
# unmarked -- against dropping the mark entirely, which is what Tamil, Telugu,
# Punjabi, Gujarati and Kannada all do. Croatian vowels do not reduce, so an unmarked
# polysyllable is fully intelligible -- the argument those five packs make -- and a
# wrong mark here would be a capital for an English reader and an acute for a
# Spanish, Russian or Greek one on a syllable the language contrasts.
#
# The stated exception is loanwords: Croatian dictionaries record final stress on
# some (`recept`), and this rule marks them initially. It fires on disyllables only,
# so the cost is bounded by that class and does not reach the long words where the
# guessing would have been worst.
#
# The secondary marks go unconditionally, all 450 of them. No description of
# Croatian gives it a secondary stress, and they come out of the same blind rule the
# primary does -- `ˈanafˌilaktˌitʃki` for anafilaktički, which has one accent.
#
# **A syllabic r or l is a nucleus, and counting it is what makes the rule honest.**
# Croatian has syllabic liquids (vrh, prst, srce, grlo, četvrtak) and this column
# writes them as a plain `r` or `l`, so counting vowels alone reads `ɡrlˈo` as a
# *mono*syllable and keeps a mark that sits on its second syllable -- where Croatian
# says GR-lo. 20 word tokens over 15 distinct words are in that class and all 20 are
# wrong, five of them on medical rows (Boli me trbuh, Boli me grlo, Vrti mi se,
# Šećer u krvi, Moja krvna grupa). Counting them also promotes `četvrtak` from two
# nuclei to three, which drops a mark that was wrong for the same reason: the word is
# če-TVR-tak.
#
# So the surviving rule is one sentence with two halves, and both are provable rather
# than probable: a mark **not** on the first nucleus of a polysyllable is *wrong*,
# because standard Croatian does not accent a final syllable at all; and a mark on
# the first nucleus of a word of three or more syllables is a *guess*, because that
# is where this voice puts it unconditionally. Both go. What is left carries a mark
# only where it is right by rule.
def hr_stress(ipa):
    out = []
    for word in ipa.split():
        word = word.replace("ˌ", "")
        bare = word.replace("ˈ", "")
        nuclei = [i for i, c in enumerate(bare)
                  if (c in VOWELS and (i == 0 or bare[i - 1] not in VOWELS))
                  or (c in "rl" and (i == 0 or bare[i - 1] not in VOWELS)
                      and (i + 1 == len(bare) or bare[i + 1] not in VOWELS))]
        # The mark sits immediately before its nucleus, so removing it shifts that
        # nucleus to the mark's own index -- which is how a position in `word` is
        # compared with a position in `bare`.
        initial = "ˈ" not in word or len(nuclei) < 2 or word.index("ˈ") == nuclei[0]
        out.append(word if len(nuclei) <= 2 and initial else word.replace("ˈ", ""))
    return " ".join(out)


# ------------------------------------------------------- Telugu final anusvara
# **Word-final ం is [m], and this voice writes it `n`.** It is the one thing about
# Telugu that the letters do not say and that a string fold cannot fix: 112 of the
# pack's 1,098 distinct words end in the anusvara and all 112 come back with a final
# `n`, while 28 words end in న్ + virama and come back with a final `n` correctly --
# ఫోన్, ఇన్సులిన్, ఆస్పిరిన్, జూన్, the loanwords. So the repair needs the source
# spelling, which is exactly what `text` is here for; `REPAIR` sees only the output
# and could not tell the two classes apart.
#
# Word-aligned and it declines to guess, which is `el_stress`'s contract above: if
# espeak returned a different number of words than the text has, the transcription is
# left exactly as it came rather than shifted by one.
#
# The claim itself is the standard description -- Krishnamurti and Gwynn's *A Grammar
# of Modern Telugu* gives the word-final anusvara as [m], and every romanisation
# writes it so (namaskāram, bhōjanam, prayāṇam). The medial cases are in `REPAIR`
# above, where a fold is enough because the following consonant is in the output.
def te_anusvara(text, ipa):
    words, out = text.split(), []
    if len(words) != len(ipa.split()):
        return ipa
    for word, unit in zip(words, ipa.split()):
        out.append(unit[:-1] + "m" if word.endswith("\u0c02") and unit.endswith("n")
                   else unit)
    return " ".join(out)


# Punjabi's two tones, which are what its five written voiced aspirates actually
# are. Word-initially espeak already does the job and writes the low tone as `+`
# (folded to `˩` in REPAIR); the two things it does not do are here.
#
# **The high tone, from a non-initial ਘ ਝ ਢ ਧ ਭ.** espeak leaves those as voiced
# aspirates -- ਦੁੱਧ `dˈʊdʰ`, ਲਾਭ `lˈabʰ`, ਸਿੱਧਾ `sˈɪdʰa`, ਖੰਘ `kʰˈʌnɡʰ`, 27 words of
# the pack -- where modern Punjabi has a plain voiced stop and a high tone on the
# *preceding* vowel: [dʊ́d], [lɑ́b], [sɪ́da], [kʰə́ŋɡ]. The voice applies the same
# merger word-initially and not here, which is what makes this an omission rather
# than a transcription choice.
#
# **The high tone from ਹ outside an onset**, which needs the source text and is why
# this function takes it. Punjabi's subjoined ਹ (pairī̃ hāhā, `੍ਹ`) is not
# pronounced: it marks tone. espeak writes it as an [h] -- ਪੜ੍ਹ `pˈʌr.h`, ਕੱਲ੍ਹ
# `kˈʌllh`, ਥੋੜ੍ਹਾ `tʰˈor.ha`, ਉਨ੍ਹਾਂ `ˈʊnhã`, 18 words -- and word-final ਹ after a
# vowel is the same phenomenon (ਮੀਂਹ `mˈĩh`, ਬਾਂਹ `bˈãh`, both [mĩ́ː] and [bã́ː]).
# **The output alone cannot tell those from a real [ɦ]**: ਉਨ੍ਹਾਂ's h sits between a
# consonant and a vowel exactly as ਨਹੀਂ's does, and ਨਹੀਂ's is pronounced. So the
# test is on the Gurmukhi: `੍ਹ` in the word, or the word ending in `ਹ`. Contract
# borrowed from `el_stress` and `te_anusvara` -- word-aligned, and if espeak
# returned a different number of words than the text has, the transcription is
# returned exactly as it came rather than shifted by one.
#
# The tone bar goes immediately after the vowel, which is where espeak's own `+`
# goes and where `syllabify` in core/respell.js wants it: `VOWEL_TAIL` binds a Chao
# letter to the nucleus and `isTone` walks back past a coda consonant to find one.
PA_ASPIRATE_TONE = re.compile(r"([" + "".join(VOWELS) + r"]\u0303?)([mnɳŋɲlɾɽ]?)([bdɖɡɟ])ʰ")
PA_ONSETLESS_H = re.compile(r"([" + "".join(VOWELS) + r"]\u0303?)([mnɳŋɲlɾɽ]*)h")


# The homorganic nasal, which is the other thing this voice is inconsistent about.
# Gurmukhi's tippi ੰ and bindi ਂ are one sign for two things: a **nasal consonant**
# before a stop (ਪੰਜ [pəndʒ], ਘੰਟੇ [kò.ɳʈe], ਕਿੰਨਾ [kɪnna]) and **vowel
# nasalisation** elsewhere (ਹਾਂ [hã], ਮੈਂ [mɛ̃], ਨਹੀਂ [nəɦĩ]). espeak writes the
# consonant on some words (ਪੰਜ `pˈʌnɟ`, ਖੰਘ `kʰˈʌnɡʰ`, ਧੰਨਵਾਦ `tˌə+nnəvˈad`) and a
# nasal vowel on others with the identical structure (ਅੰਦਰ `ˈʌ̃dəɾ`, ਬੈਂਕ `bˈɛ̃k`,
# ਮਿੰਟ `mˈɪ̃ʈ`) -- 67 places against 71 where the nasal vowel is correct because
# nothing follows it.
#
# Fixed in the direction the voice itself uses elsewhere, which also removes the one
# real cost the nasal vowels would have carried: `ə̃` and `ʌ̃` have a rule in **none**
# of the 33 reader tables, `ɪ̃` in 5 and `ʊ̃` in 10, so 67 rows would have relied on
# `̃` mapping to nothing and quietly lost their nasal -- the shape of the Hindi `dʰ`
# bug. What survives is the word-final and pre-fricative nasal vowel, which is
# correct Punjabi and which uses only `ã ẽ ĩ õ ũ ɛ̃ ɔ̃` -- the set `hi` and `bn`
# already put in front of every table.
#
# Before a fricative or /h/ the nasal vowel is kept, because that is what Punjabi
# has: ਬਾਂਹ [bã́ː], ਐਂਬੂਲੈਂਸ, ਕੌਂਸਲਖ਼ਾਨਾ. Telugu's eight `REPAIR` folds do the same job
# from the other side, as plain string substitutions; a regex is used here because
# the nasal vowel rather than the nasal consonant is what has to be matched.
PA_HOMORGANIC = {"k": "ŋ", "ɡ": "ŋ", "c": "ɲ", "ɟ": "ɲ", "ʈ": "ɳ", "ɖ": "ɳ",
                 "t": "n", "d": "n", "p": "m", "b": "m", "m": "m", "n": "n", "l": "n"}
# The tone bar can sit **between** the tilde and the stop, because espeak writes
# its own `+` there: ਧੁੰਦ comes back `tˈʊ̃+d`, so after the fold the string is
# `tʊ̃˩d`. Missed on the first pass, and it was the Korean reader that found it --
# `respell_check ko pa` printed `ᄃ드` for that one row, a bare choseong with no
# vowel, which is the uncomposed-jamo defect `tests/respell.test.mjs` guards. The
# tone stays on the vowel, where `syllabify` wants it, and the nasal goes after it.
PA_NASAL = re.compile(r"([" + "".join(VOWELS) + r"])\u0303([˥˩]?)(["
                      + "".join(PA_HOMORGANIC) + r"])")


def pa_nasal(ipa):
    return PA_NASAL.sub(
        lambda m: m.group(1) + m.group(2) + PA_HOMORGANIC[m.group(3)] + m.group(3), ipa)


def pa_tone(text, ipa):
    ipa = PA_ASPIRATE_TONE.sub("\\1˥\\2\\3", ipa)
    words = text.split()
    units = ipa.split()
    if len(words) != len(units):
        return ipa
    out = []
    for word, unit in zip(words, units):
        if "\u0a4d\u0a39" in word or word.endswith("\u0a39"):
            unit = PA_ONSETLESS_H.sub("\\1˥\\2", unit)
        out.append(unit)
    return " ".join(out)


# **ଡ଼ comes back with an inherent vowel the following matra should have deleted.**
# The voice writes ଡ଼ as `r.` and then, unconditionally, `ɔ` -- so ପାଡ଼ା is
# `pˈar.ɔˌa` where the word is [paɽa], ଓଡ଼ିଶା is `ˈor.ɔˌisa` where it is [oɽisa],
# and ଗାଡ଼ି is `ɡˈar.ɔˌi`. Probed over ଡ଼ under every matra and bare: the `ɔ` is
# there every time, and it is *correct* exactly when nothing follows, because then
# it is the inherent vowel Odia really does pronounce (ପାଡ଼ is [paɽɔ]). So the
# repair is conditional rather than a blanket substitution, and the stress mark
# sits between the two -- `r.ɔˌa` -- which is why it is a regex and not a pair in
# `REPAIR`. 50 of the pack's 922 cells reach it.
# The stress mark lands on either side of the inherent vowel depending on which
# syllable carries it -- ଗାଡ଼ି is `ɡˈar.ɔˌi` and ଚମଡ଼ା is `tʃˈɔmɔr.ˌɔa` -- so both
# positions are optional and both are kept, because dropping a secondary stress
# would move the prominence rather than the vowel.
OR_NUKTA_VOWEL = re.compile("r\\.([ˈˌ]?)ɔ([ˈˌ]?)(?=[" + "".join(VOWELS) + "])")


def or_nukta(ipa):
    """ଡ଼ as [ɽ], with the spurious inherent vowel dropped. See `OR_NUKTA_VOWEL`."""
    return OR_NUKTA_VOWEL.sub("ɽ\\1\\2", ipa).replace("r.", "ɽ").replace(".", "")


# **Four Odia contrasts this voice collapses, and the spelling has all four.**
# ଟ comes back as `t`, the same as ତ, so the retroflex/dental contrast is gone from
# the voiceless unaspirated stop -- and ଟ is not marginal, it is in ଟଙ୍କା, ଟିକେଟ and
# ଗୋଟିଏ. ଘ loses its aspiration and comes back as plain `ɡ`. ଣ and ଞ both come back
# as `n`. None of the four is recoverable from the IPA, and all four are written in
# the orthography, so they are recovered from it -- which is `pa_tone`'s and
# `te_anusvara`'s device: align words to units, refuse if the counts differ, and
# condition on the text.
#
# **Conditioned on the word containing no rival letter**, because two letters
# collapsing to one symbol means the symbol cannot be assigned back when both are
# present. Measured over the pack's 2,412 word tokens with an `ipa`: ଟ is
# recoverable in 187 of 195 tokens, ଘ in 10 of 10, ଣ in 88 of 110 and ଞ in 3 of 7,
# so 288 of 322 are repaired and the 34 that are not are left as the voice wrote
# them rather than guessed at. See `GRADE["or"]`.
OR_RECOVER = [("ଟ", "ତଥ", "t(?![ʰʃ])", "ʈ"),
              ("ଘ", "ଗ", "ɡ(?!ʰ)", "ɡʰ"),
              ("ଣ", "ନଞଙ", "n", "ɳ"),
              ("ଞ", "ନଣଙ", "n", "ɲ")]


def or_letters(text, ipa):
    """The four contrasts espeak's Odia voice drops, put back from the spelling.

    The `t` pattern excludes `tʰ` and `tʃ`: ଥ and ଚ are the other two letters whose
    reading starts with `t`, and a word holding ଟ and ଚ together would otherwise
    have its ଚ turned retroflex. See `OR_RECOVER`.
    """
    words, units = text.split(), ipa.split()
    if len(words) != len(units):
        return ipa
    out = []
    for word, unit in zip(words, units):
        for letter, rivals, pattern, repl in OR_RECOVER:
            if letter in word and not any(r in word for r in rivals):
                unit = re.sub(pattern, repl, unit)
        out.append(unit)
    return " ".join(out)


def normalise(ipa, code, text=""):
    for old, new in REPAIR.get(code, []):
        ipa = ipa.replace(old, new)
    for old, new in FOLD:
        ipa = ipa.replace(old, new)
    if code == "vi":
        ipa = " ".join(vi_tone(t) for t in ipa.split())
    if code == "el":
        ipa = el_stress(text, ipa)
    if code == "te":
        ipa = te_anusvara(text, ipa)
    if code == "or":
        # `or_nukta` first: it removes the `.` that would otherwise sit inside a
        # word and make `or_letters`' word split disagree with the text's.
        ipa = or_letters(text, or_nukta(ipa))
    if code == "pa":
        # Nasal first: `pa_tone` inserts a tone bar between the vowel and its coda,
        # which would then sit between the tilde and the stop `pa_nasal` matches on.
        ipa = pa_tone(text, pa_nasal(ipa))
    if code == "fi":
        # Before the geminate fold, which would otherwise double the consonant this
        # takes out, and before `fi_stress`, which counts vowels.
        ipa = fi_stress(fi_sandhi(text, ipa))
    if code in GEMINATE_DOUBLES:
        ipa = GEMINATE.sub(r"\1\1", ipa)
    if code == "hu":
        ipa = hu_stress(ipa)
    if code == "hr":
        ipa = hr_stress(ipa)
    return apply_stress(ipa, STRESS.get(code, "keep"))


# ------------------------------------------- Hebrew romanisation -> IPA
# Hebrew has **no espeak voice in this build** -- `EspeakBackend.supported_languages()`
# lists 109 and none of them is Hebrew -- so it is the `th`/`ja`/`ko`/`zh-Hans` case
# and, specifically, the romanised one: the route reads a column a human wrote.
#
# That column is `romanization_bgn`, the BGN/PCGN 2018 agreement, which is the
# Academy of the Hebrew Language's 2006 and 2011 systems tabulated for names. Read
# in this direction it is very nearly a phonemic notation for Modern Israeli
# Hebrew, and the three places it is not are the pack's three named departures:
# an acute marks non-final stress (BGN marks none, and Hebrew stress is lexical and
# unwritten in both orthographies), `ey` writes the [ej] diphthong where BGN writes
# `e`, and a strong dagesh is not doubled, because Modern Hebrew has no geminate to
# double and `bevaqqasha` would have to be undone here anyway.
#
# **Why the romanisation and not the pointed column**, which is the pack's own
# native orthography and would be the more faithful thing to read: `language_name_ipa`
# feeds a locale in `ROMANISED` its `romanization` cell out of
# `data/registry/language-names.csv`, and that column prints. Pointing it would put
# a pointed string in the romanisation column of every language-slot row. One input
# per language beats two, and the pointed column is authored from the same string.
#
# Three merges are correct rather than lossy, and all three are Modern Israeli
# Hebrew rather than the standard's graphemics: `ẖ` (ח) and `kh` (כ) are both /x/,
# `q` (ק) and `k` (כּ) are both /k/, and `t` covers ת and ט alike.
HE = {
    "kh": "x", "sh": "ʃ", "ts": "ts", "ey": "ej", "ay": "aj", "oy": "oj",
    "b": "b", "v": "v", "g": "ɡ", "d": "d", "h": "h", "z": "z", "t": "t",
    "y": "j", "k": "k", "l": "l", "m": "m", "n": "n", "s": "s", "p": "p",
    "f": "f", "q": "k", "r": "ʁ", "ẖ": "x", "ǧ": "dʒ", "ž": "ʒ", "č": "tʃ",
    "a": "a", "e": "e", "i": "i", "o": "o", "u": "u",
}
# **א and ע are not in that table and do not need to be.** BGN writes them `’` and
# `‘`, and `clean` takes both out before any route sees a chunk -- they are Unicode
# Pi/Pf, not letters -- so what reaches here is the hiatus: `hake’ev` arrives as
# `hakeev` and transcribes /hakeev/, `‘ivrit` as /ivʁit/, `shavua‘` as /ʃavua/.
# That is the right answer rather than a lucky one: both letters are silent in
# Modern Israeli Hebrew, and `syllabify` reads two adjacent vowels as two
# syllables, which is what a reader needs to be told. Anything else in this column
# is carried out and refused by `check_alphabet` rather than guessed at.
# The five acute vowels the stress departure adds, and what they stand for.
HE_STRESSED = {"á": "a", "é": "e", "í": "i", "ó": "o", "ú": "u"}
# The diphthongs are nuclei too. Unmarked stress is final (the Academy of the Hebrew
# Language, "מלעיל ומלרע": most words are milra, monosyllables included), and a final
# syllable can be a diphthong -- Pealim stresses `lifnei`, `acharei`, `matay` on it --
# so without these three `lifney` came out `lˈifnej`, `matay` `mˈataj`, and `eyn` bare.
HE_VOWELS = set("aeiou") | set(HE_STRESSED) | {"ey", "ay", "oy"}


def he_to_ipa(word):
    """One BGN-romanised Hebrew word, with the stress written on its nucleus.

    Final stress is Hebrew's default and is unmarked in the romanisation, so the
    mark goes on the last nucleus unless an acute says otherwise. Immediately
    *before* the nucleus rather than before its onset, which is where `syllabify`
    in core/respell.js reads it from and where every other route here puts it.

    The three digraphs can in principle span two letters -- `ts` from ת+ס, `sh`
    from ס+ה, `kh` from כ+ה -- and over this corpus they never do ambiguously:
    the only two rows where a digraph spans a letter boundary are `lehatshir` and
    `hatsharat`, where `ts` wins at its own position and leaves the `h` to be read
    on its own, which is the right answer.
    """
    out, marks, i = [], [], 0
    while i < len(word):
        if word[i] == "-":
            # Hebrew's hyphen joins a one-letter clitic to what follows it -- `ba-Wi-Fi`,
            # `čeq-in` -- and is not a sound. `clean` keeps it because it is
            # load-bearing for French elision and Pinyin, so it is dropped here, as
            # the Klingon route drops its suffix boundary.
            i += 1
            continue
        letter = longest(HE, word, i)
        if letter:
            out.append(HE[letter])
            marks.append(letter in HE_VOWELS)
            i += len(letter)
            continue
        if word[i] in HE_STRESSED:
            out.append(HE[HE_STRESSED[word[i]]])
            marks.append("stress")
            i += 1
            continue
        out.append(word[i])                       # carried out, so a gate names it
        marks.append(False)
        i += 1
    at = next((n for n, m in enumerate(marks) if m == "stress"), None)
    if at is None:
        at = next((n for n in range(len(marks) - 1, -1, -1) if marks[n] is True), None)
    if at is not None:
        out.insert(at, "ˈ")
    return "".join(out)


# ------------------------------------------- Arabic romanisation -> IPA
# The column is `romanization_ala-lc`, the Library of Congress Arabic Romanization
# Table (2012), and read in reverse it writes every consonant, every vowel and every
# length the unvowelled script leaves out. Five things a speaker says are still not
# written in it, and the route adds them; the rule numbers are the table's:
#
#   the article's l assimilates to a sun letter, which rule 17(c) writes as l
#     regardless: al-shams is /ʔaʃʃams/;
#   the article's vowel is elided after a prefix or after a word ending in a vowel,
#     and a long vowel before it shortens (rule 19): bi-al-qurb is /bilqurb/, fī
#     al-bayt is /fil bajt/ -- the l going with the word whose syllable it closes;
#   no syllable begins with a vowel, so a vowel-initial word or stem takes the
#     glottal stop rule 8(a) leaves unwritten -- except a stem with hamzat al-waṣl
#     after the article, which the table cannot tell apart (`AR_WASL`);
#   tāʾ marbūṭah in pause is /a/, which rule 7(a) writes h, the way it writes a real
#     final h (`AR_FINAL_H`);
#   and stress, which `ala_lc_stress` derives.
#
# Case and verb endings are read as written, so the column is pausal wherever its
# author wrote pausal. The values keep the notation the column already had for the
# sounds espeak got right -- `ħ ʕ ʔ x ɣ q ʃ dʒ`, emphatics with ˤ, length as ː -- so
# no reader table needs a new rule.
ALA_LC = {
    "th": "θ", "dh": "ð", "kh": "x", "sh": "ʃ", "gh": "ɣ",
    "b": "b", "t": "t", "j": "dʒ", "ḥ": "ħ", "d": "d", "r": "r", "z": "z", "s": "s",
    "ṣ": "sˤ", "ḍ": "dˤ", "ṭ": "tˤ", "ẓ": "ðˤ", "ʿ": "ʕ", "f": "f", "q": "q", "k": "k",
    "l": "l", "m": "m", "n": "n", "h": "h", "w": "w", "y": "j", "ʾ": "ʔ",
    "a": "a", "i": "i", "u": "u", "ā": "aː", "á": "aː", "ī": "iː", "ū": "uː",
    # Rule 11(b)(1): the nisbah's doubled y is written īy, so al-ʿarabīyah is /ijja/.
    "īy": "ijj",
}
AR_SUN = {"t", "θ", "d", "ð", "r", "z", "s", "ʃ", "sˤ", "dˤ", "tˤ", "ðˤ", "l", "n"}
AR_SHORT = {"aː": "a", "iː": "i", "uː": "u"}
# One sound: a vowel with its length, a consonant with its ˤ, or dʒ.
AR_SOUND = re.compile(r"[aiu]ː?|dʒ|.ˤ?")
# The column's two words whose final h is ه rather than tāʾ marbūṭah, found by
# reading every -ah against the script: بعده and المتنزه.
AR_FINAL_H = {"baʿdah", "mutanazzah"}
# The column's stems written الا after the article, hamzat al-waṣl, where الإ and الأ
# are a hamzah said as /ʔ/: al-ism is /ʔalism/ but al-isʿāf is /ʔalʔisʕaːf/.
AR_WASL = {"ism", "ithnayn", "iltiqāʾ", "intiẓār", "inḥidār", "irtifāʿ", "istikhdām",
           "istiqbāl", "istiʿlāmāt", "istiwāʾīyah", "ittiṣāl", "iḥtifāẓ"}
ARABIC_SCRIPT = re.compile("[\u0600-\u06ff]")


def ala_lc_sounds(part):
    """One hyphen-delimited part of an ALA-LC word, as a list of IPA sounds."""
    out, i = [], 0
    while i < len(part):
        if part[i] == "ʹ":                        # rule 21(a): s and h, not sh
            i += 1
            continue
        letter = longest(ALA_LC, part, i)
        if not letter:
            return out + [part[i:]]               # carried out, so a gate names it
        out += AR_SOUND.findall(ALA_LC[letter])
        i += len(letter)
    return out


def ala_lc_to_ipa(chunk):
    """A run of ALA-LC words, with the article's sandhi across them and a stress on
    every word."""
    words = []                                    # (sounds, where the stem starts)
    for word in unicodedata.normalize("NFC", chunk).split():
        letters = word.split("-")
        if letters[0] == "lil":                   # rule 17(b): li- fused with the article
            letters[:1] = ["li", "al"]
        wasl = [n and letter in AR_WASL for n, letter in enumerate(letters)]
        if letters[-1].endswith("ah") and letters[-1] not in AR_FINAL_H:
            letters[-1] = letters[-1][:-1]        # tāʾ marbūṭah in pause
        parts = [ala_lc_sounds(p) for p in letters]
        for n, part in enumerate(parts):
            if part and part[0][0] in "aiu" and not wasl[n]:
                part.insert(0, "ʔ")
        for n, (part, stem) in enumerate(zip(parts, parts[1:])):
            if letters[n] != "al":
                continue
            if stem[0] in AR_SUN:
                part[-1] = stem[0]
            before = parts[n - 1] if n else (words[-1][0] if words else None)
            if before and before[-1][0] in "aiu":
                del part[:2]                      # the article's /ʔa/
                before[-1] = AR_SHORT.get(before[-1], before[-1])
                if not n and stem[0][0] not in "aiu":
                    before.append(part.pop())     # it closes the word before's syllable
        sounds = [s for part in parts for s in part]
        words.append((sounds, len(sounds) - len(parts[-1])))
    return " ".join(ala_lc_stress(sounds, stem) for sounds, stem in words)


def ala_lc_stress(sounds, stem):
    """`sounds` joined, with the stress mark before the nucleus of the stressed
    syllable -- which is where `syllabify` in core/respell.js reads it from.

    The rule is Halpern's (*Word Stress and Vowel Neutralization in Modern Standard
    Arabic*, CJK Dictionary Institute, 2009, §4), which en.wikipedia "Standard Arabic
    phonology" rev 1369813777 adapts under "Word stress": prefixes and the article are
    not counted (§5.2: bi-kam, la-qad); a superheavy final syllable is stressed;
    otherwise a word of two syllables stresses the first, and a longer one its penult
    if that is heavy and its antepenult if it is light. A syllable is light (CV), heavy
    (CVV, CVC) or superheavy (CVVC, CVCC), and every Arabic syllable has exactly one
    onset, so a nucleus's weight is its length plus all but the last of the consonants
    after it. Halpern's one exception, li- or bi- before a pronoun (lahu), does not
    arise: the column writes those as one word.
    """
    nuclei = [n for n, s in enumerate(sounds) if n >= stem and s[0] in "aiu"]
    if not nuclei:
        return "".join(sounds)
    ends = [n - 1 for n in nuclei[1:]] + [len(sounds)]
    weight = [len(sounds[n]) + end - n - 1 for n, end in zip(nuclei, ends)]
    if len(nuclei) == 1 or weight[-1] > 2:
        at = nuclei[-1]
    elif len(nuclei) == 2 or weight[-2] > 1:
        at = nuclei[-2]
    else:
        at = nuclei[-3]
    return "".join(sounds[:at] + ["ˈ"] + sounds[at:])


# ------------------------------------- Amharic romanisation -> IPA
# Amharic has an espeak voice in this build -- `am_dict` and `lang/sem/am` are both
# in the 1.50 tree -- and it is **not used**, which is the one place this pack
# departs from every Indic and Semitic neighbour. Five defects, probed over ninety
# real words before the decision rather than after:
#
#   ejectives come back as a backtick (ጤና `t`ena`, ቀይ `k`əj`, ጳጳስ `p`ap`as`);
#   ጸ loses its ejection entirely (ጸሎት `tsˈəlot`, where the letter is /sʼ/);
#   ህ is read `x` or `ç` in a coda (እባክህ `ʔˈɨβakɨx`, እዚህ `ʔˈɨziç`) and Amharic has
#     neither sound;
#   a spurious `ɨ` after most sixth-order consonants -- ስንት `sˈɨnɨt` for [sɨnt],
#     ገንዘብ `ɡˈənɨzəb` for [ɡənzəb], እንደምን `ʔˈɨnɨdəmɨn` for [ɨndəmɨn];
#   and **no gemination at all**: zero length marks over the whole probe.
#
# The first three are folds. The fourth is not: the correct rule is a
# syllable-structure rule -- Amharic syllables are (C)V(C), so /ɨ/ appears where a
# cluster would otherwise be illegal -- and repairing espeak's output means
# resyllabifying it, at which point the G2P has been written. And the fifth cannot be
# repaired from anything, because the information is in neither the letters nor the
# voice: gemination is phonemic (አለ is *ala* "he said" and *alla* "there is", one
# spelling) and the fidal does not write it. So the route reads a column a human
# wrote, the way Hebrew, Japanese, Korean and Mandarin do.
#
# That column is `romanization_bgn`: **BGN/PCGN 1967 for Amharic**, the table the UK
# and US geographic-names boards publish jointly, re-checked for validity in
# September 2022. It says of itself that "the Roman letters and letter combinations
# shown as equivalents to the Amharic characters reflect modern Amharic
# pronunciation", and read in this direction it is very nearly a phonemic notation:
# all seven vowels are distinguished, and the two pairs that matter are the ones a
# reader will misread -- `ī` is /i/ against `i` for /ɨ/, and `ē` is /e/ against `e`
# for /ə/, so the macron marks *quality* here and not length.
#
# Three named departures and nothing else:
#   1. a geminate consonant is written twice, which BGN marks nowhere. For a digraph
#      the *first character* doubles -- `nny` /ɲː/, `ssh` /ʃː/, `kkʼ` /kʼː/, `ttsʼ`
#      /sʼː/ -- which is unambiguous because the consonants are tried longest first,
#      and the only two sequences it cannot tell apart, a real /n/+/ɲ/ and a real
#      /s/+/ʃ/, occur in no row of the pack.
#   2. the sixth-order `i` is written only where the vowel is pronounced, which is
#      the standard's own Note 1 taken up rather than departed from.
#   3. the two apostrophes are the **modifier letters** U+02BC and U+02BD rather than
#      the quotation marks U+2019 and U+2018 that Note 6 pins. That one is forced:
#      `clean` keeps Unicode categories L, M and N and deletes the rest, so a Pf
#      apostrophe is thrown away before any route sees the chunk -- Persian's U+200C
#      bug in a new place, and it would have merged ቀ into ከ, ጠ into ተ, ጨ into ቸ, ጰ
#      into ፐ and ጸ into ሰ on 504 cells with nothing downstream able to notice. The
#      corpus's other BGN column already does this: `ru`'s uses U+02BC on 275 cells.
#
# The values are the inventory of Hayward & Hayward's illustration of Amharic in the
# *Handbook of the IPA* -- /p b t d k ɡ kʼ tʼ pʼ tʃ dʒ tʃʼ f v s z ʃ ʒ sʼ h m n ɲ l
# r w j ʔ/ over /ə u i a e ɨ o/. Three mergers in it are the modern language rather
# than approximations and the BGN table records all three itself: ሀ ሐ ኀ ኸ are all
# /h/, ሰ and ሠ are both /s/, ጸ and ፀ are both /sʼ/, and አ and ዐ are both /ʔ/.
#
# **Labialisation is written `w` and not `ʷ`**, so ቋንቋ is /kʼwankʼwa/ and the route
# needs no labial machinery at all: a `w` is simply the consonant. Amharic's
# labiovelars are analysable as /Cw/ clusters either way, and `ʷ` has a rule in only
# fourteen of the thirty-eight reader tables where `w` has one in all of them --
# Persian's `q1` -> `q` decision, taken for the same reason.
AM = {
    # Three characters long first, so `chʼ` and `tsʼ` beat `ch` and `t`.
    "chʼ": "tʃʼ",
    "kʼ": "kʼ", "tʼ": "tʼ", "pʼ": "pʼ", "tsʼ": "sʼ",
    "ch": "tʃ", "sh": "ʃ", "ny": "ɲ", "zh": "ʒ",
    "b": "b", "d": "d", "f": "f", "g": "ɡ", "h": "h", "j": "dʒ", "k": "k",
    "l": "l", "m": "m", "n": "n", "p": "p", "r": "r", "s": "s", "t": "t",
    "v": "v", "w": "w", "y": "j", "z": "z",
    "ʼ": "ʔ", "ʽ": "ʔ",
}
# The seven orders. `ā` is the first order of the five guttural rows only -- the BGN
# table prints `hā` and `ʼā` where every other row prints `Ce`, because on ሀ ሐ ኀ አ ዐ
# the first order says [a] and ሀ and ሃ are homophones -- so it is a spelling of /a/
# and not an eighth vowel.
AM_VOWELS = {"e": "ə", "u": "u", "ī": "i", "a": "a", "ē": "e", "i": "ɨ", "o": "o",
             "ā": "a"}
# Longest first: `ī ē ā` are one codepoint each but must be tried before `i e a` in
# case a future normalisation decomposes them.
AM_VOWEL_KEYS = sorted(AM_VOWELS, key=len, reverse=True)
AM_CONS_KEYS = sorted(AM, key=len, reverse=True)


def am_to_ipa(word):
    """One BGN/PCGN-romanised Amharic word, geminates and all.

    A consonant written twice is long: the doubling is on the *first character* of
    its spelling, so `nny` is /ɲː/ and `nna` is /nː/ + /a/, resolved by trying the
    consonant keys longest first at the second character. A consonant with no vowel
    after it is the sixth order with its vowel unpronounced, which is departure 2. A
    vowel with no consonant before it is the አ series romanised bare, which is the
    standard's own Note 4 -- so `ādīs` is /ʔadis/ and not /adis/.

    No stress mark, deliberately: see `STRESS["am"]`.
    """
    out, i = [], 0
    while i < len(word):
        if word[i] == "-":
            # A hyphen joins the two halves of a written compound -- `ī-sīm`, and the
            # fidal writes ኢ-ሲም -- and is not a sound. `clean` keeps it because it is
            # load-bearing for French elision and Pinyin, so it is dropped here, as
            # the Hebrew and Klingon routes drop theirs.
            i += 1
            continue
        letter = longest(AM, word, i)
        if letter is None:
            vowel = longest(AM_VOWELS, word, i)
            if vowel is None:
                out.append(word[i])              # carried out, so a gate names it
                i += 1
                continue
            out.append("ʔ" + AM_VOWELS[vowel])   # BGN Note 4, word-initially
            i += len(vowel)
            continue
        # A geminate: the same character twice, then a consonant spelling starting
        # with it. `ll` finds `l` at the second character and `nny` finds `ny`.
        double = None
        if word.startswith(word[i] * 2, i):
            double = next((c for c in AM_CONS_KEYS
                           if word.startswith(c, i + 1) and c[0] == word[i]), None)
        if double:
            out.append(AM[double] + "ː")
            i += 1 + len(double)
        else:
            out.append(AM[letter])
            i += len(letter)
        vowel = longest(AM_VOWELS, word, i)
        if vowel is not None:
            out.append(AM_VOWELS[vowel])
            i += len(vowel)
    return "".join(out)


# ---------------------------------------------- Klingon orthography -> IPA
# Klingon is written in a Latin transcription of Okrand's own devising, and TKD
# section 1.1 describes each letter's sound one at a time -- so this is a table
# rather than a G2P, the same shape the Hepburn and Revised Romanization routes
# have, and the values are the IPA the published descriptions amount to (TKD 1.1;
# the same inventory is tabulated in the Klingon-language literature as
# /pʰ tʰ qʰ ʔ b ɖ t͡ɬ t͡ʃ q͡χ d͡ʒ ʂ x v ɣ m n ŋ r w l j/ over five vowels
# /ɑ ɛ ɪ o u/).
#
# **The orthography is case-significant and nothing here may fold it.** `q` /qʰ/
# and `Q` /q͡χ/ are a minimal pair -- `qat` "accompany" against `Qat` "be popular"
# -- and `I` is the vowel /ɪ/ while `i` is not a letter of the language at all. The
# other three table routes lowercase their input, because for them a capital is
# orthography rather than sound; doing it here would merge two consonants and
# delete a vowel. That is also why `ROUTE_FORBIDS` names eleven lowercase letters:
# every one of them is legal IPA, so a cell written `hol` for `Hol` would otherwise
# be transcribed as `hol` and pass every gate.
#
# Three-letter keys come first because `longest` tries 3, 2, 1 -- and `ngh` is here
# for a reason that reads like an accident and is not. No Klingon letter is a bare
# `h`: the only letters containing one are `ch`, `gh`, `tlh` and the separate
# consonant `H`. So an `h` after `ng` can only be the second letter of `gh`, which
# makes `ngh` unambiguously `n` + `gh` and never `ng` + something. Five entries in
# the lexicon need it (`nenghep`, `QIngheb`, `tlhonghaD`, `Hanghuq`, `chungHa'wI'`),
# and without it `ng` would match first, leave a bare `h`, and take the row down.
#
# `Q` is given as `qχ` and `FOLD` then writes it `qx`, which is the same treatment
# every other uvular in this file gets and is safe here for the same reason it is
# safe there: Klingon's syllable canon admits exactly one consonant in an onset and
# one in a coda (plus `-w'`, `-y'`, `-rgh`), so a `q`+`x` sequence cannot arise from
# two separate letters and `qx` can only be `Q`.
#
# It does have one visible consequence, on exactly two rows. `Q` followed by `H` is
# /q͡χ/ + /x/, and after the fold that is `qxx` -- `ngaQHa'moHwI'` (key) comes out
# `ŋɑqxxɑʔmoxwɪʔ`, where the doubled `x` reads like a geminate and is not one. It is
# still unambiguous, because `qHH` is not a possible Klingon spelling and neither is
# a bare `q` before two `H`s, so `qxx` can only be `Q`+`H`. Keeping χ would read
# better and would cost far more: no reader's table has a rule for U+03C7, and five
# of the nineteen draw in a stack whose source font has no glyph for it.
TLH = {
    "ngh": "nɣ",
    "tlh": "tɬ",
    "ch": "tʃ", "gh": "ɣ", "ng": "ŋ",
    "D": "ɖ", "H": "x", "Q": "qχ", "S": "ʂ", "I": "ɪ",
    "b": "b", "j": "dʒ", "l": "l", "m": "m", "n": "n", "p": "pʰ", "q": "qʰ",
    "r": "r", "t": "tʰ", "v": "v", "w": "w", "y": "j",
    "a": "ɑ", "e": "ɛ", "o": "o", "u": "u",
    "'": "ʔ",
}


def tlh_to_ipa(word):
    """One Klingon word, letter by letter, longest grapheme first.

    Not lowercased -- see `TLH`. The unreadable tail is carried out rather than
    dropped, so `check_alphabet` and `check_route` refuse the row and name the
    character instead of the cell going quietly wrong.
    """
    out, i = "", 0
    while i < len(word):
        if word[i] == "-":                        # a suffix boundary, not a sound
            i += 1
            continue
        letter = longest(TLH, word, i)
        if not letter:
            return out + word[i:]
        out += TLH[letter]
        i += len(letter)
    return out


# ------------------------------------------------ Quenya orthography -> IPA
# Quenya's pronunciation is Tolkien's own, in *The Lord of the Rings* Appendix E,
# and its orthography is regular enough to be a table: `c` is always /k/, `qu` is
# /kw/ ("qu has been used for cw"), `x` is /ks/, an acute marks a long vowel, and a
# diaeresis marks a vowel that is pronounced rather than silent -- so `ë` is /e/ and
# not a separate quality. The consonant values are checked against Eldamo's own
# phoneme inventory for Late Quenya, which lists each one with the orthography that
# writes it (`c` [k], `qu` [kʷ], `ty` [tʲ], `ny` [nʲ], `hy` [j̊], `hw` [w̥],
# `hl` [l̥], `hr` [r̥], `nw` [ŋʷ], `gw` [gʷ]).
#
# Where a phoneme and its spelling disagree about how many segments there are, this
# table follows the **spelling** and `qya_weight` follows the **phoneme**, and that
# split is deliberate rather than sloppy. Appendix E describes the palatal series in
# terms an English reader can say -- `ty` "as the ty in British tune", `hy` "as in
# English hew, huge" -- which is a consonant plus /j/, and spelling them that way is
# what lets nineteen reader tables that have no palatalised series spell them at all
# (`ʲ` is in every one of them, but every one of them spells it as nothing). Syllable
# weight is a different question, and there the segment count is what Appendix E's
# stress rule counts, so `qu` and `ty` count as one consonant there.
#
# `hl` and `hr` are the Third-Age readings Appendix E gives, where the voiceless
# liquids had already fallen in with plain `l` and `r`. `þ` likewise does not appear:
# in the Quenya of the Exiles it had become `s`, and the attested Late Quenya word
# list writes none.
QYA_C = {                                         # (ipa, consonant units)
    "ht": ("xt", 2), "ng": ("ŋɡ", 2), "x": ("ks", 2),
    "qu": ("kw", 1), "ty": ("tj", 1), "ny": ("nj", 1), "ly": ("lj", 1),
    "ry": ("rj", 1), "dy": ("dj", 1), "hy": ("hj", 1), "hw": ("hw", 1),
    "hl": ("l", 1), "hr": ("r", 1), "nw": ("ŋw", 1), "gw": ("ɡw", 1),
    "p": ("p", 1), "t": ("t", 1), "c": ("k", 1), "k": ("k", 1), "b": ("b", 1),
    "d": ("d", 1), "g": ("ɡ", 1), "f": ("f", 1), "v": ("v", 1), "s": ("s", 1),
    "h": ("h", 1), "m": ("m", 1), "n": ("n", 1), "l": ("l", 1), "r": ("r", 1),
    "w": ("w", 1), "y": ("j", 1), "ñ": ("ŋ", 1), "þ": ("θ", 1), "χ": ("x", 1),
}
# A nucleus, and whether it is *heavy* for the stress rule. Eldamo's stress entry is
# explicit that only the six true diphthongs count -- "two vowels in hiatus make up a
# pair of light syllables, not one heavy syllable: tië has two syllables, ti.e" --
# so `ëa`, `ea`, `oa` and the rest are two nuclei and fall out of the single-vowel
# entries below. `iu` is Appendix E's Third-Age rising reading, "as yu in English
# yule", which puts the glide in the onset and leaves `u` as the nucleus; it is still
# a true diphthong for the weight rule, which is why the flag is carried here rather
# than derived from the vowel's own length.
QYA_V = {
    "ai": ("aj", True), "au": ("aw", True), "oi": ("oj", True), "ui": ("uj", True),
    "eu": ("ew", True), "iu": ("ju", True),
    "á": ("aː", True), "é": ("eː", True), "í": ("iː", True), "ó": ("oː", True),
    "ú": ("uː", True),
    "ä": ("a", False), "ë": ("e", False), "ö": ("o", False),
    "a": ("a", False), "e": ("e", False), "i": ("i", False), "o": ("o", False),
    "u": ("u", False),
}


def qya_units(word):
    """One Quenya word as [(kind, ipa, weight)], or None if a letter is unreadable.

    `kind` is `V` for a nucleus and `C` for a consonant; `weight` is the heaviness
    flag for a nucleus and the segment count for a consonant. Both tables are tried
    longest-first at each position, vowels before consonants, so `ai` beats `a` and
    `ty` beats `t`.
    """
    units = []
    i = 0
    while i < len(word):
        if word[i] in "-'":                       # elision and hyphen are not sounds
            i += 1
            continue
        vowel = longest(QYA_V, word, i)
        if vowel:
            units.append(("V",) + QYA_V[vowel])
            i += len(vowel)
            continue
        cons = longest(QYA_C, word, i)
        if not cons:
            return None
        units.append(("C",) + QYA_C[cons])
        i += len(cons)
    return units


def qya_weight(units):
    """Which nucleus of `units` is heavy, in nucleus order.

    Eldamo, following Appendix E: a light syllable "contains a single short vowel and
    is followed by zero or one consonant", and anything else is heavy -- a long
    vowel, a true diphthong, or a vowel followed by two or more consonants. Counted
    in *segments* rather than in letters, so `niquessë` is light-heavy-light (`qu` is
    one, `ss` is two) and comes out ni-QUES-se the way the source says it does.
    """
    heavy, run = [], 0
    for kind, _, w in reversed(units):
        if kind == "C":
            run += w
        else:
            heavy.append(w or run >= 2)
            run = 0
    return list(reversed(heavy))


def qya_to_ipa(word):
    """One Quenya word, with Appendix E's stress written on the nucleus.

    The rule is fully mechanical and this is the only route here that can say that:
    "In words of two syllables it falls in practically all cases on the first
    syllable. In longer words it falls on the last syllable but one, where that
    contains a long vowel, a diphthong, or a vowel followed by two (or more)
    consonants; otherwise it falls on the syllable before that" (LotR/1116). A
    monosyllable gets no mark, which is also what every reader's
    `stress_min_syllables` would do with one.

    The mark goes immediately before the stressed nucleus rather than before its
    onset, which is where espeak puts it for the thirteen espeak languages and where
    `syllabify` in core/respell.js reads it from: the mark applies to the next unit,
    and onset maximisation has already put the onset in the same syllable.
    """
    units = qya_units(word.lower())
    if units is None:
        return word                               # fails check_alphabet
    heavy = qya_weight(units)
    n = len(heavy)
    at = None
    if n == 2:
        at = 0
    elif n >= 3:
        at = n - 2 if heavy[n - 2] else n - 3
    out, seen = "", 0
    for kind, ipa, _ in units:
        if kind == "V":
            if seen == at:
                out += "ˈ"
            seen += 1
        out += ipa
    return out


# ---------------------------------------------- Filipino orthography -> IPA
# Filipino has no espeak voice in this build, and none in `espeakng_loader`'s
# bundled library either -- checked both directly rather than assumed: neither
# `EspeakBackend.supported_languages()` (system espeak-ng-data 1.50) nor the
# `poz/` directory (the Malayo-Polynesian family folder that holds `id` and `ms`)
# under either library's `espeak-ng-data/lang/` tree has a `tl` or `fil` file. So
# this is the `he`/`tlh`/`qya` case, a table read letter by letter -- except there
# is no separate romanisation column to read it *off*, because Filipino
# orthography already *is* the romanisation: it has been written in the Latin
# alphabet since Spanish contact, and the post-1987 alfabetong Filipino (the
# native Abakada's 20 letters plus `c f j ñ q v x z` for loanwords and proper
# names) is close to phonemic throughout. `route()` below reads `row["text"]`
# directly rather than adding `fil` to `ROMANISED`, and `fil` is not added to
# `NON_LATIN` either, for the same reason: the script is already Latin, so there
# is no "loanword written in the wrong alphabet" case for `latin_survives` to
# catch.
#
# Two words are hand-coded rather than left to the table, because they are
# frozen irregular spellings of extremely common grammatical function words
# rather than an ordinary sound-letter mismatch a table entry could fix. `ng`,
# the linker/genitive particle (`bahay ng pusa`, "the cat's house"), is
# pronounced [naŋ] -- not [ŋ] -- and `mga`, the plural marker (`mga bata`,
# "children"), is pronounced [maˈŋa]. Both are named in Tagalog reference
# grammars (Schachter & Otanes, *Tagalog Reference Grammar*, University of
# California Press, 1972, section on function words) as the two spellings the
# modern alphabet inherited without reforming -- almost certainly because both
# are so frequent that respelling them was never going to happen. Every *other*
# occurrence of the digraph `ng` is the ordinary velar nasal /ŋ/ and goes through
# `FIL` like any other digraph, including where a genuine `ng`+`g` cluster
# follows (`panggastos` "for spending" -> `p a ŋ ɡ a s t o s`, matching how the
# word is actually said, digraph then plain letter, with no separate rule
# needed).
FIL_WORDS = {"ng": "naŋ", "mga": "maŋa"}

# Digraphs first (`longest` tries 3, 2, then 1 -- there are no 3-letter keys
# here, so a 3-character probe that happens to land on a 2-letter key at the end
# of a short word is the same outcome as the 2-character probe finding it).
# `ng` is the native velar nasal; `ts` is the affricate loanwords are spelled
# with (tsokolate "chocolate", tsinelas "slippers"); `ny` and `ñ` both write the
# palatal nasal Spanish loans carry (banyo < baño, Espanya < España) -- modern
# Filipino orthography prefers `ny` for common nouns and reserves bare `ñ` for a
# handful of retained proper names, so both map to the same phoneme rather than
# the pack needing to pick one. No entry is needed for the diphthongs `ay aw iw
# oy uy ey` at all: `y` and `w` are already the glides /j/ and /w/ in the plain
# letter table below, so `ay` composes to /aj/ and `aw` to /aw/ for free, the
# same way Indonesian's respell table gets `ai`/`au` for nothing.
FIL = {
    "ng": "ŋ", "ts": "ts", "ny": "ɲ", "qu": "k",
    "a": "a", "e": "ɛ", "i": "i", "o": "o", "u": "u",
    "b": "b", "k": "k", "d": "d", "g": "ɡ", "h": "h", "l": "l", "m": "m", "n": "n",
    "p": "p", "r": "ɾ", "s": "s", "t": "t", "w": "w", "y": "j",
    "ñ": "ɲ", "f": "f", "v": "v", "z": "z", "j": "dʒ", "q": "k", "x": "ks",
}
# `c` alone is the one letter this table cannot give a context-free value: the
# alfabetong Filipino keeps the Spanish rule it was borrowed with, /s/ before a
# front vowel and /k/ elsewhere (`sentro`, `klima` -- most loans are simply
# respelled with `s`/`k` instead, but a handful of retained spellings are not).
FIL_C_FRONT = {"e": "s", "i": "s"}


def fil_to_ipa(word):
    """One Filipino word, letter by letter, longest grapheme first.

    Lowercased by the caller in `route()`, like the other table routes: Filipino
    capitalises the first word of a sentence and proper nouns, and a capital is
    orthography, not a sound.

    No stress mark is ever placed, which is a finding rather than an oversight.
    Filipino stress is lexical and contrastive -- `buhay` [ˈbuhaj] "life" against
    `buhay` [buˈhaj] "alive" is the textbook minimal pair -- and with no espeak
    voice and no machine-readable pronouncing dictionary for Tagalog/Filipino to
    look it up from, there is nothing to derive it from except a wrong default.
    That is the same conclusion `STRESS` already reaches for Persian, for a
    different reason (verbs and nominals stress in opposite directions there;
    here the rule is simply unrecoverable from the spelling without a lexicon).
    See `STRESS["fil"]` for the fuller note.

    The phonemic word-final glottal stop (`baba` "chin" against `babà` "to go
    down") is the same story and is silently absent for the same reason: it is
    real and contrastive, and the everyday orthography this pack's `text` column
    uses -- a road sign, a newspaper, a phrasebook -- does not write it either,
    reserving the grave/circumflex tuldik marks for a dictionary headword. What
    the printed word does not distinguish, this column cannot recover.

    The predictable word-initial glottal *onset* before a vowel-initial syllable
    (`aso` "dog", phonetically [ˈʔaso]) is not written either, and that is a
    consistency decision rather than a second gap: `EspeakBackend('id')` does not
    insert one for the identical environment in Indonesian (`anak` -> `ˈanak`,
    not `ʔˈanak`, confirmed directly against this build's output), and a
    Malayo-Polynesian sibling language's own espeak-derived column is the more
    relevant precedent here than inventing a mark from scratch.

    A bare digit is carried out unread rather than expanded to a number word,
    unlike espeak's own languages, which expand a numeral before phonemising it
    for free. Five rows in this pack are literal numerals or contain one
    (`numbers-money.2-items`, `.li-ng`, `.lakh`, `.crore`, `.toman`), and all
    five are refused here rather than guessed at: writing a place-value reader
    for five reference rows is exactly the speculative machinery this project
    avoids building for a case that does not generalise, and an absent `ipa`
    on a reference word is a stated, checked gap rather than a silent one.
    """
    if word in FIL_WORDS:
        return FIL_WORDS[word]
    out, i = "", 0
    while i < len(word):
        if word[i] in "-'":
            # A hyphen is a morpheme boundary; an apostrophe marks an elided
            # syllable in casual spelling ('yun for iyon) -- 'Wala 'yun!' in
            # slang.csv is the row this was found on. Neither is a sound.
            i += 1
            continue
        if word[i] == "c":
            out += FIL_C_FRONT.get(word[i + 1:i + 2], "k")
            i += 1
            continue
        letter = longest(FIL, word, i)
        if letter:
            out += FIL[letter]
            i += len(letter)
            continue
        out += word[i]                                # carried out, so a gate names it
        i += 1
    return out


# ------------------------------------------------------------- Hausa (Boko) -> IPA
# No espeak voice: confirmed by checking `EspeakBackend.supported_languages()`
# directly against this build's system espeak-ng-data (no `ha_dict`, no
# `espeak-ng-data/lang/cdc/` at all -- there is no Chadic family folder in either
# this system's 1.50 tree or `espeakng_loader`'s newer bundled one, which is where
# `uk` and `mr` were found). So this is the `fil`/`tlh`/`qya` situation, a table
# rather than a probabilistic model with an error rate -- and Hausa is the easy
# case of that family: Boko, the official Latin orthography since 1930, is close
# to phonemic throughout, unlike Filipino's borrowed-loanword irregularities or
# Amharic's syllabary. `ha` is in neither `ROMANISED` nor `NON_LATIN`, for the
# same reason `fil` is in neither: the script the pack's `text` column uses *is*
# the alphabet this table reads, so there is no separate romanisation to prefer
# and no "loanword written in the wrong script" case for `latin_survives` to catch.
#
# **The four hooked letters are read for what they are and cost the corpus
# nothing new.** `ɗ` is already in the corpus (Vietnamese `đ`, itself an
# implosive) and every reader table already carries a rule for it. `ƙ`, the
# ejective, decomposes to `k` + `ʼ` -- both already universal after Amharic's
# addition put a rule for `ʼ` in all forty-one existing tables. `ƴ`, the
# glottalised palatal, decomposes to `ʔ` + `ʲ`, both already universal (Arabic's
# hamza, Russian's palatalisation). Only `ɓ` would have been new -- zero of the
# forty-one shipped reader tables have a rule for it, where `ɗ`'s is already
# everywhere -- so it is folded to `b`, the same argument Amharic's own build
# made for its intervocalic [β]: a symbol with no orthographic reader anywhere in
# this corpus is not worth the forty-one-table cost merely to keep a doubled
# implosive contrast the target audience has no way to read back. `ɗ` stays
# distinct because it is free; `ɓ` is folded because it is not. The result is
# that Hausa's addition costs every other reader table exactly zero new rules --
# checked by grepping every shipped `data/respell/rules/*.json` for `ɗ`, `ʼ` and
# `ʲ` before this table was written, not assumed.
#
# **Tone is not written, and it is a mechanical fact about this route rather
# than a choice made lightly.** Standard Boko, as printed on signage, in
# newspapers and in this pack's own `text` column, carries no tone diacritic --
# `content/PROMPTS/add-a-language.md`'s own standing question. A hand-authored
# letter table can only carry what the spelling in front of it carries, so with
# no diacritic in `text` there is nothing for `ha_to_ipa` to read tone *from*,
# the same wall Filipino's stress and glottal stop hit one row up. This is not
# the Hindi aspiration trap -- that was a symbol silently falling through a
# decomposition fallback to nothing -- because no tone mark ever reaches this
# function to fall through in the first place. `content/RESPELL-SYSTEMS.md`'s
# own test applies: a device the engine cannot carry is a silent no-op, and the
# honest response is to say so in `GRADE["ha"]` rather than build a Chao-bar
# machine (as `th`, `vi` and `pa` have) with no tone-marked input to drive it.
HA = {
    # Digraphs first (`longest` tries 3, 2, then 1). `'y` is the apostrophe
    # spelling of ƴ that appears where a font or a keyboard lacks the hooked
    # letter -- `'yan sanda` "police" (lit. "children of the guard") is the
    # everyday example in this very pack -- and it is given the same reading as
    # ƴ itself, immediately below, because the two are one phoneme spelt two
    # ways rather than two sounds.
    "sh": "ʃ", "ts": "tsʼ", "'y": "ʔʲ",
    "a": "a", "e": "e", "i": "i", "o": "o", "u": "u",
    "b": "b", "c": "tʃ", "d": "d", "f": "f", "g": "ɡ", "h": "h", "j": "dʒ",
    "k": "k", "l": "l", "m": "m", "n": "n", "r": "r", "s": "s", "t": "t",
    "w": "w", "y": "j", "z": "z",
    "ɓ": "b",                                     # folded -- see the note above
    "ɗ": "ɗ", "ƙ": "kʼ", "ƴ": "ʔʲ",
    "'": "ʔ",                                     # elsewhere, the plain medial glottal stop (na'ura)
}


def ha_to_ipa(word):
    """One Hausa (Boko) word, letter by letter, longest grapheme first.

    Lowercased by the caller in `route()`, like the other table routes: a
    capital in this column is a sentence opening or a proper noun, not a sound
    -- and lower-casing already turns `Ɓ Ɗ Ƙ Ƴ` into `ɓ ɗ ƙ ƴ` for free, since
    they are ordinary Unicode case pairs.

    Long vowels are not written and are not read: this pack's `text` column
    follows the same convention Boko print does everywhere outside a dictionary
    headword, so there is no doubled vowel in the input for this function to
    see. Vowel length is therefore as silent here as tone is, for the identical
    mechanical reason -- see the note above `HA`.

    A bare hyphen is a morpheme boundary, the same fact `fil_to_ipa` and
    `hepburn_to_ipa` both record about their own orthographies' hyphens, and not
    a sound: it marks a bound possessive suffix cited on its own
    (`pronouns-verbs.my-mine`'s `-na`) and a reduplicated compound
    (`daban-daban` "separately"). Skipped rather than carried out, which is what
    let both classes of row reach `check_alphabet` clean instead of being
    refused on a character that is punctuation in Boko, not IPA.
    """
    out, i = "", 0
    while i < len(word):
        if word[i] == "-":
            i += 1
            continue
        letter = longest(HA, word, i)
        if letter:
            out += HA[letter]
            i += len(letter)
            continue
        out += word[i]                                # carried out, so a gate names it
        i += 1
    return out


# ------------------------------------------------------------------ Yoruba -> IPA
# No espeak voice: checked directly against `EspeakBackend.supported_languages()`
# for both this system's espeak-ng-data (1.50) and `espeakng_loader`'s newer
# bundled tree (the one `uk` and `mr` are built against) -- 109 and 140 languages
# respectively, neither containing `yo`, and neither `lang/` tree has a Volta-Congo
# or Defoid family folder at all (only `bnt` Bantu, where `sw` lives). So this is
# the `ha`/`fil` situation, a table rather than a probabilistic model -- and the
# easy case of that family, because Yoruba's Latin orthography (standardised by the
# Yoruba Orthography Committee, in continuous use since the 1850s CMS tradition and
# the 1875 primer) is fully phonemic for everything that matters here.
#
# **Unlike Hausa, Yoruba's `text` column carries tone, and that is the entire
# reason to prefer this route over silence.** Standard orthography marks the high
# tone with an acute and the low with a grave, leaving mid unmarked -- `bàbá`
# "father" against `baba` "fence" against `bàbà` "guinea corn" is the textbook
# minimal triple. A hand-authored letter table can only carry what the spelling in
# front of it carries, and here the spelling carries tone, so `yo_to_ipa` reads it
# rather than dropping it the way `ha_to_ipa` was forced to.
#
# **Tone is written as a Chao letter, not invented**: `th`, `vi` and `pa` already
# write ˥˦˧˨˩ in this column, `core/respell.js`'s `policy.tone` already strips or
# keeps the whole U+02E5-U+02E9 block, and the three tables that keep it (`vi`,
# `th`, `zh-Hans`) already carry a rule for every one of the five bare bars --
# confirmed by reading their own `phonemes` lists before writing a line of `YO`,
# not assumed. So Yoruba's three register tones cost the corpus *zero* new rules
# in either direction: high is `˥`, low is `˩`, and mid is left unmarked, which is
# both the cheapest encoding and a mirror of what the orthography itself does.
# Downstep and the rarer contour marks (the caron/circumflex a dictionary uses for
# a single vowel carrying two tones) are not written -- they are rare enough in
# this pack's everyday-register `text` that none arose, and are named here as a
# known, disclosed gap rather than a silent one.
#
# **The labial-velars cost nothing either.** `/ɡ͡b/` is written `gb`, and `/k͡p/` --
# which Standard (Nigerian) orthography spells with the single letter `p`, not the
# digraph `kp` the Benin variant uses -- is written `kp`. Neither carries a tie bar,
# the same repair Klingon's `/t͜ɬ/` made for the identical reason: a tie bar is a
# new symbol with no reader table rule anywhere, and dropping it costs nothing a
# reader can hear, since `phonemesOf` never needed the two letters bound to spell
# them. Yoruba has no plain bilabial /p/ of its own (the one Yoruba grammars agree
# on, `pẹ́ńsù` "pencil" and other recent loans aside), so every `p` in this pack's
# `text` reads as the labial-velar.
#
# **The five nasal vowels are read as five distinct qualities, not folded to
# three.** Standard orthography spells them `an in un ẹn ọn` -- note there is no
# `en` or `on`, because Yoruba's nasal series pairs only with the open vowels `a i
# u ẹ ọ`, never with the close-mid `e o` -- and although some phonemic analyses
# treat the open-mid nasals as conditioned variants of a three-vowel nasal system,
# this table transcribes what is written, the same "spell the spelling" discipline
# `ha_to_ipa` and `fil_to_ipa` both state for their own orthographies. `an`, `in`
# and `un` land on the corpus's existing precomposed nasal vowels `ã ĩ ũ`; `ẹn` and
# `ọn` land on `ɛ̃` and `ɔ̃`, which have no precomposed Unicode form and decompose to
# base+combining-tilde -- already the identical shape French's own nasal vowels
# take in this corpus (`respell.js`'s own comment: "ɐ̃ and ɛ̃ have no precomposed
# form and stay decomposed, which the VOWEL_TAIL rule already handles"), so no
# engine change was needed. Checked before being relied on: `ɛ̃` has a rule in 28 of
# 43 shipped reader tables and `ɔ̃` in 25, both inherited from French's own nasal
# vowels rather than new to this addition, and the tables without one already
# decompose it the identical way they decompose French's -- so this is a real,
# pre-existing, disclosed cost, not a new one, and it is the honest reason `--units`
# reports a nonzero decomposition count for this pack (see `GRADE["yo"]`).
#
# **The vowel-plus-n test is a lookahead, not a table entry, because the same two
# letters mean two different things depending on what follows.** `ẹnu` "mouth" is
# `ɛ.nu` -- two syllables, `n` the onset of the second -- while `ọdún` "year" is
# `ɔ.dṹ`, one syllable with a nasal vowel. Reading the letter `n` after a vowel is
# only a nasal mark when nothing after it is itself a vowel; when a vowel follows,
# `n` is an ordinary onset consonant and the preceding vowel stays oral. Both
# readings occur in this pack's own rows: `ẹnu`-class words exercise the onset
# branch and `ọdún`/`wọn`/`sanwó`-class words exercise the nasal branch.
#
# **The bare syllabic nasal is real and is spelled as plain `/n/`, not as the
# homorganic velar `[ŋ̍]` careful phonetics gives it before a pause.** It surfaces
# in this pack only as the reduced subjunctive pronoun after `kí` (`kí n mu` "that I
# drink"), which is its own whitespace-delimited token and therefore reaches this
# function alone, with no vowel neighbour for the lookahead above to consult. A
# full homorganic-assimilation rule for one grammatical morpheme, occurring at low
# frequency in a phrasebook register, is exactly the speculative machinery this
# project declines to build for a case that does not generalise; the plain
# consonant is disclosed as a simplification in `GRADE["yo"]` rather than modelled.
YO = {
    "gb": "ɡb",
    "a": "a", "e": "e", "i": "i", "o": "o", "u": "u",
    "b": "b", "d": "d", "f": "f", "g": "ɡ", "h": "h", "j": "dʒ", "k": "k",
    "l": "l", "m": "m", "n": "n", "p": "kp", "r": "r", "s": "s",
    "t": "t", "w": "w", "y": "j",
}
# U+0323 COMBINING DOT BELOW is what `ẹ ọ ṣ` decompose to (see the NFD step in
# `yo_to_ipa`), and it repaints exactly these three base letters -- `n` has no
# subdot form of its own, and every other consonant and vowel is unaffected by it.
YO_SUBDOT = {"e": "ɛ", "o": "ɔ", "s": "ʃ"}
# Keyed on the *resolved* vowel quality, after `YO_SUBDOT` has already been
# applied: `a i u` nasalise as themselves, `ẹ ọ` (already turned into `ɛ ɔ`) do
# too, and plain `e o` are absent on purpose -- standard orthography never writes
# `en` or `on`, because Yoruba's nasal series pairs only with the open vowels.
YO_NASAL = {"a": "ã", "i": "ĩ", "u": "ũ", "ɛ": "ɛ̃", "ɔ": "ɔ̃"}
# Acute = high, grave = low, written as the Chao letters this corpus's tone-keeping
# tables already carry a rule for -- see the note above `YO`. Mid is unmarked in
# both the source orthography and this column, so there is no third entry; U+0304
# COMBINING MACRON is the orthography's own explicit mid mark on a syllabic nasal
# and is consumed the same way, emitting nothing.
YO_TONE = {"́": "˥", "̀": "˩", "̄": ""}


def yo_to_ipa(word):
    """One Yoruba (Standard/Nigerian orthography) word, longest grapheme first.

    Lowercased by the caller in `route()`, like the other table routes: a capital
    is a sentence opening or a proper noun, not a sound.

    **NFD first, and this is load-bearing rather than cosmetic.** The pack's
    `text` column is stored NFC, where `á à é è í ì ó ò ú ù` are single
    precomposed codepoints -- Unicode has a canonical composition for a plain
    vowel plus a tone mark -- but `ẹ ọ ṣ` are not: they compose only as far as
    the dot-below (`ẹ` = U+1EB9, one codepoint), and a *second* mark stacked on
    top of that, the acute or grave that spells the tone, has no further
    composition to fall into. So the very same orthographic device -- a base
    letter plus a combining tone mark -- arrives in two different shapes
    depending on which letter carries it, and a table keyed on whole characters
    (`á` as one entry, `ẹ` plus a separate lookahead for the mark after it) would
    have needed the tone-bearing form of every plain vowel written out twice.
    Decomposing first makes every vowel, marked or not, present the identical
    shape to this function: a bare base letter, optionally followed by
    U+0323 (dot below, `e`/`o`/`s` only) and then optionally by a tone mark --
    which is what lets `YO_SUBDOT`, `YO_NASAL` and `YO_TONE` each be a small
    table over base letters rather than a larger one over precomposed letters.

    A tone mark is only ever found on a vowel or on the bare syllabic nasal (see
    the note above `YO`), so the lookahead for one happens at exactly those two
    points and nowhere else in the loop -- a tone mark can never appear after a
    plain consonant in this orthography, so a table entry for one is never needed.

    An apostrophe marks an elided vowel in casual spelling, the same fact
    `fil_to_ipa` records about its own orthography's apostrophe, and a hyphen
    marks a compound or reduplication boundary, the same fact `ha_to_ipa` records
    -- neither is a sound.
    """
    word = unicodedata.normalize("NFD", word)
    out, i = "", 0
    while i < len(word):
        ch = word[i]
        if ch in "'-":
            i += 1
            continue
        if ch in "aeiou" or ch in "ns":
            j = i + 1
            if ch in YO_SUBDOT and j < len(word) and word[j] == "̣":
                symbol = YO_SUBDOT[ch]
                j += 1
            else:
                symbol = YO.get(ch, ch)
            tone = ""
            if ch != "s" and j < len(word) and word[j] in YO_TONE:
                tone = YO_TONE[word[j]]
                j += 1
            if ch == "s":                              # consonant, no tone, no nasal
                out += symbol
            elif ch == "n":
                # **A toned `n` is syllabic, and it is written `n̩` rather than bare.**
                # A bare `n` carrying a tone is a *nucleus*, and every reader table
                # treats a bare `n` as a coda -- so `ba˥n˥ki˩` had both tones fold onto
                # the one vowel, and `zh-Hans` printed `bā̄n`, an `a` under two
                # macrons, which is a sequence no orthography writes. `n̩` is the
                # convention the corpus already has for exactly this: **34 of 45
                # tables carry an `n̩` rule and 44 carry the bare U+0329**, so this
                # costs no new symbol. Only a *toned* `n` is marked, because the tone
                # mark is the orthography's own signal that the nasal is a syllable
                # rather than a coda -- the untoned coda is handled by the nasal
                # branch below, which fuses it into the vowel.
                out += ("n̩" if tone else "n") + tone
            else:
                # **A tone mark on the `n` is what makes it syllabic**, and that is
                # the difference between a coda that nasalises the vowel before it
                # and a syllable of its own. `báńkì` is ba-ń-kì and `sẹ̀ǹtímítà` is
                # sẹ̀-ǹ-tí-mí-tà -- three and five syllables, each nasal carrying its
                # own tone -- where the `n` of an unmarked sequence has no tone to
                # carry and belongs to the vowel. Without this clause the nasal
                # branch swallowed the `n` and left its tone mark behind as a bare
                # combining acute or grave, which then reached the page: six cells,
                # and U+0300/U+0301 are not in the `gujr`, `laoo`, `mlym`, `telu` or
                # `cjk-sc` subsets, so `tests/fonts.test.mjs` failed for five readers
                # that had no other business with Yoruba. `Pọ́ǹdì` is the case that
                # settles it rather than a fold would: the vowel is high and the
                # nasal is *low*, so discarding the mark would have lost a real tone.
                nasal = (symbol in YO_NASAL and j < len(word) and word[j] == "n"
                         and not (j + 1 < len(word) and word[j + 1] in "aeiou")
                         and not (j + 1 < len(word) and word[j + 1] in YO_TONE))
                if nasal:
                    out += YO_NASAL[symbol] + tone
                    j += 1
                else:
                    out += symbol + tone
            i = j
            continue
        letter = longest(YO, word, i)
        if letter:
            out += YO[letter]
            i += len(letter)
            continue
        out += word[i]                                # carried out, so a gate names it
        i += 1
    return out


# Georgian Mkhedruli, one letter to one phoneme. **No espeak route, and the voice
# exists** -- which is the unusual part: `ka` *is* in this system's espeak-ng-data
# 1.50, and it was measured against this table over 3,649 real Georgian Wikipedia
# tokens before being refused (`tmp/lang/ka/probe_espeak.py`). Two findings:
#
# - It agrees with this table on **98.96%** of them (3,611 of 3,649), so it adds
#   almost nothing a table does not. What it adds in the other 38 is an
#   **epenthetic `ə` inside consonant clusters** -- `ხანგრძლივი` comes back
#   `xanɡrədzlivi`, `მღრღნელები` comes back `mɣrəɣnelebi`. Georgian has no
#   epenthetic schwa; its phonotactics permit those clusters outright. That is a
#   TTS pronounceability hack and it would print a vowel the language has not got.
# - Its **ejectives are unmarked**, which is precisely where a Georgian IPA column
#   goes wrong. espeak writes the *aspirated* series with `ʰ` and leaves the
#   ejective series bare, so კ /kʼ/ came back `k`, ყ /qʼ/ came back `q`, and ჭ
#   /tʃʼ/ came back **`c`** -- a voiceless palatal stop, a different sound in a
#   different place.
#
# The three symbol choices, each argued against its alternative:
#
# - `ʼ` U+02BC on the six ejectives `kʼ pʼ tʼ qʼ tsʼ tʃʼ`. **It costs no reader
#   table anything**: U+02BC is already in 464 cells of `am` and `ha`, so all
#   forty-seven tables have been asked for it and are at zero gaps with it. `qʼ`
#   is the one *sequence* new to the corpus -- `q` is in `ar`, `fa`, `tlh`, `ur`
#   and `ʼ` in `am`, `ha`, but no pack has put them adjacent -- so it is checked
#   with `respell_check --units`, which is the gate that can see a sequence whose
#   halves each matched, the way the Hindi aspirated stops were found.
# - **ღ is `ɣ` and ხ is `x`**, not `ʁ` and `χ`. Sourced -- the inventory in
#   Wikipedia's Georgian phonology article, citing Aronson (1990) and Hewitt
#   (1995), gives [ɣ] and [x] -- and it is also the choice that adds nothing,
#   since `x` is in 2,030 cells across 23 packs and `ɣ` in 468 across 9, where
#   **`χ` U+03C7 is in no cell of this corpus at all** and would have cost every
#   reader table a rule. Khmer's `tɕ`-over-`c` and Persian's `q1`->`q` are the
#   same trade.
# - **The vowels are plain `a e i o u`.** The same inventory writes them [ä],
#   [e̞], [i], [o̞], [u]: a central low and two *mid* mid-vowels, so `e`/`o` are
#   nearer than `ɛ`/`ɔ` and the lowering diacritics are not worth a codepoint.
#
# **No stress**, which is Amharic's and Persian's answer. The sources disagree --
# the phonetic study Wikipedia cites reports fixed initial stress, Hewitt's
# grammar an initial stress for short words and an antepenultimate one for longer
# -- Georgian stress is not phonemic either way, and espeak's placement is not
# evidence: it landed on the first vowel in **3,647 of 3,647** tokens at every
# length from one syllable to ten, which is a constant rather than a rule.
KA = {
    "ა": "a", "ბ": "b", "გ": "ɡ", "დ": "d", "ე": "e", "ვ": "v", "ზ": "z",
    "თ": "tʰ", "ი": "i", "კ": "kʼ", "ლ": "l", "მ": "m", "ნ": "n", "ო": "o",
    "პ": "pʼ", "ჟ": "ʒ", "რ": "r", "ს": "s", "ტ": "tʼ", "უ": "u", "ფ": "pʰ",
    "ქ": "kʰ", "ღ": "ɣ", "ყ": "qʼ", "შ": "ʃ", "ჩ": "tʃʰ", "ც": "tsʰ",
    "ძ": "dz", "წ": "tsʼ", "ჭ": "tʃʼ", "ხ": "x", "ჯ": "dʒ", "ჰ": "h",
}


def ka_to_ipa(word: str):
    """One Georgian word. **Not lowercased**, because Mkhedruli is caseless.

    A bare hyphen is dropped, which is `ha_to_ipa`'s, `fil_to_ipa`'s and
    `hepburn_to_ipa`'s rule and for the same reason: it is a morpheme boundary in
    the orthography and not a sound. Georgian writes one everywhere a compound is
    felt as two pieces -- a reduplication (`ცალ-ცალკე` "separately",
    `მისვლა-მოსვლა` "round trip"), a loan spelt as two Georgian words (`ვაი-ფაი`
    Wi-Fi, `პინ-კოდი` PIN), and an abbreviation joined to its case ending
    (`დღგ-ის` "of VAT", and the `{}-ზე` of the wake-up row, where the suffix
    attaches to a clock time the traveller writes in). Carrying it out refused
    **eleven rows** on a character `check_alphabet` is right to reject, so every
    one of them shipped with a blank `ipa` -- and therefore a blank respelling on
    all forty-six pairs. Fusing is also what the rest of the corpus does with the
    same word: `ওয়াই-ফাই` is `ˈoaˌifai` in Bengali, `ПИН-код` is `pʲˈiŋkot` in
    Russian, `ኢ-ሲም` is `ʔisim` in Amharic, and **no shipped `ipa` cell in any pack
    contains a hyphen at all**.

    Anything else not in `KA` is carried out unchanged so a gate names it, which is
    the same contract `YO`, `HA` and `FIL` have. In practice nothing reaches that
    branch: the pack writes Mkhedruli, ASCII digits and this hyphen only, and every
    Latin acronym it quotes is either a `note` (skipped) or in `LOANWORDS["ka"]`.
    """
    return "".join(KA.get(c, c) for c in word if c != "-")


# Uzbek Latin, and **there is an espeak voice and it is refused**, which is
# Georgian's situation rather than Filipino's. `EspeakBackend.supported_languages()
# ['uz'] == 'Uzbek'` against the plain system library, no `PHONEMIZER_ESPEAK_*` set,
# so 1.50's own tree has it. Measured against this table over the pack's own 1,046
# word types and 2,067 tokens (`tmp/lang/uz/probe_espeak.py`), it agrees on **157 of the
# 1,046 (15.0%)**, and the disagreements are four defects rather than a long tail:
#
# - **The voice does not read `ʻ` U+02BB at all.** `oʻzbek` and `ozbek` both come
#   back `ɔzbek`, so the two letters `oʻ` and `o` -- a phonemic contrast, `oʻt`
#   "grass" against `ot` "horse" -- are merged on **67 word types**, and `gʻ`
#   against `g` on **36**. This is the one that cannot be repaired downstream: by
#   the time the column exists the distinction is gone. On four of the 36 it is
#   worse than a merge -- `qoʻngʻiroq` comes back `qɔŋʔiɹɔq`, with the `gʻ` read as
#   a **glottal stop**.
# - **`sh` comes back as Latin `s` + `h`** on **138 types**: `besh` is `bɛsh`,
#   `yaxshi` is `jaχshɪ`. Both letters are legal IPA, so `check_alphabet` cannot
#   see it -- this would have shipped a column telling every reader that Uzbek's
#   /ʃ/ is an /s/ followed by an /h/. (`ch` is handled correctly, as `tʃ`.)
# - **Allophonic splits on a six-vowel system**, Croatian's finding again and
#   bigger: `ɪ` for `i` on 582 types, `ɛ`/`æ` for `e` on 104, `ʊ` for `u` on 107,
#   and `o`/`ɔ` used interchangeably for the *same* letter `o` on 29 (`aloqa` is
#   `aloqa` and `arzonroq` is `arzɔnɹɔq`).
# - **`ɹ` for `r`** on **183 types**. Uzbek's rhotic is a trill or a tap and is
#   never an approximant.
#
# Only the last three are the kind of thing `REPAIR` fixes, and repairing them
# would leave the first -- so the route is this table. Uzbek Latin is a phonemic
# orthography designed in 1995 to be one, which is what makes a table the right
# instrument here and not a compromise.
#
# **The symbol choices, each made to add nothing to the other forty-nine reader
# tables**, checked against the `ipa` column of every other pack rather than
# assumed:
#
# - **`x` for `x` and `ɣ` for `gʻ`**, not `χ` and `ʁ`. This is exactly Georgian's
#   trade and for its reason: `χ` U+03C7 is in no cell of this corpus and `FOLD`
#   would take it to `x` anyway, while `x` is in 2,354 cells across 25 packs and
#   `ɣ` in 547 across 10. Uzbek's two are described as velar-to-uvular in free
#   variation, so the velar pair is as defensible as the uvular one and costs
#   nothing.
# - **`ɔ` for `o` and plain `o` for `oʻ`.** The contrast is real and has to be
#   written; which two symbols write it is free. `ɒ` is the narrower transcription
#   of Uzbek `o` and is in **5 cells of 2 packs**, and `ɵ` for `oʻ` is in 122 of 2,
#   where `ɔ` is in 6,157 of 25 and `o` in 23,687 of all 50. Same trade again.
# - **The other vowels are plain `a e i u`**, Georgian's decision: Uzbek `a` is
#   [a]~[æ] by context and `i` is [i]~[ɨ], neither contrastive, and a lowering or
#   centring diacritic would cost a codepoint to say nothing.
# - **The tutuq belgisi `ʼ` U+02BC is positional and mechanical**: after a vowel it
#   lengthens it (`maʼno` [maːnɔ], `feʼl` [feːl], `eʼlon` [eːlɔn]) and after a
#   consonant it is a glottal stop (`inʼyektor` [inʔjektɔr]). Nine word types carry
#   it and the rule is right on all nine. `ː` and `ʔ` are both long-established
#   here.
# - **`ng` is /ŋ/, and /ŋɡ/ before `a`.** The letter pair writes one phoneme, but
#   the same pair arises when the dative `-ga` or the participle `-gan` follows a
#   stem in `n`, where the `ɡ` is really there -- `menga` [meŋɡa], `ekranga`
#   [ekraŋɡa], `taqiqlangan` [taqiqlaŋɡan] -- and a following `a` is what separates
#   the two, because /ŋ/ before /a/ inside a morpheme is vanishingly rare while
#   `-ga`/`-gan` are two of the commonest suffixes in the language. The `-ngiz`,
#   `-ngi` and word-final cases stay /ŋ/: `ismingiz` [ismiŋiz], `keyingi`
#   [kejiŋi], `bering` [beriŋ]. And `n` before `gʻ` assimilates without absorbing
#   it, so `qoʻngʻiroq` is [qoŋɣirɔq].
#
# **No stress**, which is Georgian's, Amharic's and Persian's answer and is a
# refusal rather than an omission. Uzbek stress is final on the lexical word, but
# a closed and very frequent set of endings is unstressed and pulls it back -- the
# negative `-ma`, the question particle `-mi`, the predicative `-man/-san/-siz`,
# `-dir`, `-chi` -- and two of those are homographs of *stressed* suffixes: `-ma`
# is also a noun-former (`koʻrsatma`) and `-siz` is also the privative
# ("without", `goʻshtsiz`). So the rule runs in opposite directions on the same
# letters, which is Persian's case exactly, and a letter table cannot tell them
# apart. The cost is stated rather than hidden: `olmá` "apple" and `ólma` "do not
# take" are a real minimal pair and this column writes them the same. espeak's
# placement is not evidence either -- it is the same voice refused above.
UZ = {
    "oʻ": "o", "gʻ": "ɣ", "sh": "ʃ", "ch": "tʃ",
    "a": "a", "b": "b", "d": "d", "e": "e", "f": "f", "g": "ɡ", "h": "h",
    "i": "i", "j": "dʒ", "k": "k", "l": "l", "m": "m", "n": "n",
    "o": "ɔ", "p": "p", "q": "q", "r": "r", "s": "s", "t": "t", "u": "u",
    "v": "v", "x": "x", "y": "j", "z": "z",
}
UZ_VOWELS = "aeiou"


def uz_to_ipa(word):
    """One Uzbek word, in the 1995 Latin orthography the pack writes.

    Lowercased like the other table routes: a capital here is a sentence opening
    or a proper noun, not a sound, and Uzbek's case pairing is one-to-one.

    A bare hyphen is dropped, which is `ka_to_ipa`'s, `ha_to_ipa`'s and
    `fil_to_ipa`'s rule and for the same reason -- it is a morpheme boundary in
    the orthography and not a sound. Uzbek writes one in a reduplication
    (`alohida-alohida` "separately", `borish-kelish` "round trip"), in
    `oziq-ovqat` "food" and in `Wi-Fi`, and no shipped `ipa` cell in any pack
    contains a hyphen.

    Anything else not in `UZ` is carried out unchanged so a gate names it, which
    is the contract `KA`, `YO`, `HA` and `FIL` have. `ROUTE_FORBIDS["uz-g2p"]` is
    what catches it: `c`, `w` and `y` are legal IPA and are not Uzbek sounds, so
    one surviving means a letter went unread.
    """
    word = word.lower()
    out = []
    i = 0
    while i < len(word):
        ch = word[i]
        if ch == "-":
            i += 1
            continue
        if ch == "ʼ":
            out.append("ː" if i and word[i - 1] in UZ_VOWELS else "ʔ")
            i += 1
            continue
        if word[i:i + 2] == "ng":
            # `n` before `gʻ` assimilates to it, and the `gʻ` is still a letter of
            # its own, so only the `n` is consumed here.
            if word[i + 2:i + 3] == "ʻ":
                out.append("ŋ")
                i += 1
                continue
            out.append("ŋɡ" if word[i + 2:i + 3] == "a" else "ŋ")
            i += 2
            continue
        if word[i:i + 2] in UZ:
            out.append(UZ[word[i:i + 2]])
            i += 2
            continue
        out.append(UZ.get(ch, ch))
        i += 1
    return "".join(out)


# Letters that are inside the IPA alphabet and still cannot appear in *Japanese*
# IPA, so seeing one means a Hepburn mora went unconverted rather than that the
# reading is exotic. `u` is the sharp one: Japanese /ɯ/ is never `u`, so a single
# `u` is proof the tail was carried out whole. This is what let `chekkuin` ship --
# `check_alphabet` only knows what is IPA, not what is IPA *for this language*.
ROUTE_FORBIDS = {
    "hepburn": set("ucflqx"),
    # Every lowercase letter Klingon's orthography does not use, and every one of
    # them is legal IPA -- which is the whole reason the gate is needed. `TLH` is a
    # whitelist and an unmatched letter is carried out, so `hol` for `Hol` would
    # otherwise transcribe as `hol`, `Sos` for `SoS` as `ʂos`, and both would pass
    # `check_alphabet`. `p t d` are absent from the list because the table emits them
    # inside `pʰ`, `tʰ`, `tʃ` and `dʒ`.
    "okrand": set("acefghiksyz"),
    # `c`, `q` and `y` are Quenya letters that this table always rewrites -- `c` to
    # `k`, `qu` to `kw`, `y` to `j` -- so one surviving means the letter was not
    # where the table expected it: a bare `q` with no `u` after it, most likely a
    # typo for `qu`.
    "appendix-e": set("cqy"),
    # Every one of these is legal IPA and none of them is a sound Modern Hebrew
    # has, so one surviving means a BGN letter went unconverted: `q` for ק, `y`
    # for י, `c` and `w` for nothing at all. `HE` is a whitelist and an unmatched
    # character is carried out, which is what makes the gate necessary.
    "bgn": set("cqwy"),
    # `c`, `w` and `y` are all legal IPA and none of them is an Uzbek sound. `c`
    # occurs in the orthography only inside `ch`, which `UZ` always rewrites; `w`
    # occurs only in `Wi-Fi`, which is in `LOANWORDS["uz"]`; and `y` is always
    # rewritten to `j`. So one surviving means a letter was carried out unread.
    "uz-g2p": set("cwy"),
    # Every one of these is legal IPA and none of them is a sound Amharic has, so one
    # surviving means a BGN letter went unconverted. `q` and `x` are not letters of
    # this romanisation at all -- BGN writes ቀ as `k’` and Amharic has no velar
    # fricative -- and `y` is always rewritten to `j`. `c` is *not* in the list,
    # because the table emits it inside `tʃ` and `tʃʼ`.
    "bgn-am": set("qxy"),
    # Legal IPA and no sound of Arabic: the vowels e and o, which ALA-LC has no letter
    # for; `p` and `v`, which it writes for پ and ڤ and this pack never does; and `c`
    # and `y`, which the table never emits. `ALA_LC` is a whitelist and an unmatched
    # letter is carried out, so one surviving means a letter went unread.
    "ala-lc": set("ceopvy"),
}


def check_route(ipa, route):
    """The characters `route` should never produce. Non-empty means refuse the row."""
    return sorted(set(ipa) & ROUTE_FORBIDS.get(route, set()))


def check_alphabet(ipa):
    """The characters of `ipa` that are not IPA. Non-empty means refuse the row.

    Decomposed first, because the column is stored NFC and NFC composes a
    nasalisation mark into its vowel wherever a precomposed form exists: espeak's
    Portuguese `ũ` arrives as u + U+0303 and is stored as U+0169. Five vowels do
    that -- ã ẽ ĩ õ ũ -- and `core/respell.js` will need them in its `VOWELS` set,
    because to it they are one character and not a vowel plus a tail.
    """
    return sorted({c for c in unicodedata.normalize("NFD", ipa) if c not in ALPHABET})


# `thaig2p` is a seq2seq decoder with a fixed output cap, and past it it repeats
# the last syllable until it runs out of room -- `ธรรม` becomes
# `tʰam˧.ra˦˥.ma˦˥.ma˦˥.ma˦˥.ma`. It is the only failure here that produces
# plausible-looking garbage rather than nothing, so a word it happens to must take
# its row down with it: this stands in for the syllable and `check_alphabet`
# refuses the row and counts it.
DECODER_STUCK = "…"


def thai_syllables():
    """A cached Thai syllable -> IPA function, so a repeated word costs nothing."""
    from pythainlp.tokenize import syllable_tokenize, word_tokenize
    from pythainlp.util import num_to_thaiword
    from pythainlp.transliterate import transliterate
    cache = {}

    def g2p(unit):
        if unit not in cache:
            raw = [p.strip() for p in
                   transliterate(unit, engine="thaig2p").split(".") if p.strip()]
            stuck = any(raw[i] == raw[i + 1] == raw[i + 2] for i in range(len(raw) - 2))
            cache[unit] = DECODER_STUCK if stuck else "".join(raw).replace(" ", "")
        return cache[unit]

    def one(word):
        out = "".join(g2p(s) for s in syllable_tokenize(word, engine="dict")
                      if any(c.isalpha() for c in s))
        # **A syllable the decoder loops on is usually a syllable it was never
        # meant to be given.** `ธรรม` and `บบ` are dictionary syllables that are
        # not words, and asked for the *word* the same model answers cleanly:
        # `ค่าธรรมเนียม` is `kʰaː˥˩ tʰam˧ nia̯m˧` and `ระบบ` is `ra˦˥ bop˨˩`,
        # which are the three syllables and two syllables the curated Thai sheet
        # writes as `KAH tam-niam` and `ra-bop`. So the unit was the fault rather
        # than the model, and this closes the three rows Thai was refusing --
        # `ค่าธรรมเนียม` twice and `ระบบเติมเงิน` -- without touching the other
        # 746, which never reach this line.
        #
        # The retry is per word, not per row: given the whole string the model
        # loops on `มีค่าธรรมเนียมไหม` and drops a syllable from `ระบบเติมเงิน`,
        # and `word_tokenize` already hands this function the right unit.
        return g2p(word) if DECODER_STUCK in out else out

    def chunk(text):
        # A bare numeral is said as its Thai number word: `2 ชิ้น` is "song chin", and
        # the letters-only filter used to drop the 2 and say only the classifier.
        words = (num_to_thaiword(int(w)) if w.isdigit() else w
                 for w in word_tokenize(text, engine="newmm"))
        return " ".join(filter(None, (one(w) for w in words if any(c.isalpha() for c in w))))
    return chunk



# ------------------------------------------------- Javanese (Latin) -> IPA
# **No espeak voice exists for `jv`, and it does not exist upstream either.** The
# check was the one `ha`'s note prescribes, run against both libraries this build
# can reach: `espeak-ng-data/lang/poz/` holds `id`, `mi` and `ms` and no `jv`, in
# the system 1.50 tree *and* in `espeakng_loader`'s newer bundled one -- the copy
# `uk` and `mr` were found in -- and there is no `jv_dict` in either. So this is
# the `fil`/`ha`/`yo` situation: a table over an orthography rather than a model
# with an error rate. Javanese suits one, the reformed Latin orthography (*Pedoman
# Umum Ejaan Bahasa Jawa Huruf Latin yang Disempurnakan*) being near-phonemic --
# but it has one trap and one allophonic system, and the trap is what a table
# seeded from the neighbours gets wrong.
#
# **The trap is the dental/retroflex series and not the breathy voicing.**
# Javanese contrasts four coronal stops where Indonesian and Malay have two, and
# writes them with digraphs: `t` and `d` are *dental*, `th` and `dh` are
# *retroflex* [ʈ ɖ]. A table copied from `id` or `ms` -- the obvious move, both
# being Latin-script Austronesian neighbours -- reads `th` as t+h and `dh` as d+h,
# or folds all four onto /t/ and /d/, and either way `wutuh` stops contrasting
# with `wuduk` and `tha` with `ta`. So the digraphs are first in the table and
# `longest` finds them.
#
# The contrast costs the corpus **nothing new**: `ʈ` is already in 3,158 cells and
# `ɖ` in 1,853, across the nine Indic packs, so all fifty shipped reader tables
# have a rule for both -- counted in `data/lang/*/*.csv` before this table was
# written rather than assumed. The dental member is written plain `t`/`d` for the
# reason those same Indic packs write theirs plain: U+032A COMBINING BRIDGE BELOW
# is in `vi` and `ar` only, no reader table spells `t̪` differently from `t`, and
# the contrast that matters is carried by the retroflex member.
#
# **The breathy series is deliberately not written, on Hausa's `ɓ` rule.** The
# `b d dh j g` series is phonetically slack- or breathy-voiced with the breath on
# the following vowel -- [b̥ə̤] rather than [bə] -- which needs U+0325 and U+0324,
# and **neither combining mark is anywhere in this corpus**. That is Klingon's
# `ɬ`: a symbol no reader table can spell, bought at the price of fifty rules, to
# keep a phonetic detail the audience cannot read back. The series is written
# plain voiced and the simplification is disclosed in `GRADE["jv"]`.
#
# **The allophony that *is* implemented is the one that changes the word.**
# Javanese spells /a/ one way and says it two: `apa` is [ɔpɔ] and `sabar` is
# [sabar]. A column that wrote `apa` would hand all fifty reader tables the wrong
# vowel on the commonest word shape in the language -- `kula`, `menika`, `sanga`,
# `sedaya`, `basa` -- so the *a jejeg* is derived, together with the ordinary
# closed-syllable laxing it interacts with. Both are stated in every descriptive
# grammar (Horne, *Beginning Javanese*, 1961; Ras, *Inleiding tot het moderne
# Javaans*, 1982; Ogloblin in Adelaar & Himmelmann, *The Austronesian Languages of
# Asia and Madagascar*, 2005):
#
#   1. /i u e o/ are [ɪ ʊ ɛ ɔ] in a closed syllable -- `pinten` [pɪntən],
#      `wonten` [wɔntən], `kénging` [kɛŋɪŋ], `matur` [matʊr].
#   2. final open /a/ and /o/ are [ɔ], and that [ɔ] spreads leftwards through any
#      open syllable holding /a/ or /o/ -- `kula` [kulɔ], `apa` [ɔpɔ], `sanga`
#      [sɔŋɔ], `sedaya` [sədɔyɔ], `loro` [lɔrɔ].
#   3. an open syllable's /o/ is [ɔ] before a *closed* syllable -- `mboten`
#      [mbɔtən], `apotik` [apɔtɪʔ], `laporan` [lapɔran].
#
# **Rule 3 is /o/ and nothing else, and that restriction was measured rather than
# assumed**, which is the only reason it is here at all. Javanese also laxes a
# penult /i u/ in some environment -- `kuping` is [kʊpɪŋ] -- but neither statement
# of it survives its own examples: "before a lax vowel of the same quality" gets
# `kuping` wrong (u before ɪ, not before ʊ), and "before a closed syllable" turns
# `tiyang` [tiyaŋ], `sirah` [sirah] and `mripat` [mripat] into *[tɪyaŋ], *[sɪrah],
# *[mrɪpat]. For /o/ the same statement was run over every word of the finished
# pack that can reach it -- 41 types, `mboten` 59 times, then `obat`, `nomer`,
# `logam`, `apotik`, `kloset`, `dolar`, `koper`, `mobil`, `oktober`, `novèmber`,
# `sowan`, `ojèk`, `lokèt`, `laporan`, `hotèl`, `forint`, `toman` -- and it is
# right on all of them. So /i u/ are **absent and disclosed** rather than
# approximated: `kuping` comes back [kupɪŋ] and `bocah` [botʃah] where careful
# speech has [kʊpɪŋ] and [bɔtʃah]. That is a vowel quality every reader table
# spells with the same letter either way, where the *a jejeg* is a different
# vowel and `mboten` is the pack's fourth commonest word.
#
# **`e` is [ə] and the diacritic is authoritative.** `é` is /e/ and `è` is /ɛ/, as
# every Javanese dictionary marks them (Poerwadarminta, *Baoesastra Djawa*, 1939;
# Robson & Wibisono, *Javanese-English Dictionary*, 2002) and as the pack's `text`
# column writes them -- the decision recorded in tmp/lang/jv/decisions.md section 2. It
# has to be marked, because the three-way /ə e ɛ/ contrast is not recoverable from
# a bare `e`: `sèwu` [sɛwu] and `télu` [telu] are both open syllables. Rule 1
# still applies on top, so a closed syllable is [ɛ] whichever of the two was
# written, which is where most of the marks fall and is why a wrong mark there
# costs nothing.
#
# **A coda `k` is [ʔ]** -- `tindak` [tindaʔ], `pitik` [pɪtɪʔ], `taksih`
# [taʔsɪh]. A final [k] is not a possible Javanese word. "Coda" is read off
# the syllabifier rather than off the next letter, so the `k` of `kloset` and
# `Ukraina`, which opens a cluster, keeps its stop.
#
# **Stress is written, and positionally rather than looked up**, which is
# Hungarian's case and not Filipino's. Javanese stress is not contrastive, so
# there is no lexicon to miss, and it falls on the penult unless the penult holds
# /ə/, in which case it moves to the ultima: `ˈkulɔ`, `səˈdɔyɔ`,
# `pandʒənəˈŋan`. The objection that refused a mark for `ta te pa gu kn` was that
# espeak's placement followed no rule those grammars state; nothing here is read
# off a voice.
JV_G = {
    # Digraphs first (`longest` tries 3, 2, then 1). `dh`/`th` are the retroflex
    # pair the note above is about; `ng` and `ny` are the nasals, and both compose
    # correctly with a following plain letter, so `tangga` is `t a ŋ ɡ a` with no
    # extra rule -- Filipino's own finding for its `ng`. `sy` and `kh` are the two
    # Arabic-loan digraphs (`syarat`, `khusus`).
    "dh": "ɖ", "th": "ʈ", "ng": "ŋ", "ny": "ɲ", "sy": "ʃ", "kh": "x",
    "a": "a", "e": "ə", "é": "e", "è": "ɛ", "i": "i", "o": "o", "u": "u",
    "b": "b", "c": "tʃ", "d": "d", "f": "f", "g": "ɡ", "h": "h", "j": "dʒ",
    "k": "k", "l": "l", "m": "m", "n": "n", "p": "p", "q": "k", "r": "r",
    "s": "s", "t": "t", "v": "f", "w": "w", "x": "ks", "y": "j", "z": "z",
}
JV_VOWELS = "aəeɛiou"
JV_LAX = {"i": "ɪ", "u": "ʊ", "e": "ɛ", "o": "ɔ"}


def jv_units(part):
    """One hyphen-free word as [(grapheme, ipa)]."""
    units, i = [], 0
    while i < len(part):
        grapheme = longest(JV_G, part, i)
        if grapheme:
            units.append((grapheme, JV_G[grapheme]))
            i += len(grapheme)
        elif part[i] == "'":
            units.append(("'", "ʔ"))           # a glottal in casual spelling
            i += 1
        else:
            units.append((part[i], part[i]))   # carried out, so a gate names it
            i += 1
    return units


# The one cluster Javanese opens a syllable with that is not a single consonant:
# a stop or fricative plus a liquid or glide. It has to be in the syllabifier
# rather than special-cased in the /k/ rule, because it moves three answers at
# once -- `Ukraina` is u-krai-na and not *uk-rai-na, so its /k/ is not a coda and
# not a glottal stop, its /u/ is in an open syllable, and its stress is on the
# penult of three syllables rather than of four. Measured over the pack: it fires
# on `Ukraina`, `kloset`, `klosetipun` and `imigrasi` and nowhere else, and
# `Malaysia` (j+s, whose second member is not a liquid) is correctly untouched.
JV_GLIDES = "rlwj"


def jv_syllabify(units):
    """Unit indices grouped into syllables, onset-maximally.

    One consonant between two vowels opens the second syllable, as does a
    `JV_GLIDES` cluster; anything more closes the first.
    """
    nuclei = [i for i, (_, ipa) in enumerate(units) if ipa and ipa[0] in JV_VOWELS]
    if not nuclei:
        return [list(range(len(units)))] if units else []
    starts = [0]
    for prev, n in zip(nuclei, nuclei[1:]):
        onset = 1 if n - prev > 1 else 0
        if n - prev > 2 and units[n - 1][1][0] in JV_GLIDES:
            onset = 2
        starts.append(n - onset)
    bounds = starts + [len(units)]
    return [list(range(a, b)) for a, b in zip(bounds, bounds[1:])]


def jv_part(part):
    """One hyphen-free Javanese word as a list of syllables, already voweled."""
    units = jv_units(part)
    syls = jv_syllabify(units)
    # Coda /k/ is a glottal stop -- `tindak` [tindaʔ], `taksih` [taʔsɪh] -- and
    # "coda" is exactly "last unit of its syllable", which is why this waits for
    # the syllabifier: the /k/ of `kloset` and `Ukraina` opens a cluster.
    for syl in syls:
        if units[syl[-1]][1] == "k":
            units[syl[-1]] = (units[syl[-1]][0], "ʔ")
    # One row per syllable: [unit index of the nucleus, its ipa, closed?, jejeg?].
    # "Closed" is simply "something follows the nucleus inside the syllable".
    # "Jejeg" marks an [ɔ] that came from rule 2 rather than rule 3, because only
    # that one pulls a preceding /a/ with it -- see the spread loop.
    nuclei = []
    for s, syl in enumerate(syls):
        at = next((i for i in syl if units[i][1] and units[i][1][0] in JV_VOWELS), None)
        if at is not None:
            nuclei.append([at, units[at][1], at != syl[-1], False, s == len(syls) - 1])
    for n, (at, ipa, closed, _, last) in enumerate(nuclei):
        if closed and ipa in JV_LAX:
            nuclei[n][1] = JV_LAX[ipa]
        elif last and not closed and ipa in "ao":
            nuclei[n][1:4] = ["ɔ", False, True]       # rule 2, the a jejeg
        elif ipa == "o" and n + 1 < len(nuclei) and nuclei[n + 1][2]:
            nuclei[n][1] = "ɔ"                        # rule 3, /o/ only
    # Leftward spread. An /o/ follows any [ɔ]; an /a/ follows only a jejeg one,
    # because `apotik` is [apɔtɪʔ] and `laporan` [lapɔran] -- the /o/ that rule 3
    # lowered does not pull the /a/ in front of it, where a final open /a/ does.
    for n in range(len(nuclei) - 2, -1, -1):
        if nuclei[n][2] or nuclei[n + 1][1] != "ɔ":
            continue
        if nuclei[n][1] == "o" or (nuclei[n][1] == "a" and nuclei[n + 1][3]):
            nuclei[n][1] = "ɔ"
            nuclei[n][3] = nuclei[n + 1][3]
    for at, ipa, _, _, _ in nuclei:
        units[at] = (units[at][0], ipa)
    return ["".join(units[i][1] for i in syl) for syl in syls]


def jv_to_ipa(word):
    """One Javanese word, lowercased by the caller.

    Each hyphen-separated part is segmented on its own -- `sami-sami`, `apa-apa`,
    `undhak-undhakan` -- because the hyphen is a reduplication boundary and the
    coda rules have to see the end of the first half. The parts are then joined
    with nothing, which is what the orthography says a reduplication is, and carry
    one stress between them, on the penult of the whole.
    """
    syls = [s for part in word.split("-") if part for s in jv_part(part)]
    if len(syls) > 1:
        at = len(syls) - 2
        if "ə" in syls[at]:
            at = len(syls) - 1
        syls[at] = "ˈ" + syls[at]
    return "".join(syls)

# The one pack whose `ipa` column is written by hand rather than derived, so this
# script neither fills it nor owns it. Khmer's column is the broad phonemic analysis
# `tmp/lang/km/SPEC.md` asked its author for, tagged `ipa=km-analysis`; the orthographic
# G2P that would otherwise be its route disagrees with that analysis on 194 of the
# first 277 rows, because Khmer writes no word boundaries and does not write its
# inherent vowel, so the length of that vowel and a long tail of irregular everyday
# words (`អ្នក` is [neəʔ], not [ʔnɑʔ]) need a word-keyed lexicon the pack has not
# got. A route built on the rules alone would replace a hand-written column with a
# worse one, so there is none -- and `route()` below raises on an unknown code
# *before* `build()` looks at whether any row is left to transcribe, which is why
# this is a skip in `main` rather than a branch in `route`. See tmp/notes/khmer.md §9.
AUTHORED = {"km"}
# Languages with nothing to pronounce. Morse is dots and dashes: its `text` is not
# speech, no route exists for it, and every row leaves `ipa` empty by design.
SILENT = {"morse"}


def route(code, chunks):
    """A `chunk -> IPA` function for one language, and the provenance tag naming it.

    `chunks` is every chunk the caller will ask for: the espeak backend costs a
    second to start and the Thai model twelve, so neither is built per row, and
    espeak phonemises the whole batch at once. Shared with `language_name_ipa`,
    which has to put the language names through the same route the column uses or
    the substituted cell would be in a different phonology than the sentence
    around it.
    """
    if code == "ar":
        # Two readers in one pack: the ALA-LC column where a row has one, and the voice
        # where `reads_script` sent it the script instead.
        lexicon = espeak_lexicon(VOICES[code],
                                 [c for c in chunks if ARABIC_SCRIPT.search(c)])
        return (lambda chunk: lexicon[chunk] if chunk in lexicon
                else ala_lc_to_ipa(chunk.lower())), "ala-lc"
    if code in VOICES and code in WORD_AT_A_TIME:
        lexicon = espeak_lexicon(VOICES[code], [w for c in chunks for w in c.split()])
        return lambda chunk: " ".join(lexicon.get(w) or "" for w in chunk.split()), "espeak"
    if code in VOICES:
        # Two languages rewrite their own script before the voice sees it, each for
        # a defect of its own voice: Bengali composes three nukta letters
        # (`bn_compose`) and Odia writes ୱ as ଵ (`or_espeak`). Both are the identity
        # for every other language -- those sequences occur in no other pack, in no
        # registry file and in no override -- so the dispatch is by code rather than
        # applied to everything.
        pre = {"bn": bn_compose, "or": or_espeak}.get(code, lambda text: text)
        lexicon = espeak_lexicon(VOICES[code], [pre(c) for c in chunks])
        return (lambda chunk: lexicon.get(pre(chunk))), "espeak"
    if code == "th":
        return thai_syllables(), "thaig2p"
    if code == "zh-Hans":
        # Lowercased for the same reason the other two table routes are: a capital
        # is orthography, not sound. `dragonmapper` tolerates one on an initial
        # (`Zhōngwén`) and refuses one on a bare vowel, so `Ālābóyǔ` and `Éyǔ` --
        # Chinese for Arabic and Russian -- were the only two language names in the
        # matrix with no transcription.
        return lambda chunk: " ".join(pinyin_to_ipa(w.lower())
                                      for w in chunk.split()), "pinyin"
    if code == "ja":
        return lambda chunk: " ".join(hepburn_to_ipa(w.lower())
                                      for w in chunk.split()), "hepburn"
    if code == "ko":
        return lambda chunk: " ".join(rr_to_ipa(w.lower()) for w in chunk.split()), "rr"
    if code == "tlh":
        # **Not lowercased**, unlike the three routes above: Klingon's orthography is
        # case-significant and `q`/`Q` is a minimal pair. See `TLH`.
        return lambda chunk: " ".join(tlh_to_ipa(w) for w in chunk.split()), "okrand"
    if code == "qya":
        return lambda chunk: " ".join(qya_to_ipa(w) for w in chunk.split()), "appendix-e"
    if code == "he":
        # Lowercased like the other romanisation routes: a capital in this column is
        # a sentence opening, not a sound.
        return lambda chunk: " ".join(he_to_ipa(w.lower()) for w in chunk.split()), "bgn"
    if code == "am":
        # Lowercased like the other romanisation routes: a capital in this column is
        # a sentence opening, not a sound. Amharic has no case of its own.
        return lambda chunk: " ".join(am_to_ipa(w.lower())
                                      for w in chunk.split()), "bgn-am"
    if code == "fil":
        # Reads `row["text"]` itself, not a romanisation column -- see the comment
        # above `FIL_WORDS` for why `fil` is in neither `ROMANISED` nor `NON_LATIN`.
        return lambda chunk: " ".join(fil_to_ipa(w.lower()) for w in chunk.split()), "fil-g2p"
    if code == "lo":
        # Reads `row["text"]` itself, like `fil` and `ha` and unlike the six
        # romanisation routes -- but `lo` *is* in `NON_LATIN`, because Lao text is
        # Lao script and the Latin gate has something to check. **Not lowercased**,
        # because Lao is caseless and `.lower()` would be a no-op that implies
        # otherwise.
        # A word with no Lao character in it is skipped rather than read: the only
        # ones that arise are `language_name_ipa`'s fallbacks, where ICU has no Lao
        # display name and `languageName` answers with the bare code -- `qya`, which
        # is a CLDR subject and not a display locale. `core/pack.js` blanks that cell
        # for exactly the same reason, and `build_ipa.py` has refused the fallback
        # all along; a Lao G2P asked to read `qya` would invent a Lao word.
        return (lambda chunk: " ".join(lao_to_ipa(w) for w in chunk.split()
                                       if any("\u0e80" <= c <= "\u0eff" for c in w)),
                "lo-g2p")
    if code == "ha":
        # Reads `row["text"]` itself, not a romanisation column -- see the note
        # above `HA` for why `ha` is in neither `ROMANISED` nor `NON_LATIN`.
        return lambda chunk: " ".join(ha_to_ipa(w.lower()) for w in chunk.split()), "ha-g2p"
    if code == "yo":
        # Reads `row["text"]` itself, not a romanisation column -- Standard Yoruba
        # orthography is the script this table reads, the same shape of fact `ha`
        # and `fil` are in neither `ROMANISED` nor `NON_LATIN` for.
        return lambda chunk: " ".join(yo_to_ipa(w.lower()) for w in chunk.split()), "yo-g2p"
    if code == "jv":
        # Reads `row["text"]` itself, not a romanisation column -- `jv` is in
        # neither `ROMANISED` nor `NON_LATIN`, for `fil`'s, `ha`'s and `yo`'s
        # reason: the script the pack's `text` column uses *is* the alphabet this
        # table reads, so there is no separate romanisation to prefer and no
        # wrong-script loanword for `latin_survives` to catch.
        return lambda chunk: " ".join(jv_to_ipa(w.lower())
                                      for w in chunk.split()), "jv-g2p"
    if code == "ka":
        # Reads `row["text"]` itself, like `lo`, `ha`, `yo` and `fil` and unlike the
        # six romanisation routes -- and `ka` *is* in `NON_LATIN`, because Georgian
        # text is Mkhedruli and the Latin gate has something to check. **Not
        # lowercased**: Mkhedruli is caseless and `.lower()` would be a no-op that
        # implied otherwise. A word with no Mkhedruli character in it is skipped
        # rather than read, for Lao's reason exactly: the only ones that arise are
        # `language_name_ipa`'s fallbacks, where ICU has no Georgian display name and
        # `languageName` answers with the bare code, and a Georgian G2P asked to read
        # `qya` would invent a Georgian word.
        return (lambda chunk: " ".join(ka_to_ipa(w) for w in chunk.split()
                                       if any("\u10d0" <= c <= "\u10ff" for c in w)),
                "ka-g2p")
    if code == "uz":
        # Reads `row["text"]` itself, like `fil`, `ha` and `yo` -- Uzbek's own
        # script is Latin, so there is no romanisation column and `uz` is in
        # neither `ROMANISED` nor `NON_LATIN`. Lowercased for the reason the other
        # table routes are: a capital is orthography, not sound.
        return lambda chunk: " ".join(uz_to_ipa(w) for w in chunk.split()), "uz-g2p"
    raise SystemExit(f"no route for {code}")


def pinyin_to_ipa(word):
    """One Pinyin word. dragonmapper spaces out the syllables of a polysyllabic
    word; they are joined back up so the IPA has the same word boundaries the
    Pinyin column does, and `core/respell.js` hyphenates within a word."""
    from dragonmapper import transcriptions
    try:
        return transcriptions.pinyin_to_ipa(word).replace(" ", "")
    except Exception:
        return word                               # fails check_alphabet


# ------------------------------------------------------------- language names
NAMES = DATA / "registry/language-names.csv"


def cldr_names(codes):
    """`Intl.DisplayNames` for every (locale, subject) pair, asked of node.

    Source for the bundled written names and their pronunciations. A sentence
    names the subject's base language (Chinese) even when the sheet specifies a
    script (Simplified Chinese). Only accept words returned in the requested
    locale, since ICU can fall back to a different language.
    """
    script = """
      const codes = JSON.parse(process.argv[1]);
      const out = {}, own = [];
      for (const locale of codes) {
        const names = new Intl.DisplayNames([locale], { type: 'language' });
        // Whether ICU has display data *for* this locale, as against display data
        // about it. Both new languages are in CLDR as subjects and neither is a
        // display locale, so asking either of them for a name silently answers in
        // English -- see `language_name_ipa`.
        if (names.resolvedOptions().locale.split('-')[0] === locale.split('-')[0]) {
          own.push(locale);
        }
        out[locale] = {};
        for (const subject of codes) {
          const base = subject.split('-')[0];
          out[locale][subject] = names.of(base) || base;
        }
      }
      console.log(JSON.stringify({ names: out, own }));
    """
    done = subprocess.run(["node", "-e", script, json.dumps(codes)],
                          capture_output=True, text=True, check=True)
    got = json.loads(done.stdout)
    return got["names"], set(got["own"])


def language_name_ipa(locales, subjects, rows, names, cldr_locales):
    """{(locale, bcp47): ipa} for one language naming another, with no entry at all
    for a pair its route refuses.

    Up to 272 strings rather than the 17 `{target}` needed, because a `{source}`
    cell is the target's sentence naming the *reader's* language: `Parlez-vous
    {source} ?` wants French's word for each of the other sixteen. Every pair is
    needed -- both `{source}` concepts ship in all seventeen packs -- and the
    17 diagonal entries `{target}` already uses fall out of the same loop, so this
    owns the whole column rather than adding to it.

    Through the language's own route, so the substituted name is in the same
    phonology as the sentence it lands in: the romanised packs read their
    `romanization` cell, which is hand-written, and the rest read the name in its own
    script, as Arabic does for the one name it has not romanised. A pair the route refuses gets an empty cell, and
    `fillLanguageSlots` then blanks the whole `ipa` rather than printing a sentence
    with a hole where the language should be -- which is the blank respelling these
    rows print today, so nothing regresses.
    """
    written = {}
    for locale in locales:
        # What to phonemise, per subject. A pack read off a romanisation reads the
        # registry's own `romanization` cell -- one column here where the corpus has
        # one per system, because a language names another in only one of them --
        # and the rest read the name, CLDR's unless the registry overrides it.
        text = {}
        for subject in subjects:
            # No sentence asks a stranger whether they speak Morse, so its name is
            # never substituted and gets no cell -- the same emptiness as a refusal.
            if subject in SILENT:
                continue
            row = rows.get((locale, subject), {})
            # **A locale ICU cannot display in gets no fallback at all.** `tlh` and
            # `qya` are in CLDR as subjects and in neither case as a display locale,
            # so `Intl.DisplayNames(['qya'])` resolves to English and answers
            # "Greek", "Japanese", "Swahili" -- names that are not Quenya words. Run
            # through the Quenya route those came out as `ɡrˈeek`, `japanˈese`,
            # `swˈahili`: legal IPA, correctly stressed by Appendix E's rule, and
            # wrong in the one way this column cannot afford, since `fillLanguageSlots`
            # would have substituted them into a Quenya sentence. So for these
            # locales the registry's own `name` is the only source, and a subject it
            # has no name for gets no cell -- which is what an empty `ipa` already
            # means everywhere else here.
            cldr = names[locale][subject] if locale in cldr_locales else ""
            roman = row.get("romanization", "")
            name = (row.get("name") or cldr if reads_script(locale, roman) else roman) or ""
            if name and locale == "ko":
                # RR read against the Hangul it romanises, which for every name but
                # 한국어 is CLDR's rather than the registry's: `yeongeo` is 영어, so
                # the `ng` is /ŋ/, while `hangugeo` is 한국어 and its `ng` is not.
                name = ko_romanization(names[locale][subject], name) or ""
            text[subject] = name
        written.update({(locale, subject): ipa
                        for subject, ipa in phonemise_names(locale, text).items()})
    return written


def phonemise_names(locale, texts):
    """{key: ipa} for short proper names in one language, through its own route, with
    no entry for a name the route refuses. The language names and the country names
    are the same problem, and this is it."""
    # Keyed on what `pieces` produces and not on the name, because that is what
    # `transcribe` will be asked for: `espeak_lexicon` is a dict, so a name
    # `clean` trims would miss its own entry and come back empty.
    parts = {key: pieces(name) for key, name in texts.items() if name}
    transcribe, method = route(locale, [v for one in parts.values()
                                        for kind, v in one if kind == "text"])
    written = {}
    for key, one in parts.items():
        # A name this route cannot read is refused, not a crash: CLDR's names are not
        # written for the Lao parser, and an authored row still fails loudly upstream.
        try:
            ipa = assemble([(kind, normalise(transcribe(value) or "", locale, value)
                             if kind == "text" else value)
                            for kind, value in one])
        except ValueError:
            continue
        ipa = unicodedata.normalize("NFC", re.sub(r"\s+", " ", ipa).strip())
        if ipa and not check_alphabet(ipa) and not check_route(ipa, method):
            written[key] = ipa
    return written


COUNTRIES = DATA / "countries"


def country_ipa(locale, rows):
    """{region: ipa} for one language's country names -- the form its "I am from"
    frame takes where the file gives one, else the name -- read as the language names
    are: the romanised packs off their `romanization` cell, the rest off the script."""
    text = {}
    for row in rows:
        said = row["insert"] or row["name"]
        if not reads_script(locale, row["romanization"]):
            said = row["romanization"]
            if said and locale == "ko":
                said = ko_romanization(row["insert"] or row["name"], said) or ""
        text[row["region"]] = said
    return phonemise_names(locale, text)


def build_countries(codes, check, stale):
    """The `ipa` column of data/countries/<code>.csv for `codes`, owned the way the
    corpus column is: a name the route stops reading loses what the last run wrote.
    Returns the IPA written, for the font check."""
    written = []
    for code in codes:
        path = COUNTRIES / f"{code}.csv"
        if not path.exists():
            continue                     # a language CLDR does not speak
        header, rows = load_rows(path)
        columns = header[1]
        ipa = country_ipa(code, [dict(zip(columns, fields)) for _, fields in rows])
        region, cell = columns.index("region"), columns.index("ipa")
        for index, (line, fields) in enumerate(rows):
            value = ipa.get(fields[region], "")
            if fields[cell] != value:
                fields[cell] = value
                rows[index] = (None, fields)
        written.extend(ipa.values())
        refused = sorted(r for r, fields in ((f[region], f) for _, f in rows) if not fields[cell])
        if refused:
            print(f"{code}: no IPA for {len(refused)} country name(s): {' '.join(refused)}")
        text = write_rows(header, rows)
        if text == path.read_bytes().decode("utf-8"):
            continue
        if check:
            stale.append(str(path.relative_to(ROOT)))
        else:
            path.write_bytes(text.encode("utf-8"))
    return written


def load_names():
    """The registry keyed on (locale, bcp47), and its header, in file order."""
    with NAMES.open(encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        if not reader.fieldnames:
            raise ValueError(f"{NAMES} has no header")
        return list(reader.fieldnames), {(r["locale"], r["bcp47"]): r for r in reader}


def write_names(header, rows, ipa, locales):
    """The registry as text, with the `ipa` cell of every row whose locale is in
    `locales` set from `ipa`.

    Owning the column for a locale rather than only adding to it, the same way the
    corpus pass does: a pair the route stops being able to read has to lose the
    value the last run left behind. A pair `ipa` has nothing for keeps whatever else
    its row holds -- a `name` override, a romanisation -- and a pair with no row at
    all only gets one if there is an `ipa` to put in it, so the file never grows a
    row of five empty cells.
    """
    for key, row in rows.items():
        if key[0] in locales:
            row["ipa"] = ipa.get(key, "")
    for key, value in ipa.items():
        rows.setdefault(key, dict.fromkeys(header, ""))["ipa"] = value
    out = io.StringIO(newline="")
    writer = csv.DictWriter(out, header, lineterminator="\n",
                            extrasaction="ignore")
    writer.writeheader()
    for key in sorted(rows):
        row = dict(rows[key], locale=key[0], bcp47=key[1])
        writer.writerow(row)
    return out.getvalue()


# ------------------------------------------------------------------ the corpus
def load_rows(path):
    """(header, [(line, fields)]) with every line kept as it was written.

    Byte-exact round-tripping matters here and a whole-file rewrite does not give
    it: four Arabic note rows are quoted on disk for a U+060C Arabic comma, which
    `csv.QUOTE_MINIMAL` would not quote. Keeping the original line for every row
    this script does not touch makes the diff exactly the cells that changed.
    """
    raw = path.read_bytes().decode("utf-8")
    lines = raw.split("\r\n")
    if lines and lines[-1] == "":
        lines.pop()
    # A caller clears the original line when it edits the parsed fields.
    rows: list[tuple[str | None, list[str]]] = [
        (line, next(csv.reader([line]))) for line in lines
    ]
    return rows[0], rows[1:]


def write_rows(header, rows):
    """The file back as text: every untouched line verbatim, the rest re-serialised."""
    out = io.StringIO(newline="")
    writer = csv.writer(out, lineterminator="\r\n")
    out.write(header[0] + "\r\n")
    for line, fields in rows:
        if line is None:
            writer.writerow(fields)
        else:
            out.write(line + "\r\n")
    return out.getvalue()


def provenance_with(provenance, method):
    """`provenance` with its `ipa=` element set to `method`, or dropped if None."""
    parts = [p for p in provenance.split(";") if p and not p.startswith("ipa=")]
    return ";".join(parts + ([f"ipa={method}"] if method else []))


def ipa_method(provenance):
    for part in provenance.split(";"):
        if part.startswith("ipa="):
            return part[len("ipa="):]
    return ""


# --------------------------------------------------------------------- grading
# What a reviewer should expect per language, from `content/RESPELL-PILOT.md` §9
# and from the two things this script can measure: whether the route is a mechanical
# transform of already-reviewed data, and how often its syllable count disagrees
# with the hand-written respelling of the same row.
GRADE = {
    "zh-Hans": ("A", "mechanical transform of the reviewed Pinyin column; tone sandhi not applied"),
    "ja": ("A", "mechanical transform of the reviewed Hepburn column; the 49% is 74% final /ɯ/ devoicing"),
    "ko": ("A-", "reviewed RR read against the Hangul's own blocks; no cross-boundary tensification"),
    "es": ("A", "es-419, near-phonemic; 72% -> 97% once the curator's /j/ hiatus is allowed for"),
    "it": ("A", "near-phonemic; stress 98.2%, and this curator keeps the medial glide. "
           "espeak's two notations for a geminate are folded to the doubled one, which is "
           "what Italian orthography writes and what survives a reader table: +1.0 point "
           "exact and +1.4 loose against the curated sheet, on 158 rows"),
    "id": ("A", "near-phonemic; stress 92.3%"),
    "sw": ("A", "near-phonemic; the syllable gap is prenasalised onsets (n-JEE-ah), a reader's rule"),
    "de": ("A", "shallow and stress 92.6%; the coda-r rows this build refused are repaired in REPAIR"),
    "el": ("A", "shallow in the direction that matters: Greek spelling is many-to-one for /i/ and /o/ "
           "but reading it is deterministic, and the accent marks the stress. No curated sheet, so "
           "the syllable column is blank; the two espeak artefacts are repaired above"),
    "hu": ("A", "phonemic orthography read one word at a time, and stress is positional rather "
           "than looked up -- first syllable, always, written by hu_stress -- so the one thing "
           "espeak gets wrong for every other language cannot be wrong here. No curated sheet, so "
           "the syllable column is blank; the three artefacts are repaired above. What is left is "
           "assimilation espeak declines to apply across a morpheme boundary: `nagysebessegu` and "
           "`egyszeru` come back read off the spelling rather than as [nɑccɛ-] and [ɛccɛryː], and "
           "a geminate before a consonant is shortened on some rows (`jobbra`, `mellkasi`) and not "
           "others. All three are careful-speech readings rather than errors"),
    "tlh": ("A", "a letter-by-letter table over TKD section 1.1's own descriptions, so the "
            "only thing that can be wrong here is the table -- and it is 26 entries long "
            "over a five-vowel, twenty-one-consonant inventory with a strict CV(C) syllable "
            "canon. Two things are deliberately absent. Stress is not written at all: TKD "
            "1.3 states it over morphology (the stem of a verb, the last syllable of a "
            "noun's stem, and any syllable ending in a glottal stop) and this column carries "
            "no morphological analysis, so a partly-right mark would capitalise some rows and "
            "not others for every reader whose table uses caps. And /t\u0361\u026c/ is written "
            "t\u026c, which is correct and which nothing else in the corpus has -- it is "
            "the phoneme that made every one of the other nineteen tables grow a rule, "
            "and no table has a rule for the cluster itself: phonemesOf splits it into "
            "/t/ + /\u026c/ before any rule is consulted, so each reader spells it with "
            "its own two, under its own slot conditions"),
    "qya": ("A", "a letter-by-letter table over The Lord of the Rings Appendix E, checked "
            "against Eldamo's own Late Quenya phoneme inventory, which lists each consonant "
            "with the orthography that writes it. Stress is the only fully mechanical stress "
            "rule in this file -- Appendix E states it as a function of syllable count and "
            "syllable weight and nothing else -- and `qya_weight` reproduces Eldamo's four "
            "worked examples exactly. The one judgement in it is that the palatal digraphs "
            "count as one consonant for weight while being spelt C+j, which is stated in "
            "`QYA_C`"),
    "lo": ("C+", "a hand-authored orthography-to-IPA rhyme table, because there is no "
           "espeak `lo` voice in *either* library -- neither the system 1.50 nor "
           "`espeakng_loader`'s 1.52 lists one, and `espeak-ng-data/lang/tai/` holds "
           "only Shan, so unlike Burmese there was nothing to probe and nothing to "
           "distrust. The **segmental** derivation is near-exact and the grade is not "
           "limited by it: Lao orthography was reformed in the twentieth century to be "
           "read directly, so initial, vowel, length and final all fall out of a "
           "four-slot parse with no schwa deletion, no inherent vowel and no "
           "positional voicing -- the three things that cap the Indic grades. What "
           "caps this one is the **tone**, which is derived rather than read: Lao "
           "writes it as consonant class x syllable type x vowel length x tone mark, "
           "and the table used here (the fifteen cells of Wikipedia's *Indication of "
           "tones*, mapped onto Osatananda 1997 p.40's Chao letters for Vientiane) is "
           "contested in two ways. **The count is contested** -- Hoshino & Marcus give "
           "Lao six lexical tones where Brown 1965 and Osatananda 1997/2015 give "
           "Vientiane five, and five is what is written. **And one of the fifteen "
           "cells is contested**: for a low-class consonant with a short vowel this "
           "table gives mid `˧`, where the same article's *checked syllables* table "
           "gives ຮັກ 'love' as Low. The five bars are U+02E5..02E9 only, so the "
           "notation costs no other reader a rule and `core/respell.js` strips it for "
           "the forty tables whose `policy.tone` is `drop`. Two smaller weaknesses: "
           "ຍ is read /ɲ/ everywhere, which is right initially and is what the "
           "orthography says in Pali loans like ອາຍຸ where a Vientiane speaker may say "
           "/j/; and a short open syllable is given the glottal coda /ʔ/ that Lao does "
           "not write, which is phonetically right and is what keeps ຈະ from merging "
           "with ຈາ in every reader's respelling"),
    "am": ("A-", "a letter-by-letter table over BGN/PCGN 1967 for Amharic, read in "
           "reverse -- the standard says of itself that its letters reflect modern "
           "Amharic pronunciation, and read this way it is very nearly a phonemic "
           "notation, so the only thing that can be wrong is the table and it is 32 "
           "entries over a seven-vowel, twenty-eight-consonant inventory. **The "
           "weakness is gemination and it is the whole of the weakness.** Amharic "
           "geminates phonemically -- አለ is both `ala` \"he said\" and `alla` \"there "
           "is\", one and the same fidal string -- and neither the script nor espeak "
           "writes it, so it is *authored* in the romanisation column rather than "
           "derived from anything, which makes it exactly as good as the source behind "
           "each row and no better. It is the pack's weakest claim, it is the second "
           "thing a fluent speaker should read, and unlike most weaknesses of this "
           "kind it is visible on the artifact: the doubled letter prints in the "
           "romanisation column beside the word. The sixth-order vowel is the same "
           "shape of claim and a much safer one, because the standard's own Note 1 "
           "asks for it (`i` where the vowel is pronounced and nothing where it is "
           "not) and the syllable-structure rule behind it is exceptionless: ስንት is "
           "/sɨnt/ and ገንዘብ is /ɡənzəb/, where espeak gives `sˈɨnɨt` and `ɡˈənɨzəb`. "
           "Two things are deliberately *not* in the column. Stress: Amharic "
           "prominence is not contrastive and is written by neither orthography, so "
           "nothing is marked, which is Persian's, Tamil's, Telugu's and Gujarati's "
           "decision. And the intervocalic [β] allophone of /b/, which espeak does "
           "emit (አበባ `ʔˈaβəβa`) and which is real Amharic phonetics -- folded to /b/, "
           "because this column is broad everywhere else and `β` has a rule in five "
           "of thirty-eight reader tables"),
    "he": ("A-", "a letter-by-letter table over the BGN/PCGN 2018 agreement, which is "
           "the Academy of the Hebrew Language's own 2006/2011 transliteration read in "
           "reverse -- so the only thing that can be wrong is the table, and it is 31 "
           "entries over a five-vowel, twenty-consonant inventory. Two things are "
           "authored rather than derived and both are named departures from BGN: the "
           "stress, which is lexical in Hebrew and written by neither orthography, is "
           "carried by an acute on the non-final case and is therefore only as good as "
           "the pack's own word list (137 of 1,033 forms are marked, and two positions "
           "-- a final furtive patach and the `-ayim` dual -- are rule-derived rather "
           "than listed); and `ey`, because BGN writes [ej] as `e`. The known weakness "
           "is the shva: BGN note 3 resolves it by a morphological test this cannot "
           "perform, so the rule here is `e` word-initially and nothing elsewhere, and "
           "the twelve forms where Modern Hebrew disagrees (`solela`, `tikhtevu`, "
           "`umetsiot`) are corrected in the pack's own word list. It also means the "
           "column writes the careful `seliẖa` where Israelis say [sliˈχa], which is "
           "what BGN prescribes and is one syllable more than colloquial speech"),
    "fa": ("B+", "espeak has a Persian voice and it is much better than the Arabic one, for a "
           "structural reason rather than a lucky dictionary: Persian writes /i u ɑ/ with the "
           "letters ی و ا, so the three vowels Arabic leaves to a guess are on the page, and only "
           "/a e o/ are unwritten. Probed on fifty words chosen for exactly that ambiguity -- مرد "
           "گل سفر نظر گم پر تند خشک جلو عقب شکم نسخه -- the vowel is right in every one. Two "
           "artefacts are repaired in REPAIR above (`q1`, and the spelling-driven length mark) and "
           "after them the output is clean IPA. Three weaknesses, in order. **Stress is not "
           "written at all** and that is a decision, not a gap: see STRESS above. **ق and غ are "
           "both `q`**, which is the Tehrani merger and is right for the sound but drops the "
           "voicing, so Persian's uvular and Arabic's spell the same in every reader's column. "
           "**And the ezāfe is only as good as the pack**: the linking /e/ is not in the script, "
           "espeak does not insert it -- `آب معدنی` comes back `ɑb maʔdani` where Persian says "
           "*āb-e ma‘dani* -- so this pack writes the kasra U+0650 on the host word wherever an "
           "ezāfe is required, which makes espeak produce the vowel every time (`آبِ معدنی` -> "
           "`ɑbe maʔdani`, verified on sixteen constructions). A row that forgets the kasra loses "
           "one vowel silently, which is what a reviewer should grep for first"),
    "pl": ("A", "near-phonemic orthography, and the one language in this file whose "
           "stress espeak cannot get wrong: Polish stress is positional and "
           "exceptionless -- the penultimate syllable, always -- so the thing espeak "
           "misses for German, Turkish, Hindi and French cannot be missed here, and "
           "it is looked up rather than derived only because espeak already agrees. "
           "The four learned words Polish stresses on the antepenult (`gramatyka`, "
           "`fizyka`, `matematyka`, `uniwersytet`) are the whole exception list and "
           "none is in this corpus. Probed on the four things Polish orthography is "
           "*not* transparent about, and espeak has all four: final devoicing "
           "(`chleb` -> xlɛp), voicing assimilation across a cluster (`prosba` -> "
           "prɔʑba, `takze` -> taɡʐɛ), the nasal letters before a stop, which are "
           "vowel plus a homorganic nasal rather than a nasal vowel (`zab` -> zɔmp, "
           "`kat` -> kɔnt), and the devoicing of `w` after a voiceless consonant "
           "(`twoj` -> tfuj). The known weakness is that it merges `trz` with `cz` "
           "and `drz` with `dz-dot` -- `trzy` and `czy` both come back tʂɨ -- which "
           "is a merger careful Polish also makes, so it is the orthography's "
           "ambiguity rather than espeak's, and it costs the corpus nothing because "
           "The one thing it writes that the corpus did not already have is the "
           "palatalisation as a modifier letter -- `nie` comes back as a palatal "
           "nasal carrying U+02B2, `kwiat` as kfʲat, `pogotowie` as pɔɡɔtɔvʲɛ -- and "
           "of those units only the one on the palatal nasal was new, because the "
           "other seven are already in the corpus from Russian. It is folded out in "
           "REPAIR above, on the grounds that a palatal nasal carrying a "
           "palatalisation mark is redundant by definition; after the fold this "
           "column is 50 phonemes and every one of them was already in the corpus, "
           "so Polish costs the other twenty-three reader tables no edit at all. No "
           "curated sheet, so the syllable column is blank"),
    "cs": ("A", "near-phonemic orthography, and the same Polish/Hungarian argument for "
           "stress: Czech's is positional and exceptionless -- the first syllable, "
           "always -- so it is looked up rather than derived, and every probe agrees, "
           "long words and proclitic fusion included (`ˈaʊtomˌobil`, `do domu` -> "
           "`dˈodomu`). Probed on the four things Czech orthography is not transparent "
           "about. Voicing assimilation across a cluster is mostly right (`sbírka` -> "
           "`zbˈiːrka`, `prosba` -> `prˈozba`, `svatba` -> `svˈadba`, `pod stromem` -> "
           "`pˈotstromem`) with one systematic, repaired exception: word-initial/-medial "
           "`kd` never voiced to [ɡd] on any of `kdo/kde/kdy/kdyby/nikdo/nikdy` before "
           "`REPAIR[\"cs\"]`. ř devoicing after a voiceless consonant is right (`tři` -> "
           "`tr̝̊i`, `přes` -> `pr̝̊es`), and the voiceless ring is folded out in REPAIR "
           "because the alternation is automatic and Czech spelling does not mark it "
           "either. Syllabic r/l are right on every inflected form probed (krk, prst, "
           "smrt, srp, trh, vlku, vlkodlak, vlna, plný, plzeň), with one dictionary-level "
           "defect rather than a mechanism failure: the bare headwords `vlk` (wolf) and "
           "`plch` (dormouse) are spelled out letter-by-letter in isolation regardless of "
           "context, and neither word is in this pack. No curated sheet, so the syllable "
           "column is blank, and this grade is a spot-check rather than a corpus-wide "
           "measurement, the same honest bar Dutch's and Romanian's entries set"),
    "pa": ("B", "espeak has a Punjabi voice and it does the one thing this language is "
           "here to prove, in one direction of two. **Punjabi tone is the residue of the "
           "lost voiced aspirates and the script still writes the old letters**, so the "
           "`ipa` column is the only column in a Punjabi row that can carry it -- `text` "
           "writes ਘ and `romanization_iso15919` transliterates that as `gha`, and the "
           "word is [ko˩ɽa]. **Word-initially the voice gets it right and was probed on "
           "all five letters before it was trusted**: ਘੋੜਾ, ਘਰ, ਝੂਠ, ਢੰਗ, ਧੰਨਵਾਦ, ਭਾਰਤ all "
           "come back voiceless, unaspirated and tone-marked, and all 20 such words in "
           "the pack got the mark -- no lexicon miss of Tamil's kind. The tone itself "
           "arrives as an ASCII `+`, which is not IPA and is folded to `˩` in REPAIR. "
           "**Non-initially the voice does not do it at all**, which is the single largest "
           "thing repaired here: ਦੁੱਧ comes back `dˈʊdʰ` and ਲਾਭ `lˈabʰ`, keeping a voiced "
           "aspirate modern Punjabi does not have, on 27 words -- so `pa_tone` writes the "
           "high tone on the preceding vowel instead, which is what the language does. "
           "The voice is internally inconsistent about the same sound, applying the merger "
           "in one position and not the other, which is what makes this an omission rather "
           "than a transcription choice. Three further defects, all repaired and all "
           "measured over the 886 distinct words of the finished pack rather than over "
           "probes. **The subjoined ਹ is written as an [h]** -- ਪੜ੍ਹ `pˈʌr.h`, ਕੱਲ੍ਹ "
           "`kˈʌllh`, 18 words -- where it is silent and marks tone; the output alone "
           "cannot tell it from the real [ɦ] of ਨਹੀਂ, so `pa_tone` takes the source text, "
           "which is `te_anusvara`'s and `el_stress`'s contract. **The tippi/bindi is "
           "written as vowel nasalisation before a stop on 67 words and as a homorganic "
           "nasal consonant on others of identical structure** (ਪੰਜ `pˈʌnɟ` against ਅੰਦਰ "
           "`ˈʌ̃dəɾ`), so `pa_nasal` regularises it in the direction the voice itself uses "
           "elsewhere. **And the addak is written as a length mark on some words and a "
           "doubled consonant on others** (ਅੱਖਰਾਂ `ˈʌkʰːəɾˌã` against ਇਕੱਠੇ `ɪkˈʌʈʰʈʰe`), "
           "which matters because Punjabi gemination is phonemic -- ਪਤਾ against ਪੱਤਾ -- and "
           "`ː` has a map-to-nothing rule in most reader tables. What is left un-repaired "
           "and is the reason this is a B rather than higher: **stress is not written at "
           "all** (see STRESS[\"pa\"] -- espeak's is the first syllable on 72% of the 671 "
           "polysyllables and follows no rule Punjabi grammars state, and this column "
           "already carries prominence as tone); **the aspiration of a doubled aspirate is "
           "left on both halves** on the one word that has it, ਇਕੱਠੇ; **[ɦ] between vowels "
           "is left as a full [h]** on words like ਨਹੀਂ and ਵਿਹੜਾ, where much of Punjab says "
           "[nə́ĩ] with a tone and no consonant, because that reduction is variable and the "
           "careful reading is the one a stranger will be understood saying; and there is "
           "**no curated sheet for Punjabi**, so this grade is a spot-check and a "
           "mechanical audit rather than a corpus-wide measurement against a reviewer, "
           "which is the same honest bar Czech's, Dutch's and Romanian's entries set"),
    "gu": ("B+", "espeak-ng's Gujarati voice is in this build's *system* 1.50 tree, so this "
           "column is library-independent and settles with either pass of the two-pass "
           "`--check` the `uk` comment in VOICES describes. It is the second-best Indic "
           "reading in this file after Tamil's, and for the same kind of structural reason "
           "rather than a lucky dictionary: **Gujarati orthography is shallow in almost "
           "everything the corpus needs**. Voicing and all four stop series are written, "
           "every vowel except the inherent one is written, and the two things the letters "
           "*do* leave to the reader are exactly the two the voice gets right. **The "
           "word-final inherent vowel is deleted**, categorically and correctly -- ઘર "
           "`ɡʰʌɾ`, હાથ `haːtʰ`, પુરુષ `puɾuʂ`, ઔષધ `ɔʂʌdʰ`, પાસપોર્ટ `paːspoːɾʈ` -- which "
           "is the one thing Hindi's own voice is graded C for getting wrong. And **the "
           "anusvara's split is implemented**: a homorganic nasal consonant before a stop "
           "(પંજો `pʌɲɟoː`, રંગ `ɾʌŋɡ`, ઠંડી `ʈʰʌɳɖi`, પલંગ `pəlʌŋɡ`) and vowel "
           "nasalisation elsewhere (હું `hũ`, છું `cʰũ`, નહીં `nʌhĩ`), which is what "
           "`te_anusvara` had to be written by hand to supply for Telugu and what "
           "`pa_nasal` had to regularise for Punjabi. **ઝ comes back `z`, and that is "
           "right rather than a merger to repair**: Gujarati's historical /dʒʰ/ has gone to "
           "[z] in the modern standard -- ઝાડા [zaːɖaː], ઝડપી [zəɖpi] -- and the same "
           "letter is what writes loan /z/ (સાઇઝ, ઝ્લોટી), so the pack contains no `ɟʰ` at "
           "all and the four-way series has a real hole at the palatal. Eight things are "
           "repaired in REPAIR[\"gu\"] and every one was counted over the finished column "
           "first; the largest is `ʌ̃` -> `ã` on 120 cells, which is the locative "
           "postposition `-માં` and which no reader table has a rule for. "
           "What is left un-repaired, and is the reason this is B+ rather than higher. "
           "**Stress is not written at all** (see STRESS[\"gu\"]: espeak marks the penult "
           "even when the penult is a schwa, agreeing with Gujarati's own rule on 67% of "
           "1,650 polysyllables, and the rule's condition is a vowel-quality distinction "
           "this column does not reliably carry). **A word-final schwa survives after a "
           "consonant cluster** on 61 cells -- ચિહ્ન `cɪhnə`, કેન્દ્ર `keːndɾə`, મિત્ર "
           "`mɪtɾə`, શૂન્ય `ʃuːnjə`, થાય `tʰaːjə` -- which is careful-speech Gujarati in "
           "the Sanskrit-derived words and an inserted vowel in the ય-final ones, and which "
           "`hi`'s own committed column has identically (`ʃˈuːnjə`, `kˈẽːdɾə`), so it is "
           "left rather than patched in one language only. **The one Gujarati inherent "
           "vowel is written two ways**, `ʌ` on 905 cells and `ə` on 440, tracking espeak's "
           "own stress placement rather than anything in the language; folding them would "
           "make this column disagree with `hi`, `mr`, `pa` and `ur`, all four of which "
           "carry the same split, so it is recorded as a cost instead. **ચ and જ are kept "
           "as `c` and `ɟ`** rather than folded to the affricates `tʃ`/`dʒ` they really "
           "are, which is Punjabi's decision and not Telugu's, for Punjabi's reason: `hi`, "
           "`bn`, `mr`, `pa` and `ur` all write `c`/`ɟ` for the cognate letters and "
           "Gujarati shares most of its vocabulary with them. And there is **no curated "
           "sheet for Gujarati**, so this grade is a spot-check and a mechanical audit "
           "rather than a measurement against a reviewer -- the same honest bar Czech's, "
           "Dutch's, Romanian's and Punjabi's entries set"),
    "tr": ("B", "phonemic orthography, but espeak's Turkish stress is 68.1%"),
    "pt": ("B", "pt-br; vowel reduction is phonetic detail the curated sheet smooths away"),
    "en": ("B", "en-us; deep orthography, but espeak's English lexicon is its best"),
    "ru": ("C", "espeak emits reduction and palatalisation as detail; 27.6% oracle ceiling"),
    "hi": ("C", "schwa deletion is espeak's to get wrong; stress 63.2%"),
    "ta": ("B+", "espeak has a Tamil voice and it is the best Indic one in this file, for a "
           "structural reason rather than a lucky dictionary. **Tamil orthography is shallow "
           "in everything except voicing** -- every vowel is written, there is no schwa "
           "deletion for a G2P to get wrong, and the pulli marks a bare consonant "
           "explicitly -- and the one thing it does *not* write, whether a stop is voiced, "
           "is a positional rule that espeak implements. Probed on all four environments "
           "before it was trusted, and right in each: word-initial voiceless (கடை kaḍai, "
           "பால் paal, சரி sari), intervocalic voiced (அகம் agam, எது edu, உதவி udavi), "
           "geminate voiceless (அப்பா appaa, ஓட்டு ooṭṭu, மருக்கு marukku), post-nasal "
           "voiced (தம்பி tambi, ஐந்து aindu, அங்கே angee, ஒன்பது onbadu). It also gets the "
           "ukaram reduction right -- short உ is [u] word-initially and [ɯ] elsewhere -- and "
           "keeps ர /ɾ/ apart from ற /r/ and ழ /ɻ/ apart from ள /ɭ/, which are the two "
           "distinctions a romanisation route off `romanization_iso15919` would have "
           "preserved and the voicing is the one it could not. Four weaknesses, in order. "
           "**Eight lexical defects, found mechanically and repaired**: `tmp/lang/ta/audit.py` "
           "walks text against ipa word by word, and over 2,026 word pairs found 17 "
           "word-initial stops wrongly voiced and 4 dropped initial vowels -- of which four "
           "are English loans espeak is right about (பஸ், பில், பேங்க், போர்டிங்) and eight "
           "are repaired in REPAIR above; இரத்தம் *blood* came back with no initial vowel at "
           "all, on four safety-critical rows. **The dental/alveolar contrast is lost**: "
           "espeak writes both ந and ன as `n` and த as a plain `t` rather than `t̪`, so the "
           "column does not distinguish Tamil's dental nasal from its alveolar one. It is a "
           "real contrast and a marginal one -- the two letters are in complementary "
           "distribution in almost every word -- and adding `t̪`/`n̪` would have cost every "
           "one of the twenty-six reader tables a rule for a distinction no reader would "
           "spell differently. **Stress is not written at all** and that is a decision, not "
           "a gap: see STRESS above. **And espeak's `ʌ` for short அ is kept rather than "
           "folded to `a`**, which is a trade with a named cost -- see REPAIR"),
    "nl": ("A-", "system espeak-ng-data 1.50, no loader needed (see the `VOICES` comment). "
           "821 of 831 rows filled -- 6 note rows and 4 bare-symbol/number rows (e.g. the "
           "euro sign) need none. Dutch orthography is close to phonemic and the derivation "
           "reads correctly on every spot-check run for this pack: ɣ/x for g/ch (`regen` "
           "rˈeːɣən, `acht` ˈɑxt), ʋ for w (`water` wˈaːtər -> ʋˈaːtər), the œy/ɛi diphthongs "
           "(`huis`, `mijn`/`kwijt`), and øː for eu. Not cross-checked against a curated "
           "Dutch sheet the way `es`/`it`/`hu` are, because none exists in this corpus, so "
           "there is no syllable-agreement percentage to report -- this grade is a "
           "targeted spot-check on the phonemes the pack's own reader table (below) had to "
           "get right, not a corpus-wide measurement. One inconsistency worth naming rather "
           "than hiding: the acronym `eSIM` is read as a spelled-out acronym "
           "(ˌɛsˌiːˈɛm) inside the sentence 'Heeft u een eSIM?' but as a word "
           "(ˈeː sˈɪm) in the bare `sim-data.esim` row -- the same string, two G2P paths, "
           "depending on sentence context. Left as espeak produced it rather than "
           "hand-patched, since both readings are things a Dutch speaker might actually "
           "say and neither is wrong, only inconsistent"),
    "ms": ("A-", "system espeak-ng-data 1.50, no loader needed (see the `VOICES` comment). "
           "955 of 1011 rows filled -- the rest are Morse rows, notes and bare symbols, "
           "which need none. Malay orthography is near-phonemic and the derivation reads correctly on "
           "every spot-check for this pack, including a real allophonic rule this voice "
           "models rather than glosses over: word-final short vowels reduce in the standard "
           "broadcast pronunciation this voice implements -- `saya` sˈajə (not sˈaja), `dia` "
           "dˈiə, `bilik`-type closed final syllables lower /i u/ toward [e o] (`ringgit` "
           "rˈiŋɡet, `panggil` pˈaŋɡel) -- which is a genuine feature of standard spoken "
           "Malay (the 'Johor-Riau'/kelainan-pepet pronunciation Wikipedia's own Malay- "
           "phonology article names) and not an error, though it reads as a surprise next "
           "to Indonesian's more open `saya` sˈaja for the identical spelling. The voice's "
           "one real fault here was a written r read as two rhotics, `ɾr` (`perlu` "
           "pˈəɾrlu), where Malay has one; `REPAIR['ms']` folds it, on the sources beside "
           "it."),
    "mr": ("B", "espeak has an `mr` voice only via `espeakng_loader`'s newer bundled data -- "
           "this build's system espeak-ng-data 1.50 predates it, the same situation Ukrainian "
           "was in. Probed directly rather than trusted, on words chosen to force the question "
           "the respell table's own second deviation turns on: schwa retention. Mixed within a "
           "single word -- कमळ *lotus* comes back kˈʌməɭ, keeping the medial अ and dropping the "
           "final one -- which is a fact about Marathi's own less-categorical deletion (real, "
           "but nothing like Hindi's well-documented syncope) rather than a G2P defect, and it "
           "is exactly why the respell table keeps the final halant Hindi's drops rather than "
           "assuming the same rule transfers. Aspiration (भ ध घ ढ छ ठ झ, all eight probed), "
           "retroflexion (ट ड ण ळ against त द न ल) and the dental/alveolar nasal contrast all "
           "came back correct on every word tried, including the retroflex lateral ळ itself "
           "(बाळ, आळशी). Not probed against a reference corpus of comparable size to Hindi's "
           "or Tamil's audits, so this grade is a spot-check rather than a measurement -- the "
           "honest bar available for a table with no curated Marathi sheet to score against"),
    "te": ("A-", "espeak has a Telugu voice -- `te_dict` is in this build's 1.50 data tree -- and "
           "it is the best Indic derivation in this file, for a structural reason: **Telugu "
           "orthography is shallow in the two places every other Indic script in this corpus is "
           "not.** There is no schwa deletion, so a consonant letter says [a] unless a vowel "
           "sign or the virama says otherwise and no rule has to guess (Hindi's and Bengali's "
           "biggest G2P risk simply does not exist here); and it writes the whole four-way stop "
           "series, so voicing and aspiration are on the page where Tamil leaves both to a "
           "positional rule. Probed on the series before it was trusted and right in every one: "
           "ఖాళీ `kʰˈaːɭiː`, ఘంటం `ɡʰˈaɳʈam`, గంట `ɡˈaɳʈa`, కాలం `kˈaːlam`, ధన్యవాదాలు "
           "`dʰˈanjaʋˌaːdaːlu`, భోజనం `bʰˈoːdʒanam`. It writes both vowel lengths for all five "
           "pairs including short ఎ/ఒ, which Devanagari cannot. Three weaknesses, in order, and "
           "the first two are repaired. **The anusvara has no place of articulation and espeak "
           "gives it `n` everywhere**, which is right before a dental and wrong before everything "
           "else -- ంక is [ŋk], ంబ is [mb], ండ is [ɳɖ] -- and wrong word-finally, where Telugu "
           "says [m] and 112 of the pack's 1,098 distinct words end in it. Both halves are "
           "repaired: the medial cases by the eight folds in REPAIR above (263 corrections, and "
           "every `nC` they touch was verified to come from a ం rather than a న్), and the "
           "word-final case by `te_anusvara`, which needs the source spelling because the output "
           "cannot tell ప్రవేశం from ఫోన్. **It gives చ and జ as palatal stops**, which Telugu "
           "does not have; folded to the affricates, which discards the dental-affricate "
           "realisation some Telangana and coastal speech has before back vowels. **And stress "
           "is not written at all**, which is a decision rather than a gap -- see STRESS above: "
           "espeak marks the first syllable unconditionally and Telugu's own rule moves it to a "
           "long second syllable, which is most of the Sanskrit-derived nouns this pack is full "
           "of. What no reviewer should assume is checked: the dental/retroflex *nasal* contrast "
           "is now carried by a repair rather than by the dictionary, so a row where the "
           "assimilation reads wrong is a repair to question and not a lexicon entry"),
    "or": ("C-", "espeak-ng has an Oriya voice in this build's *system* 1.50 tree, so "
           "no `espeakng_loader` is needed -- and that was checked rather than assumed, "
           "because this is the kind of voice a newer library might have fixed: phonemised "
           "under `espeakng_loader`'s 1.52 the column is **identical on every row**, "
           "including every defect below, so the loader buys nothing here and is not used. "
           "**The one thing it gets right is the thing a Devanagari-shaped assumption gets "
           "wrong**: Odia's inherent vowel is [ɔ] and not [ə], and it is not deleted "
           "word-finally -- କଟକ comes back `kˈɔʈkɔ`, which is the word, where a Hindi-shaped "
           "voice would have said [kəʈək]. Stress is kept for Bengali's reason: Odia stress "
           "is initial and non-lexical and espeak puts it there. "
           "**Nine artefacts are repaired and two of the repairs are structural.** ୱ is "
           "unknown to the voice and makes it recite Odia letter *names* twelve words at a "
           "time, so the route rewrites it as ଵ on the way in (`or_espeak`, 21 cells); ଡ଼ "
           "comes back `r.` plus an inherent vowel the following matra should have deleted, "
           "repaired conditionally in `or_nukta` (50 cells); ଳ comes back as Czech's "
           "syllabic `l̩` rather than ɭ (67 cells); ଯ comes back `dʒ` where the homophonous "
           "ଜ/ଝ come back `ɟ/ɟʰ`, and `dʒ` is the one that is folded away because "
           "folding the other way cost nine reader tables a rule for a bare `ʰ`; the length marks are on the letter rather than "
           "the sound, as in Bengali, and Odia has no vowel length at all; and two bare "
           "letters are read as their names. All nine are in `REPAIR[\"or\"]` and "
           "`or_nukta`. "
           "**What is left is four collapsed contrasts and they are why this is not a C.** "
           "The voice reads ଟ as plain `t`, the same symbol it gives ତ, so the "
           "retroflex/dental contrast is gone from the voiceless unaspirated stop -- and ଟ "
           "is in ଟଙ୍କା, ଟିକେଟ and ଗୋଟିଏ, not in a corner of the lexicon. ଘ loses its "
           "aspiration. ଣ and ଞ both come back `n`. `or_letters` puts all four back from the "
           "*spelling*, which is `pa_tone`'s and `te_anusvara`'s device, and it can only do "
           "so where the word holds no rival letter: over the pack's 2,412 word tokens with "
           "an `ipa` that is ଟ in 187 of 195, ଘ in 10 of 10, ଣ in 88 of 110 and ଞ in 3 of 7. "
           "**So 34 word tokens keep the voice's collapsed reading**, ଆପଣଙ୍କ among them, and "
           "they are left as written rather than guessed at -- a reviewer should read the "
           "ଣ-and-ନ words first. "
           "**And two smaller weaknesses are not repaired at all.** The inherent vowel is "
           "dropped word-finally after ହ, ୟ and ଢ଼ where Odia keeps it (ପାହ comes back `pah` "
           "for [paha]), which is Bengali's deletion problem in the other direction and in "
           "fewer places. And ଐ/ଔ come back `oj`/`ow` where the readings are [ɔi]/[ɔu]: a "
           "vowel-quality approximation rather than notation, and the glides are right"),
    "bn": ("C", "espeak-ng has a Bengali voice and it is a real one -- the consonant "
           "inventory comes back whole, retroflex against dental, all four aspirates, ঙ ঞ as "
           "/ŋ ɲ/, and the inherent vowel's /ɔ/ against /o/ right most of the time. Two "
           "artefacts are repaired in REPAIR and one normalisation trap in `bn_compose`, and "
           "after them what is left is three weaknesses, in order. **Inherent-vowel deletion "
           "is espeak's to get wrong and it gets it wrong in one direction**: it inserts the "
           "vowel where Bengali deletes it, so হাসপাতাল comes back `haʃɔpatal` for [haspatal] "
           "and সাত `ʃato` for [ʃat]. This is Hindi's schwa problem with a wider scope, "
           "because Bengali deletes in more places than Hindi does. **The ya-phala is read as "
           "a vowel rather than as gemination**: ধন্যবাদ comes back `dʰɔnæbad` where the word "
           "is [dʰonːobad], so ্য after a consonant loses the doubling on the rows where it "
           "should have it -- though `স্য`, `ক্য` and `ত্য` do come back geminated, so it is "
           "inconsistent rather than uniformly wrong. **And a bare letter is read as its "
           "letter name**: য on its own returns `ɔntostedʒɔ`, the dictionary's অন্তঃস্থ য, which "
           "is the failure mode that produces something plausible. No row in this pack is a "
           "bare consonant letter, so nothing hits it, but a `core` row that added one would. "
           "Stress is kept, because Bengali stress is initial and non-lexical and espeak puts "
           "it there; that is a fact about the language rather than a claim about the voice"),
    "fr": ("C", "liaison survives and stress is phrasal, but the curated sheet's unit is coarser"),
    "vi": ("C", "tones reconstructed from espeak's digits, ngang included; anh/ach is a judgement"),
    "ar": ("B+", "the pack's ALA-LC column read in reverse, so every short vowel the "
           "script leaves out is written; the article's sun-letter assimilation and its "
           "elision after a prefix or a vowel are added, and stress is derived from "
           "syllable weight by Halpern's (2009) rule rather than looked up. Syllable "
           "agreement with the curated sheet is 87%, and the rows that disagree are mostly "
           "the sheet keeping al- whole after a vowel (`AY-na al-ham-MAAM`). Two things "
           "the table writes alike and the script does not -- a final h that is ه, and a "
           "stem with hamzat al-waṣl after the article -- are word lists (`AR_FINAL_H`, "
           "`AR_WASL`), so a new row with an unlisted case reads wrong without failing. "
           "It is a careful reading: a word-initial hamzat al-waṣl after a vowel keeps its "
           "/ʔi/ (`hādhihi ibnatī`), `min al-` is not `mina l-`, and a final long vowel "
           "is written long where Halpern hears it shortened. Country names are romanised "
           "too, their vowels from Arabic Wikipedia's vocalisation or Wehr; a few (Chile, "
           "Benin, Belize) have no vocalisation anywhere and rest on rule 22 alone. What "
           "keeps it from an A is those two word lists, which fail silently"),
    "th": ("D", "a neural G2P, and no Thai tone is verifiable against anything in this corpus"),
    "uk": ("B+", "near-phonemic orthography and, unlike Russian, genuinely no vowel-"
           "reduction system to get wrong -- probed on 60-odd words chosen for it "
           "(молоко, телефон, весело, педагог, перевод, легенда...) and unstressed "
           "о and е come back as written in all but one, температура, whose second "
           "е comes back ɪ rather than ɛ; a single lexical item rather than a "
           "pattern, since neither `пере-` elsewhere in the sample nor any other "
           "unstressed е does the same. Stress is lexical and free, as in Russian, "
           "so it is looked up rather than derived, and there is no curated sheet to "
           "score it against -- unlike `es`/`it`, this is the first pack in the file "
           "with no such reference, so the syllable column is blank and the number "
           "the other B/B+ grades cite is one this entry cannot give. Three "
           "repairs were needed, all in REPAIR above: в comes back as β, which is "
           "folded to /ʋ/, a symbol already in all 26 reader tables from Urdu's و "
           "rather than the /b/ Greek's own β would suggest; шв- comes back /ɬβ/ "
           "rather than /ʃβ/ -- ш is correct everywhere it is not followed by в "
           "(кошик -> koʃˈɪk) and /ɬ/ is not a Ukrainian sound at all, so this is "
           "one dictionary defect on one cluster (3 rows: швидку, швидкісний x2), "
           "folded to ʃ before the в repair runs so the resulting β also gets the "
           "ʋ fold. Apostrophe is handled correctly as a hard boundary rather than "
           "a soft one -- п'ять comes back pjˈat with a true glide, not a "
           "palatalised п -- which is the thing to check first in any Cyrillic "
           "voice, since it is where a dictionary-less rule engine most often "
           "guesses wrong. Palatalisation of consonants other than л is written as "
           "a following /j/ (дякую -> djˈakuju) rather than a diacritic, which "
           "matches how this build already treats it elsewhere and costs nothing "
           "new. Weaknesses: loanwords with an ае hiatus diphthongise "
           "(аеропорт -> aɪrˈoport̪, one row in this pack), г/х show an occasional "
           "assimilation this build did not verify against a second source "
           "(хворий -> ɣβˈorɪj, а voiced г for a written х), and none of the "
           "seven-case declension is or could be represented -- the ipa column "
           "reads citation-form pronunciation only, which is what every other "
           "language in this file does too"),
    "ro": ("A-", "system espeak-ng-data 1.50 has a Romanian voice directly, no loader "
           "needed (see the `VOICES` comment) -- and Romanian orthography is nearly as "
           "shallow as Italian's, which the derivation confirms rather than assumes: "
           "probed on ce/ci/che/chi/ge/gi/ghe/ghi (excelent, chelner, geantă, gheață -- "
           "all correct), the ș/ț letters (șase, ștampilă, mulțumesc, județ -- ʃ and ts "
           "throughout, never the Turkish cedilla forms), and x's two positional "
           "readings, /ks/ before a stressed syllable's onset and /ɡz/ when the "
           "following syllable is stressed (excelent eksˈ-, exemplu eɡzˈ- -- a real "
           "allophonic rule, not noise, and this voice gets the conditioning right on "
           "both probed words). **One real, repeatable defect, repaired in REPAIR "
           "above**: â/ă before an i-glide reads as a front rounded vowel instead of "
           "the language's own /ɨ/ -- mâine and pâine came back `mˈyɪne`/`pˈyɪne` "
           "before the fix, against the correct `ˈmɨjne`/`ˈpɨjne`, while â everywhere "
           "else (vârf, mâna, câmp, românește) was already right; câini confirmed it "
           "is a rule keyed on the following -i rather than a single lexical accident. "
           "**A second, unrelated defect, also repaired in REPAIR**: a stray secondary-"
           "stress mark lands directly after a word-final consonant's palatalisation "
           "in words whose primary stress sits two or more syllables from the end -- "
           "astazi (today) was `ˈastəzʲˌʲ`, faceti (do, 2pl) `fˈatʃetsʲˌʲ` -- found by "
           "`node scripts/respell_check.mjs ro --gaps`, which showed the mark reaching "
           "all thirty other reader tables as a new mid-word symbol none of them has a "
           "rule for. Folded to plain `ʲ`, since a secondary stress belongs on a "
           "syllable and not wedged inside one consonant's own diacritic. "
           "**A third defect, found after the first two were fixed**: this voice "
           "doubles the palatalisation mark itself, unconditionally, on a word-final "
           "consonant before Romanian's non-syllabic final -i -- bani (money) is "
           "`bˈanʲʲ`, marti (Tuesday) `mˈartsʲʲ`, luni (Monday) `lˈunʲʲ` -- about 100 "
           "rows in this pack, clustering exactly at that one position (word-final "
           "non-syllabic -i) rather than scattered across the lexicon. `ʲʲ` is "
           "redundant by definition and folded to a single `ʲ`, the same argument "
           "Polish's own REPAIR entry makes for a doubly-marked palatal nasal. Not "
           "visible to `--gaps` at all, because a doubled modifier decomposes into "
           "base + `ʲ` + `ʲ` and both halves already have a rule in most tables; it "
           "surfaced in Dutch's own `--units` output as a decomposed `ʃʲʲ` reading "
           "Romanian. Checked for a tripled `ʲʲʲ` form once both folds were in place "
           "and found none. "
           "**Stress is lexical and free, as in Russian/Ukrainian**, so it is looked "
           "up from espeak's dictionary rather than derived by any rule this file "
           "writes -- there is no mechanical position to compute it from, the same "
           "conclusion `STRESS` reaches for Persian, for the opposite reason. No "
           "curated Romanian sheet exists to score syllable-agreement against, so "
           "this grade is a spot-check like Dutch's and Marathi's rather than a "
           "corpus-wide measurement. Romanian has no phonemic aspiration to get "
           "wrong or right: it never appears as a *source* concern here, only as a "
           "*target* one in the reader table below"),
    "fil": ("A-", "no espeak voice exists for `tl`/`fil` in this build's system "
            "espeak-ng-data (1.50) or in `espeakng_loader`'s bundled library -- checked "
            "directly rather than assumed, since `mr`/`uk` needed the loader and `ro` "
            "turned out not to: neither library's `lang/poz/` directory (Indonesian's "
            "and Malay's own family folder) has a Tagalog/Filipino file at all. So this "
            "is a hand-written letter table (`FIL`) like `tlh`/`qya`/`he`, over an "
            "orthography that is close to phonemic throughout the post-1987 alfabetong "
            "Filipino, rather than a probabilistic model with an error rate to measure. "
            "**What the table cannot capture, both silently and by design**: the "
            "word-final glottal stop (baba 'chin' against babà 'to go down') and lexical "
            "stress (buhay [ˈbuhaj] 'life' against buhay [buˈhaj] 'alive') are both real "
            "and contrastive in spoken Filipino, and neither is written in the everyday "
            "orthography this pack's `text` column uses -- so this column is exactly as "
            "silent about both as the printed word already is, not a separate loss on "
            "top of it. That is the one point of daylight from `tlh`'s A: Klingon's "
            "orthography does not lose a phonemic contrast by omitting stress (TKD "
            "1.3's stress is predictable from morphology and non-contrastive), where "
            "Filipino's omission is a genuine, if honestly documented, gap. Two "
            "irregular high-frequency function-word spellings are hand-coded rather "
            "than left to the table -- `ng` [naŋ] the linker, `mga` [maˈŋa] the plural "
            "marker, both frozen spellings named in Schachter & Otanes 1972 -- which is "
            "this pack's version of the aspiration trap the project has been bitten by "
            "before: a table entry alone would have read `mga` as `mɡa`, not `maŋa`, "
            "and both words are among the most frequent in the language, so the defect "
            "would have reached nearly every row rather than a handful. No curated "
            "Filipino sheet exists to score syllable-agreement against, so this grade "
            "is a table read carefully rather than a corpus-wide measurement, in the "
            "same position Dutch's, Marathi's and Romanian's own spot-checks are."),
    "ha": ("B+", "no espeak voice exists for `ha` in this build's system espeak-ng-data "
           "(1.50) or in `espeakng_loader`'s bundled library -- checked directly, not "
           "assumed: there is no `ha_dict` and no Chadic family folder (`cdc`) at all "
           "in either library's `lang/` tree, where Amharic's and Hebrew's own Semitic "
           "one (`sem`) sits. So this is a hand-written letter table (`HA`) like "
           "`fil`/`tlh`/`qya`, over Boko, the official Latin orthography since 1930 and "
           "close to phonemic throughout -- reliably so for the consonants, the four "
           "hooked letters included, and for short vowels. **What the table cannot "
           "capture, both silently and by design, is exactly what the printed word "
           "does not either.** Hausa is tonal (two level tones and a falling one, "
           "lexically contrastive: gàrī 'town' against gàrii 'flour') and standard "
           "Boko marks none of it, on a road sign, in a newspaper or in this pack's "
           "own `text` column -- so there is no diacritic in the input for this "
           "function to read tone from, and inventing one would print false certainty "
           "on every row rather than an honest absence. Vowel length is the identical "
           "story: dictionaries double a long vowel and this pack's `text`, like the "
           "signage it is modelled on, does not. Both gaps are therefore properties of "
           "the orthography this column is faithful to, not defects in the table "
           "reading it -- the same relationship `fil`'s A- has to Filipino's own "
           "unwritten stress and glottal stop, and the reason this entry is graded "
           "alongside it rather than lower: nothing here is guessed, and nothing that "
           "reaches the page is wrong. It is not graded A- itself because Hausa loses "
           "a full lexically contrastive tone system this way, where Filipino's stress "
           "is one contrast on a minority of words -- a bigger gap, honestly disclosed "
           "rather than papered over. No curated Hausa sheet exists to score "
           "syllable-agreement against, so this grade is a table read carefully rather "
           "than a corpus-wide measurement, the same honest bar Filipino's own entry "
           "sets."),
    "ka": ("A-", "**a hand-written 33-letter table (`KA`) over Mkhedruli, chosen over an "
           "espeak voice that does exist** -- which is why this grade is high and why "
           "it is not an A. Georgian orthography is phonemic: one letter, one "
           "phoneme, no allophony worth writing, no vowel reduction, no schwa "
           "deletion, no orthographic gemination -- so a table is not an "
           "approximation here, it is the mapping. The voice was measured against it "
           "over 3,649 real Wikipedia tokens (`tmp/lang/ka/probe_espeak.py`) and refused "
           "on two counts: it agrees on 98.96% of them, and in the other 38 it "
           "inserts an **epenthetic `ə` into consonant clusters** that Georgian does "
           "not have (`ხანგრძლივი` -> `xanɡrədzlivi`), and it leaves **every ejective "
           "unmarked**, giving კ /kʼ/ as `k`, ყ /qʼ/ as `q` and ჭ /tʃʼ/ as `c` -- a "
           "palatal stop for an affricate. **The two disclosed gaps, neither hidden: "
           "no stress mark and no uvular place.** Stress is not written because the "
           "sources disagree (fixed-initial in the phonetic study, "
           "initial-or-antepenultimate in Hewitt) and it is not phonemic in Georgian "
           "either way; espeak's own placement is a constant, first vowel in 3,647 of "
           "3,647 tokens, so it is not evidence. And ღ/ხ are written `ɣ`/`x` on "
           "Aronson's and Hewitt's inventory rather than `ʁ`/`χ`, which loses the "
           "post-velar place a narrow transcription would show -- accepted "
           "deliberately, because `χ` is in no cell of this corpus and would have "
           "cost all forty-seven reader tables a rule for one degree of backness. "
           "The ejective `ʼ` U+02BC costs nothing, being already in `am` and `ha`; "
           "`qʼ` is the one new *sequence* and is checked with `--units`, not "
           "`--gaps`, because a sequence whose halves each match is exactly what "
           "`--gaps` cannot see."),
    "yo": ("B+", "no espeak voice exists for `yo` either -- checked the same way `ha`'s "
           "absence was, against both this system's espeak-ng-data (1.50, 109 "
           "languages) and `espeakng_loader`'s newer bundled tree (140 languages): "
           "neither lists `yo`, and neither `lang/` tree has a Volta-Congo or Defoid "
           "family folder, only Bantu's (`bnt`, where `sw` lives). So this is a "
           "hand-written letter table (`YO`) like `ha`/`fil`, over Standard (Nigerian) "
           "orthography, which is fully phonemic for consonants and short vowels the "
           "same way Hausa's Boko is. **Unlike Hausa, tone is not a gap here: the "
           "orthography marks it (acute high, grave low, mid unmarked) and `yo_to_ipa` "
           "reads it, writing the corpus's existing Chao letters -- `˥`/`˩`, already "
           "carried by every reader table that keeps tone, at zero new-symbol cost, "
           "checked before being relied on rather than assumed.** Downstep and the "
           "rarer two-tone-on-one-vowel contours a dictionary headword marks with a "
           "caron or circumflex are not written, because they did not arise in this "
           "pack's everyday-register `text`; that is a smaller, disclosed gap than "
           "Hausa's, not a hidden one. The nasal vowels are transcribed as five "
           "distinct qualities (`ã ĩ ũ ɛ̃ ɔ̃`) rather than folded to the three some "
           "phonemic analyses treat as basic, which is the reason `--units` reports a "
           "nonzero decomposition count for this pack: `ɛ̃` and `ɔ̃` have a rule in 28 "
           "and 25 of 43 reader tables respectively, inherited whole from French's own "
           "nasal vowels rather than new to this addition, and every table lacking one "
           "decomposes them the identical way it already decomposes French's -- a "
           "real, pre-existing cost rather than a new one. The bare syllabic nasal "
           "(the reduced subjunctive pronoun after `kí`) is spelled as plain `/n/` "
           "rather than the homorganic `[ŋ̍]` careful phonetics gives it, a disclosed "
           "simplification for one low-frequency grammatical morpheme rather than a "
           "modelled rule. Graded a step below `fil`'s A- and level with `ha`'s B+ for "
           "the same reason `ha` sits there and not higher: something real is still "
           "silently unrecoverable from the spelling this table reads (Yoruba's rarer "
           "tone contours here, Hausa's whole tone system there), even though the "
           "biggest single gap Hausa disclosed -- tone itself -- is exactly what this "
           "table does not lose. No curated Yoruba sheet exists to score "
           "syllable-agreement against, so this grade is a table read carefully "
           "rather than a corpus-wide measurement, the same bar `ha`'s and `fil`'s "
           "own entries set."),
    "sv": ("A-", "near-phonemic orthography read by a mature espeak voice (this build's "
           "system espeak-ng-data 1.50 already ships `sv`; no loader override needed). "
           "Word stress is looked up rather than derived, as for Polish and Czech, "
           "because Swedish stress is lexical rather than positional -- loanwords keep "
           "final stress (`restaurang`, `banan`) beside native initial stress, and "
           "espeak's dictionary carries the distinction rather than a rule. Vowel "
           "length is written correctly and is what `policy.length` in the reader "
           "table below is for. The sj/tj fricatives (`sjuk`, `kyrka`) come back as "
           "`sx` and `ɕ`, both decomposing into symbols already in the corpus, so "
           "Swedish costs the other reader tables no new rule. "
           "**What keeps this from A rather than what earns the minus**: lexical pitch "
           "accent (accent 1/accent 2 -- `anden` the duck against `anden` the spirit) "
           "is real and contrastive and the voice does not write it at all, confirmed "
           "on the standard minimal pair rather than assumed -- both readings "
           "phonemize identically. SAOL's own pronunciation key has a native notation "
           "for it (a superscript 3/4 after the long segment), so the gap is the G2P's "
           "and not a case of the orthography having nothing to say; there is no route "
           "to it from `text` that this build can drive, and inventing marks the voice "
           "cannot produce would print false certainty on every unmarked row rather "
           "than an honest absence. And a handful of `r`-plus-coronal codas before /t/ "
           "are inconsistent (`bort` keeps `rt`, `svart`/`kort` drop the r with no "
           "retroflex mark) with no single deterministic substitution across them, "
           "unlike German's `??`, so it is left ungraded rather than patched. No "
           "curated Swedish sheet exists to score syllable-agreement against, so this "
           "grade is a probe-based spot-check like Dutch's, Marathi's, Romanian's, "
           "Czech's and Filipino's, not a corpus-wide measurement."),
    "kn": ("A-", "espeak-ng's Kannada voice is in this build's *system* 1.50 tree "
           "(`kn_dict`, `espeak-ng-data/lang/dra/kn` beside `ta`, `te` and `ml`), so "
           "no `espeakng_loader` is involved and this column is library-independent. "
           "**This is the highest grade any Indic language in the corpus has, and it "
           "is earned on four separate things the neighbouring voices get wrong.** "
           "Kannada's orthography is shallow -- every vowel it pronounces is written, "
           "including the short/long e and o pairs Devanagari lacks, and a final "
           "consonant carries its own virama, so there is no schwa-deletion "
           "convention to model and no inherent-vowel guessing of the kind that keeps "
           "`hi` and `bn` at C. On top of that: **the anusvara's place of "
           "articulation is right in every environment the pack contains** (ಂಬ `mb`, "
           "ಂಪ `mp`, ಂಸ `ms`, ಂತ `nt`, ಂಟ `ɳʈ`, ಂಡ `ɳɖ`, ಂಕ `ŋk`, ಂಗ `ŋɡ`, ಂಜ `ɲɟ`, "
           "and word-finally `m`), which `te_anusvara` had to be hand-written for "
           "Telugu; **the four-way stop series survives intact**, with the count of "
           "`ʰ` reconciling exactly against the eight aspirated units, so the Hindi "
           "`dʰ` bug is structurally impossible here; and **gemination comes back as "
           "a doubled consonant** with not one consonant+`ː` sequence anywhere, so "
           "the `GEMINATE_DOUBLES` machinery Punjabi and Gujarati need is not needed. "
           "Only three folds were required (`ɐ`->`a`, `ɹ`->`r`, `ɕ`->`ʃ`), all three "
           "of them corpus-consistency rather than error repair, and **zero new IPA "
           "symbols reach the other 38 reader tables**. "
           "**What keeps it from A.** First, stress: the voice marks the first "
           "syllable on all 1,772 polysyllables unconditionally, which is roughly "
           "Kannada's own rule but never its exception (light initial syllable before "
           "a long vowel, 9% of the pack's distinct polysyllables), so `STRESS` drops "
           "the mark rather than printing a wrong one. Second, the short/long "
           "quality split described above is a real inconsistency in the raw output "
           "that had to be folded away rather than something the voice got right. "
           "Third, Kannada's ಚ and ಜ are affricates and this column writes them `c` "
           "and `ɟ`, palatal stops, for the rule-coverage reason `REPAIR['kn']` "
           "records -- a deliberate cost, not an oversight. No curated Kannada sheet "
           "exists to score syllable-agreement against, so this grade is a probe-based "
           "audit of every symbol and every anusvara environment in the pack rather "
           "than a corpus-wide measurement, like Gujarati's and Punjabi's."),
    "ne": ("B", "espeak has a `ne` voice in this build's own system espeak-ng-data "
           "(1.50) -- unlike `mr`/`uk`, no `espeakng_loader` needed. Probed directly "
           "rather than trusted: schwa retention is correct on the words checked "
           "(नमस्ते -> nəmʌsteː, keeping both syllables' vowels where Hindi's own "
           "voice would delete a medial one), aspiration is correct on bʰ/dʰ (भात, "
           "धन्यवाद), and the same spurious `Cːj` geminate `hi`'s and `mr`'s voices "
           "share on क्या is present here too and repaired the same way "
           "(`REPAIR['ne']`). Not probed against a corpus of comparable size to "
           "Hindi's or Tamil's, and no curated `ne__en__en-US.csv` respelling exists "
           "to score syllable-agreement against either, so this grade is a "
           "spot-check rather than a measurement -- the same honest bar Marathi's "
           "own entry sets."),
    "ml": ("B+", "espeak-ng's Malayalam voice is in this build's *system* 1.50 tree "
           "(`ml_dict`, `espeak-ng-data/lang/dra/ml` beside `kn`, `ta` and `te`), so "
           "no `espeakng_loader` is involved and this column is library-independent. "
           "**Three things earn it more than the Devanagari voices and two keep it "
           "below Kannada's A-.** "
           "What it gets right: Malayalam's orthography is shallow -- every vowel it "
           "pronounces is written, including both short/long e and o pairs -- so "
           "there is no schwa-deletion convention to model and no inherent-vowel "
           "guessing of the kind that keeps `hi` and `bn` at C. **The two rhotics "
           "are distinguished**, ര `ɾ` against റ `r`, and the pair is phonemic (കര "
           "against കറ); no other Dravidian voice here does that. **The chillu "
           "letters are all read correctly** (ൺ `ɳ`, ൻ `n`, ർ `ɾ`, ൽ `l`, ൾ `ɭ`), "
           "which is the feature this script is here to prove. **The samvrutokaram "
           "is emitted as `ɨ`** on 436 cells, so a word-final chandrakkala keeps its "
           "syllable rather than going silent -- information neither the pack's "
           "`text` nor its romanisation could carry on its own. And **the four-way "
           "stop series survives**, with the count of `ʰ` reconciling exactly against "
           "the aspirated units, so the Hindi `dʰ` bug is structurally impossible. "
           "**What keeps it from A-.** First, **the raw output is not IPA on 72 "
           "cells**: ഴ comes back as the ASCII digraph `r.`, which is the class "
           "Gujarati's `c`+`h` and Hebrew's `chekit` belong to, and `check_alphabet` "
           "would have refused every one of those rows -- repaired to `ɻ` in "
           "`REPAIR['ml']`, but a defect the voice has rather than a disagreement. "
           "Second, **248 cells carry a mark with nothing to attach to**: the "
           "y-onglide of word-initial എ/ഏ is written `ʲ` *before* the vowel, which is "
           "the Korean-jamo blind spot in another script, and it is applied to `e` "
           "and not to `o`, so it is half-implemented as well as misordered. Third, "
           "the short/long vowel qualities are split three ways (`ɐ`/`ə` against "
           "`aː`, `ɪ` against `iː`) and had to be folded, and **gemination is written "
           "two ways split by consonant** -- `kː tː pː` against thirteen doubled "
           "consonants -- so `GEMINATE_DOUBLES` is needed where Kannada's voice "
           "needed nothing. Fourth, ഢ comes back `ʈʰ`, losing voicing, so there is no "
           "`ɖʰ` at all; it reaches no row of this pack. Malayalam's ച and ജ are "
           "affricates and this column writes them `c` and `ɟ` for the rule-coverage "
           "reason `REPAIR['ml']` records -- a deliberate cost. No curated Malayalam "
           "sheet exists to score syllable-agreement against, so this grade is a "
           "probe-based audit of every symbol the voice emits, against all 41 reader "
           "tables, rather than a corpus-wide measurement -- like Kannada's, "
           "Gujarati's and Punjabi's."),
    "jv": ("B+", "**No espeak voice for `jv` exists anywhere this build can reach** -- "
           "`espeak-ng-data/lang/poz/` holds `id`, `mi` and `ms` and no `jv`, in the "
           "system 1.50 tree and in `espeakng_loader`'s newer bundled one alike, and "
           "there is no `jv_dict` in either. So this is a hand-written table over the "
           "orthography, `fil`'s and `ha`'s situation, and it grades like them: what "
           "can be wrong is the table, and the table is 33 entries over a six-vowel, "
           "twenty-consonant inventory with a near-phonemic spelling.\n\n"
           "**The one thing a naive table gets wrong here is the coronal series, and "
           "it is not wrong.** Javanese has four coronal stops where its two nearest "
           "neighbours have two -- dental `t`/`d` against retroflex `th`/`dh` -- so a "
           "table seeded from `id` or `ms` reads `dh` as d+h and stops `wuduk` "
           "contrasting with `wutuh`. The digraphs are first in `JV_G` and come back "
           "as `ɖ` and `ʈ`, which all fifty reader tables already have a rule for "
           "(3,158 `ʈ` and 1,853 `ɖ` cells across the nine Indic packs), so the "
           "contrast costs the corpus nothing.\n\n"
           "**The *a jejeg* is derived, which is what makes this a B+ rather than a "
           "C.** Javanese writes /a/ one way and says it two: a final open /a/ or "
           "/o/ is [ɔ] and pulls the open syllable before it along, so `kula` is "
           "[kulɔ], `apa` [ɔpɔ] and `sedaya` [sədɔjɔ]. A column that spelled these "
           "with [a] would hand every reader table the wrong vowel on the commonest "
           "word shape in the language. Closed-syllable laxing is derived beside it "
           "(`pinten` [pɪntən], `wonten` [wɔntən], `matur` [matʊr]), and so is the "
           "coda /k/ glottal (`tindak` [tindaʔ]).\n\n"
           "**Three things are honestly absent.** (1) The *breathy* half of the stop "
           "contrast: `b d dh j g` are phonetically slack-voiced with breath on the "
           "following vowel, and writing that needs U+0325 and U+0324, neither of "
           "which is anywhere in this corpus -- Hausa folded `ɓ` for exactly this "
           "reason, and a symbol no reader can spell is not worth fifty rules. "
           "(2) The penult harmony of /i u/: `kuping` comes back [kupɪŋ] where "
           "careful speech has [kʊpɪŋ]. The /o/ half of that rule *is* implemented, "
           "because it was measured over the finished pack's own 41 words that can "
           "reach it and is right on all of them (`mboten` [mbɔtən] 59 times, "
           "`apotik`, `laporan`, `mobil`, `hotèl`); the /i u/ half is refuted by "
           "`tiyang`, `sirah` and `mripat` under either statement of it, so it is "
           "left out. (3) A row whose `text` holds a bare digit is refused rather "
           "than read -- `numbers-money.2-items`, `.li-ng` and `common-signs."
           "pork-code` -- which is `fil`'s decision for `fil`'s reason.\n\n"
           "**Stress is positional and written**, Hungarian's case rather than "
           "Filipino's: Javanese stress is not contrastive, so there is no lexicon "
           "to miss, and it sits on the penult unless the penult holds /ə/, when it "
           "moves right (`ˈkulɔ`, `səˈdɔjɔ`, `pandʒənəˈŋan`). Nothing is read off a "
           "voice, so the objection that stripped the mark for `ta te pa gu kn` "
           "cannot arise.\n\n"
           "**The rows a fluent speaker should read first are the open-syllable "
           "`é`/`è` ones.** The diacritic is authoritative in this table, so a wrong "
           "mark in an *open* syllable is a wrong vowel -- a closed syllable is [ɛ] "
           "whichever was written, which is where most of them fall."),
    "hr": ("A-", "Gaj's alphabet is near-phonemic in the direction that matters -- one "
           "letter or digraph per phoneme, read left to right, no schwa deletion and "
           "no inherent vowel -- so the segmental derivation is the easy part and the "
           "grade is set by two things above it. **What the voice gets right is the "
           "part that separates Croatian from a naive reading of it**: the two "
           "affricate pairs the alphabet distinguishes and foreigners merge come back "
           "distinct (č `tʃ` against ć `tɕ`, dž `dʒ` against đ `dʑ`, probed on čaj / "
           "ćevapi / džem / đak and on sviđati / Do viđenja), the digraphs lj and nj "
           "come back as `ʎ` and `ɲ` rather than as two letters, syllabic r is right "
           "on every probe (vrh, prst, srce, četvrtak, trbuh), and regressive voicing "
           "assimilation is applied across a word boundary as well as inside a word "
           "(`vas zovite` -> `vˈaz zˈovite`, `Pred klasifikatorom` -> `pret`). **What "
           "it gets wrong is allophonic**, and it is repaired rather than graded "
           "around: six folds in REPAIR above take Croatian's five vowels and one "
           "rhotic back to five and one, which the measured counts justify to the "
           "cell (`ɪ` 963 against `i` 338, and so on). **Stress is written only at up "
           "to two syllables** -- see `hr_stress`, which measured espeak's mark on the "
           "first syllable of 1,015 of the pack's 1,016 distinct polysyllables and "
           "kept exactly the class where the first syllable is right by rule -- a "
           "syllabic r or l counting as a nucleus, which is what catches the 20 "
           "tokens where the mark sat on a second syllable (ɡrlˈo for GR-lo). That "
           "leaves 1,179 of the shipped column's 2,453 word tokens unmarked, 48%, "
           "state of the column rather than a defect in it. **The one thing genuinely missing is "
           "length**: Croatian has a phonemic long/short contrast on every vowel and "
           "this voice emitted `ː` on 7 of the pack's 904 chunks, so the column is "
           "effectively quantity-blind -- Amharic's gemination problem in another "
           "language, and unlike Amharic there is no authored romanisation column to "
           "recover it from. Pitch accent is not written either and is not counted "
           "against the grade: no reader table has a device for it, and standard "
           "Croatian speech is itself split on whether it is realised. No curated "
           "Croatian sheet exists to score syllable-agreement against, so this grade "
           "is a probe-based audit plus the corpus-wide symbol and stress counts "
           "above."),
    "fi": ("A", "Finnish orthography is as close to one-letter-one-phoneme as anything "
           "in this corpus, so the segmental derivation is nearly free and the grade is "
           "decided by the three things the letters do not settle. **All three come out "
           "right.** Vowel length is written on all eight vowels and espeak writes `ː` "
           "for every one (tuli/tuuli, kala/kaala, mene/meneekö, koto/kooto, "
           "kylä/kyylä, hätä/häätö, tori/toori as minimal pairs). Consonant gradation "
           "needs nothing, because the orthography has already applied it -- "
           "katu/kadulla, tupa/tuvassa, sänky/sängyssä, lukko/lukon, pankki/pankin, "
           "hattu/hatun all read the letters that are there. And **stress is a blind "
           "positional rule that happens to be the right rule**: Finnish primary "
           "stress is initial and exceptionless, espeak's mark lands on the first "
           "syllable of 1,790 of the 1,792 polysyllabic tokens that carry one, and it "
           "fires on invented words (`kelpolattinen` -> `kˈelpolˌatːɪnen`), which is "
           "what shows it is a rule rather than a lookup. The secondary marks are "
           "better than that: they are **quantity-sensitive**, sitting on the third "
           "syllable of `ravintola` and shifting to the fourth in `ravintolassa` and "
           "`yliopisto` because the third is light and the fourth heavy, which is the "
           "rule Finnish grammars state. **Three systematic repairs, no lexical ones.** "
           "`ɪ` -> `i` in REPAIR, because this voice writes a reduced short /i/ that "
           "Finnish does not have -- 547 occurrences and not one after a stress mark, "
           "and it was writing the same long /iː/ two ways (`kˈiːtos` beside "
           "`pˈolɪːsɪ`). `fi` joins GEMINATE_DOUBLES, which is the repair that matters "
           "most here: the notation was split by manner (285 `Cː` against 381 `CC`) "
           "and half of Finnish gradation *is* a length alternation, so `Cː` would have "
           "told every reader to print hattu and hatun identically. And loppukahdennus "
           "is folded out in `fi_sandhi`, on 26 rows, because espeak wrote it on both "
           "sides of the space and the preceding-word side invents words Finnish does "
           "not have (`oleh`, `tullam`, `virhel`). **What is left imperfect, measured.** "
           "The eight vowel *qualities* are broad: Finnish /ɑ/ is written `a`, so the "
           "a/ä contrast survives (`æ` against `a`) but the backness of the first does "
           "not show -- left alone because all 48 reader tables have rules for both "
           "symbols, so the choice changes no respelling. The 155 function words espeak "
           "demoted are repaired by `fi_stress`, which slightly over-marks in return: "
           "`on`, `ei` and `en` come back with a primary they would not carry inside a "
           "sentence, which is Hungarian's accepted trade and is filtered downstream by "
           "each reader's `stress_min_syllables`. Four acronym readings needed "
           "LOANWORDS entries and one of them was a real defect rather than a "
           "preference: espeak returned `qˈuːˌær` for QR, writing a uvular stop "
           "Finnish does not have. No curated Finnish sheet exists to score "
           "syllable-agreement against, so this grade is a probe-based audit plus the "
           "corpus-wide counts above -- and the corpus-wide number worth keeping is "
           "that the finished column emits 30 IPA symbols and **every one was already "
           "in the corpus**, so Finnish costs the other 48 reader tables no rule at "
           "all."),
    "hy": ("A-", "Eastern Armenian in the reformed orthography, read by espeak-ng's "
           "`hy` voice out of this build's **system** espeak-ng-data 1.50 -- no "
           "`espeakng_loader`, no `PHONEMIZER_ESPEAK_*`, so this column is "
           "library-independent. `hyw`, the Western voice, was refused for a reason "
           "recorded in `VOICES`: Western Armenian has undergone a stop shift "
           "Eastern has not, so the two voices disagree on the identity of most "
           "stops and a Western column would print the wrong sound on every one of "
           "them for a traveller in Armenia.\n\n"
           "**Three things earn the A and they are all measured on the finished "
           "column.** The orthography is shallow -- one letter to one phoneme in "
           "both directions, no schwa-deletion convention, no inherent vowel, every "
           "vowel it pronounces is written -- so there is nothing of the kind that "
           "keeps `hi` and `bn` at C. **Stress is derived and is right**: Armenian "
           "stress falls on the final syllable unless the final vowel is the "
           "unstressable ը, in which case it pulls back one, and the voice follows "
           "that rule on **1,342 of the 1,348 marked polysyllables (99.6%)** -- "
           "1,165 on the last vowel and 177 on the penult before a final ə. The six "
           "exceptions are all hyphenated compounds (վայ-ֆայ, ինչ-որ, "
           "բանալի-քարտ) where the mark lands on the first element, which is "
           "defensible for a compound in any case. That is a blind positional rule "
           "firing correctly, Finnish's case in mirror image, so unlike Punjabi's "
           "and Kannada's the mark is kept rather than stripped. And the **three-way "
           "stop and affricate series survives intact** -- բ/պ/փ, դ/տ/թ, գ/կ/ք, "
           "ձ/ծ/ց, ջ/ճ/չ all come back distinct, with the count of `ʰ` reconciling "
           "against the five aspirated letters, so the Hindi `dʰ` bug is "
           "structurally impossible here. Cluster epenthesis is modelled too, which "
           "no hand table could do: գնացք is `ɡənˈatsʰkʰ` and դրամ is `dəɾˈam`, "
           "with the schwa Armenian really inserts.\n\n"
           "**What keeps it off A is one real merge, and it is a merge rather than a "
           "gap.** Armenian distinguishes the tap ր from the trill ռ in every "
           "position; this voice writes `ɹ` for ր before a vowel and **`r` for both "
           "ր and ռ in a coda**. Counted on the finished pack: the text writes ր 813 "
           "times and ռ 86, and the column has 461 `ɾ` and 439 `r`, so roughly 350 "
           "of the 813 ր -- about 43% -- print as a trill. Repairing it would mean "
           "aligning the IPA back to the letters it came from, which is a different "
           "kind of program from a substitution table, and the audible cost is "
           "small: both members are rhotics and nearly every reader table spells "
           "them with its own single r. `REPAIR[\"hy\"]` does take the onset half, "
           "`ɹ` -> `ɾ`, because the tap is simply the right symbol there.\n\n"
           "**Two notation repairs, and both exist to keep a new symbol out of the "
           "other forty-nine reader tables.** ղ comes back as the uvular *trill* "
           "`ʀ` U+0280, which is not an Armenian sound and is in no cell of this "
           "corpus, and is folded to `ʁ` -- already in 1,249 cells of `fr` and `he`. "
           "խ comes back as `χ` U+03C7 and the global `FOLD` takes it to `x`, which "
           "is Georgian's decision for Georgian's reason. And այ comes back as the "
           "diphthong `aɪ` where it is a vowel plus the glide յ; `ɪ` appears in this "
           "column **only** after `a`, checked over 1,200 tokens, so `aɪ` -> `aj` is "
           "exactly the digraph and it stops a table that spells `aɪ` as its own "
           "\"eye\" from reading Հայաստան as *ha-EYE-a-stan*. **The finished column "
           "emits 29 distinct characters and every one is already somewhere in the "
           "corpus**, so Armenian costs no existing reader a rule -- checked against "
           "the `ipa` column of all forty-nine other packs rather than assumed.\n\n"
           "No curated Armenian sheet exists to score syllable-agreement against, so "
           "the grade is a probe-based spot-check like Dutch's, Swedish's and "
           "Kannada's rather than a corpus-wide measurement. Seven cells are empty "
           "and all seven are by design: six `note` rows, which this script skips, "
           "and `common-signs.pork-code`, whose whole content is the Latin "
           "`B2 · BPK · bakso`."),
    "uz": ("A-", "a letter-by-letter table over the 1995 Uzbek Latin alphabet, which "
           "was designed to be phonemic and very nearly is -- so, like `ka` and "
           "`tlh`, the only thing that can be wrong here is the table, and it is 26 "
           "letters, two digraphs and four positional rules long.\n\n"
           "**There is an espeak voice and it is refused, which is Georgian's "
           "situation rather than Filipino's.** Measured against this table over the "
           "pack's own 1,046 word types and 2,067 tokens, it agrees on **157 of the "
           "1,046 (15.0%)**, and the disagreements are four defects rather than a "
           "long tail. (1) **It does not read `ʻ` U+02BB at all**: `oʻzbek` and "
           "`ozbek` both come back `ɔzbek`, so `oʻ` against `o` -- a phonemic "
           "contrast, `oʻt` \"grass\" against `ot` \"horse\" -- is merged on 67 word "
           "types and `gʻ` against `g` on 36, and on four of those the `gʻ` is read "
           "as a **glottal stop** (`qoʻngʻiroq` -> `qɔŋʔiɹɔq`). That one cannot be "
           "repaired downstream, because by the time the column exists the "
           "distinction is gone. (2) **`sh` comes back as Latin `s` + `h`** on 138 "
           "types -- `besh` is `bɛsh` -- and both letters are legal IPA, so "
           "`check_alphabet` cannot see it: the column would have told every reader "
           "that Uzbek /ʃ/ is an /s/ followed by an /h/. (3) Allophonic splits on a "
           "six-vowel system, Croatian's finding and bigger: `ɪ` for `i` on 582 "
           "types, `ɛ`/`æ` for `e` on 104, `ʊ` for `u` on 107, and `o`/`ɔ` used "
           "interchangeably for the same letter on 29. (4) `ɹ` for `r` on 183. Only "
           "the last two are the kind of thing `REPAIR` fixes.\n\n"
           "**Three things earn the A- and each is measured on the finished "
           "column.** The orthography is shallow in both directions -- no inherent "
           "vowel, no schwa deletion, every vowel it pronounces is written -- so "
           "nothing of the kind that keeps `hi` and `bn` at C exists here. The "
           "**finished column emits 36 distinct characters and every one is already "
           "somewhere in the corpus**, checked against the `ipa` column of all fifty "
           "other packs rather than assumed, so Uzbek costs no existing reader "
           "table a rule -- unlike Klingon's `ɬ` or Czech's `r̝`. And the two places "
           "the orthography is *not* transparent are both handled by rule rather "
           "than by a lexicon: the **tutuq belgisi** lengthens a preceding vowel and "
           "is a glottal stop after a consonant (`maʼno` [maːnɔ], `feʼl` [feːl], "
           "`inʼyektor` [inʔjektɔr]), which is right on all nine word types that "
           "carry it; and **`ng` is /ŋ/, and /ŋɡ/ before `a`**, which separates the "
           "digraph from the `n` + dative `-ga` / participle `-gan` sequence that "
           "spells the same two letters (`menga` [meŋɡa], `ekranga` [ekraŋɡa], "
           "`taqiqlangan` [taqiqlaŋɡan]) while leaving `-ngiz`, `-ngi` and the "
           "word-final cases alone (`ismingiz` [ismiŋiz], `keyingi` [kejiŋi], "
           "`bering` [beriŋ]).\n\n"
           "**Three things are deliberately absent or wrong and are named here "
           "rather than hidden.** **No stress**, which is Georgian's, Amharic's and "
           "Persian's answer and is Persian's *reason*: Uzbek stress is final on the "
           "lexical word, but the negative `-ma`, the question `-mi`, the "
           "predicative `-man/-san/-siz`, `-dir` and `-chi` are unstressed and pull "
           "it back -- and two of those are homographs of stressed suffixes, `-ma` "
           "being also a noun-former (`koʻrsatma`) and `-siz` also the privative "
           "(`goʻshtsiz`), so the rule runs in opposite directions on the same "
           "letters and a letter table cannot tell them apart. The cost is a real "
           "minimal pair this column writes the same way: `olmá` \"apple\" and "
           "`ólma` \"do not take\". **`j` is `dʒ` everywhere**, which is right for "
           "the native and Perso-Arabic stratum (`juma`, `joy`, `hojatxona`, "
           "`tarjima`) and wrong for the Russian one; over the whole pack exactly "
           "one word type is affected, `jeton`, which is /ʒetɔn/. And **`ng` is "
           "/ŋ/ where a Russian loan has a real /nɡ/**: `ingalator` comes out "
           "[iŋɡalatɔrim] by the before-`a` rule and so is right by luck, but a loan "
           "with `ngi` or `ngo` in it would not be."),
}


def build(code):
    """Every row of one language: its new `ipa`, or why there is none."""
    concepts = {}
    for path in sorted((DATA / "concepts").glob("*.csv")):
        with path.open(encoding="utf-8-sig") as fh:
            for row in csv.DictReader(fh):
                concepts[row["concept_id"]] = row

    # The Morse group's rows are the letters a code stands for -- `A` glossing `.-`
    # -- and print only on the Morse card, so there is nothing to pronounce.
    files = sorted(p for p in (DATA / "lang" / code).glob("*.csv") if p.name != "morse.csv")
    source = ROMANISED.get(code)
    loans = LOANWORDS.get(code, {})
    plan = []                                     # (path, index, row, pieces)
    skipped = Counter()
    for path in files:
        header, rows = load_rows(path)
        columns = header[1]
        for index, (_, fields) in enumerate(rows):
            row = dict(zip(columns, fields))
            cid = row["concept_id"]
            if concepts.get(cid, {}).get("default_template") == "note":
                skipped["note"] += 1
                continue
            if ipa_method(row.get("provenance", "")) == "reviewed":
                skipped["reviewed"] += 1
                continue
            if not row["text"].strip():
                skipped["no text"] += 1
                continue
            cell = row["text"]
            if source is not None and not reads_script(code, row.get(source, "")):
                cell = row[source]
            said = [expand_units(code, spoken(v)) for v in alternatives(cell)]
            text = said[0]
            if source and not text.strip():
                skipped[f"no {source}"] += 1
                continue
            # Against `text` *and* against the string the route will actually read:
            # a romanisation column is Latin throughout, and for these rows it is
            # also where the answer already is. The slot's own name comes out of the
            # question first, being Latin and no part of the sentence -- otherwise
            # `{target}の文を見せてください` is refused for the word "target".
            if code in NON_LATIN and latin_survives(row["text"], text, loans):
                skipped["latin loanword"] += 1
                continue
            if code == "ko":
                # Korean has no genders, so one reading.
                said = [ko_romanization(row["text"], text)]
                if said[0] is None:
                    skipped["rr not aligned"] += 1
                    continue
            variants = [pieces(v, loans) for v in said]
            # A row that is nothing but an acronym -- `eSIM` is its own entry in
            # four languages -- has a loan piece and no text piece, and is not
            # nothing to say.
            if not any(kind in ("text", "loan") for kind, _ in variants[0]):
                skipped["nothing to say"] += 1
                continue
            plan.append((path, index, row, variants))

    transcribe, method = route(code, [v for _, _, _, variants in plan for parts in variants
                                      for kind, v in parts if kind == "text"])
    filled = {}                                   # (path, index) -> (ipa, method)
    bad = Counter()
    flagged = []                                  # rows a reviewer should read first

    def reading(row, parts, how):
        """One reading of a row's pieces by `how`, and why it is refused if it is."""
        # A loan piece is already IPA and already in this column's conventions, so
        # it skips `normalise` for the same reason a marker does: there is no route
        # output to repair and no stress for `apply_stress` to find.
        sounds = [(kind, normalise(transcribe(value) or "", code, value)
                   if kind == "text" else value) for kind, value in parts]
        ipa = unicodedata.normalize("NFC", re.sub(r"\s+", " ", assemble(sounds)).strip())
        # `check_alphabet` is a whitelist of what is IPA; `check_route` is what this
        # route can never legitimately produce. Both refuse the row, because a
        # characterless failure and an unconverted mora are the same fault.
        # A language slot is a placeholder the renderer fills with the IPA of a
        # name, not a transcription, so neither gate reviews its letters -- the same
        # licence `{}` already has, and for the same reason. `{source}` needs it
        # more than `{target}` did: `u` and `c` are both in
        # `ROUTE_FORBIDS["hepburn"]`, so the two Japanese rows that name the reader
        # were being refused for the word "source".
        sound = LANGUAGE_SLOT.sub("", ipa)
        stray = check_alphabet(sound) + check_route(sound, how)
        if not ipa or stray:
            return ipa, "G2P failed", stray or ["(empty)"]
        # Korean is a syllable-block script, so the result must have exactly as many
        # syllables as the row has blocks. `ko_hyphenate` now resolves the digraphs
        # that used to fail this rather than leaving them to be caught, so what is
        # left is a net: anything else that reads a unit across a boundary.
        # Only where there is a block to count and no digit to confuse it: `1월` is
        # one block and two syllables, and `₩` is none and one. The language slot
        # comes out of the count as well -- it is one word of Latin standing in for a
        # name whose syllables are not this row's, so counting its letters refused
        # every Korean row that names a language. A loan piece comes out for exactly
        # the same reason -- `{}cm예요` has eight blocks and its reading has
        # thirteen syllables, because five of them belong to `cm`.
        blocks = LANGUAGE_SLOT.sub("", assemble([p for p in sounds if p[0] != "loan"]))
        if code == "ko" and hangul_blocks(row["text"]) \
                and not any(c.isdigit() for c in row["text"]) \
                and syllable_count(blocks) != hangul_blocks(row["text"]):
            return ipa, "syllable count", []
        return ipa, None, []

    for path, index, row, variants in plan:
        # A romanised row read in its script went through the voice, not the route.
        how = "espeak" if source and reads_script(code, row[source]) else method
        # One reading for each gender a template's alternatives are written for.
        readings = [reading(row, parts, how) for parts in variants]
        refused = next((r for r in readings if r[1]), None)
        if refused:
            skipped[refused[1]] += 1
            bad.update(refused[2])
            continue
        if ACRONYM.search(row["text"]):
            flagged.append(row["concept_id"])
        # `+loan` on the row's own provenance, because a hand-written reading is the
        # one thing in this column no route produced: `npm run validate` counts the
        # cells per method, so the precedent is visible rather than buried here.
        loaned = any(kind == "loan" for parts in variants for kind, _ in parts)
        filled[(path, index)] = (join_alternates([ipa for ipa, _, _ in readings]),
                                 f"{how}+loan" if loaned else how)
    return filled, skipped, bad, method, flagged


def agreement(code, filled_by_cid):
    """How often the generated syllable count matches the curated respelling's.

    The cheapest quality signal available: `data/respell/overrides/` holds a human
    respelling of these same rows, and while it is not IPA, a respelling tells you
    how many syllables the row has. A disagreement is a flag on that row.
    """
    path = DATA / "respell/overrides" / f"{code}__en__en-US.csv"
    if not path.exists():
        return None
    same = loose = total = 0
    with path.open(encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            ipa = filled_by_cid.get(row["concept_id"])
            if not ipa or "{}" in ipa or "/" in ipa:
                continue                          # a slot has no syllables to count
            total += 1
            want = curated_syllables(row["respell"])
            words = ipa.replace(",", "").split()
            same += sum(syllable_count(w) for w in words) == want
            loose += sum(syllable_count(w, True) for w in words) == want
    return same, loose, total


def main():
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("--check", action="store_true",
                        help="verify the committed column is current, write nothing")
    parser.add_argument("--only", default="",
                        help="comma-separated language codes, for iterating")
    args = parser.parse_args()

    with (DATA / "registry/languages.csv").open(encoding="utf-8-sig") as fh:
        ready = [r["bcp47"] for r in csv.DictReader(fh) if r["status"] == "ready"]
    selected = [c for c in args.only.split(",") if c in ready] if args.only else ready
    codes = [c for c in selected if c not in AUTHORED and c not in SILENT]  # see AUTHORED, SILENT

    stale, repertoire, report = [], Counter(), []
    for code in codes:
        filled, skipped, bad, method, flagged = build(code)
        by_cid = {}
        written = 0
        for path in sorted((DATA / "lang" / code).glob("*.csv")):
            if path.name == "morse.csv":
                continue
            header, rows = load_rows(path)
            columns = header[1]
            # This script owns the whole column, not just the cells it can fill:
            # a row it stops being able to transcribe -- because a gate got
            # stricter or a route changed -- has to lose the value the last run
            # left behind, or `--check` would keep passing on stale output from a
            # route that no longer exists. The one exception is a cell a person has
            # claimed with `ipa=reviewed`, which is never touched.
            for index, (line, fields) in enumerate(rows):
                row = dict(zip(columns, fields))
                if ipa_method(row["provenance"]) == "reviewed":
                    continue
                ipa, how = filled.get((path, index), ("", None))
                if ipa:
                    by_cid[row["concept_id"]] = ipa
                    repertoire.update(ipa)
                    written += 1
                elif not row["ipa"] and not ipa_method(row["provenance"]):
                    continue                      # already empty and undeclared
                fields[columns.index("ipa")] = ipa
                fields[columns.index("provenance")] = provenance_with(
                    row["provenance"], how)
                rows[index] = (None, fields)
            text = write_rows(header, rows)
            on_disk = path.read_bytes().decode("utf-8")
            if text == on_disk:
                continue
            if args.check:
                stale.append(str(path.relative_to(ROOT)))
            else:
                path.write_bytes(text.encode("utf-8"))
        agreed = agreement(code, by_cid)
        report.append((code, written, skipped, bad, agreed, method, len(flagged)))

    # The language names, as their own pass over the same routes. Only the locales
    # this run rebuilt, so that `--only vi` does not blank the other sixteen and
    # does not pay for their backends; a full run therefore owns the whole column.
    header, name_rows = load_names()
    # Bundle the same CLDR words used for pronunciation so a WebView with fewer
    # display locales can still print the written sentence. Include packs whose
    # pronunciation was authored, such as Khmer, and preserve editorial overrides.
    names, cldr_locales = cldr_names(ready)
    if "cldr_name" not in header:
        header.append("cldr_name")
    for (locale, _), row in name_rows.items():
        if locale in selected:
            if row.get("cldr_name") and locale not in cldr_locales:
                raise ValueError(f"Node needs ICU display names for {locale} to rebuild {NAMES}")
            row["cldr_name"] = ""
    for locale in cldr_locales.intersection(selected):
        for subject in ready:
            word = names[locale][subject]
            if subject in SILENT or word == subject.split("-")[0]:
                continue
            row = name_rows.setdefault((locale, subject), dict.fromkeys(header, ""))
            if not row.get("name"):
                row["cldr_name"] = word
    names_ipa = language_name_ipa(codes, ready, name_rows, names, cldr_locales)
    text = write_names(header, name_rows, names_ipa, codes)
    if text != NAMES.read_text(encoding="utf-8"):
        if args.check:
            stale.append(str(NAMES.relative_to(ROOT)))
        else:
            NAMES.write_text(text, encoding="utf-8")
    repertoire.update("".join(names_ipa.values()))
    # The country names, the same way: only this run's locales.
    repertoire.update("".join(build_countries(codes, args.check, stale)))

    undrawable = font_gap(repertoire)
    # `syl` is the headline quality number and the cheapest one available: how often
    # the generated IPA has the same syllable count as the hand-written respelling of
    # the same row in `data/respell/overrides/`. `+split` is the same count with a
    # rising /j/ broken out, which is a reader's rule rather than the target's and
    # which four of the curated sheets apply. `caps` is how many rows contain an
    # acronym the G2P may have spelled out letter by letter.
    print(f"{'lang':8} {'filled':>6} {'skip':>5}  {'syl':>5} {'+split':>7}  "
          f"{'caps':>5}  grade  route     skipped because")
    for code, written, skipped, bad, agreed, method, flags in report:
        if agreed and agreed[2]:
            rate = (f"{100 * agreed[0] / agreed[2]:5.1f}%"
                    f"{100 * agreed[1] / agreed[2]:7.1f}%")
        else:
            rate = "    --      --"
        grade = GRADE.get(code, ("?", ""))[0]
        print(f"{code:8} {written:6} {sum(skipped.values()):5}  {rate}  {flags:5}  "
              f"{grade:5}  {method:8} "
              f"{', '.join(f'{n} {k}' for k, n in skipped.most_common() if n)}")
        if bad:
            print(f"{'':8} refused on: "
                  + ", ".join(f"{k!r}x{n}" for k, n in bad.most_common(8)))
    total = sum(r[1] for r in report)
    print("\ngrades -- what a reviewer should expect, worst first:")
    for code, *_ in sorted(report, key=lambda r: GRADE.get(r[0], ("?",))[0], reverse=True):
        grade, note = GRADE.get(code, ("?", ""))
        print(f"  {code:8} {grade:3} {note}")
    if undrawable:
        print("\nnot drawable by the shipped Latin faces: "
              + ", ".join(f"U+{ord(c):04X} {c}" for c in undrawable)
              + "\n  every source face in tmp/data/fonts-src has them and subset_fonts.py"
              " unions corpus_chars,\n  so one run of it closes the gap;"
              " until then validate warns on those cells.")
    if args.check:
        if stale:
            raise SystemExit(f"data/lang is stale -- run `npm run ipa` and commit: "
                             f"{', '.join(stale[:4])}"
                             f"{f' and {len(stale) - 4} more' if len(stale) > 4 else ''}")
        print(f"\nipa column current  {total} cells, {len(codes)} languages")
    else:
        print(f"\n{total} ipa cells written across {len(codes)} languages")
    return 0


def font_gap(repertoire):
    """Which of the characters just written some shipped Latin face cannot draw.

    Any face, not every face: `check_drawable` in scripts/validate_data.py checks
    text against the intersection of a stack's variants, because a glyph only the
    regular weight carries is unusable in a column set in the bold.
    """
    from fontTools.ttLib import TTFont
    faces = json.loads((DATA / "fonts/manifest.json").read_text(encoding="utf-8"))["faces"]
    missing = set()
    for face in faces:
        if not face["stack"].startswith("latin"):
            continue
        with TTFont(DATA / "fonts" / f"{face['file']}.ttf", lazy=True) as font:
            cmap = font.getBestCmap()
            if not cmap:
                raise ValueError(f"{face['file']}.ttf has no usable Unicode mapping")
            missing.update(c for c in repertoire if ord(c) not in cmap)
    return sorted(missing)


if __name__ == "__main__":
    sys.exit(main())
