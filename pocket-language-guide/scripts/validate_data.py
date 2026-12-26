#!/usr/bin/env python3
"""Validate the shipped corpus. Exits non-zero on any error.

Checks the invariants the app relies on and cannot recover from at runtime:
registry references resolve, every concept has text in every ready language,
text is NFC, every printed string is drawable by the faces that will draw it, and
safety-critical rows meet the declared confidence threshold.
"""
import csv
import itertools
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

from fontTools.ttLib import TTFont

import build_redundancy

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
# Languages nobody speaks: targets only. Morse is dots and dashes to learn, not a
# reader's own language, so it has no speak label and glosses nothing.
SILENT = {"morse"}

# A numeric threshold checks the declared source tier. It cannot verify review.
SAFETY_CRITICAL = {"emergency-medical", "lost-rescue", "dietary-needs",
                   # Added with the expansion. Every translator was told these
                   # require a verified row, so the gate has to hold them to it.
                   "pharmacy-symptoms", "medical-conditions", "police-consulate"}
MIN_SAFE_CONFIDENCE = 2

# What the shipped faces can actually draw, read from their cmaps rather than from
# a table of Unicode ranges.
#
# The tables this replaced were far more permissive than the fonts. They admitted
# the whole of U+4E00-9FFF for Japanese, while `cjk-jp` is built from JIS X 0208
# level 1 and the corpus -- so a level-2 kanji validated and printed as an empty
# box. They admitted all of Latin Extended-B for every script, while the Thai faces
# carry 446 glyphs and none of the tone-marked pinyin vowels. They admitted the Han
# block for Korean, where the faces carry nine ideographs that spilled in from
# language endonyms. The browser hides that behind a system font; the PDF embeds
# only these faces and has nothing to fall back to, which is what the shipped
# Mandarin card's row of boxes was.
def load_faces():
    """The cmap of every shipped face, and which faces each base font stack draws in.

    A base stack's faces are every variant a sheet can pick from it: `latin` also
    draws in `latin-cond` when a dense reference table asks for the narrow face, and
    in `-serif` when the reader asks for a serif sheet -- see `stackFor` in
    core/fonts.js. Text is checked against the *intersection* of all of them,
    because a glyph only one face carries is unusable in a column set in another.
    """
    faces = json.loads((DATA / "fonts/manifest.json").read_text(encoding="utf-8"))["faces"]
    cmaps = {}
    for face in faces:
        with TTFont(DATA / "fonts" / f"{face['file']}.ttf", lazy=True) as font:
            cmap = font.getBestCmap()
            if not cmap:
                raise ValueError(f"{face['file']}.ttf has no usable Unicode mapping")
            cmaps[face["file"]] = set(cmap)
    stacks = {base: [f["file"] for f in faces
                     if f["stack"] == base or f["stack"].startswith(base + "-")]
              for base in {f["stack"] for f in faces}}
    return cmaps, stacks


CMAPS, STACK_FACES = load_faces()

# Substituted before anything is drawn -- an open slot becomes a rule or an
# ellipsis, `{region}` becomes a country name -- so these braces never reach a face.
PLACEHOLDERS = ("{}", "{region}", "{numbers}")


errors = []
warnings = []


# `{target}` and `{source}` are filled from the pair by `core/pack.js`; see
# `content/LANGUAGE-SLOTS.md`. Distinct from the `{}` blank slot, which is a rule
# drawn on the card rather than a substitution.
LANGUAGE_SLOT = re.compile(r"\{(?:target|source)\}")

# Languages whose CLDR names are lowercase, so a placeholder must not open a
# sentence in them. Italian joined this set with the seventeenth pack, Hungarian with
# the nineteenth -- `magyar`, `angol`, `német` are adjectives and Hungarian
# capitalises neither them nor the days and months.
LOWERCASE_LANGUAGE_NAMES = {"fr", "es", "pt", "ru", "it", "hu"}

# **Every symbol allowed in an `ipa` cell.**
#
# `check_drawable` already asks whether a codepoint can be *drawn* in the latin
# stack, and that is a different question: `t` with a dot below, U+1E6D, is in Noto
# Sans and drew perfectly. It is also not an IPA symbol. It reached the `ipa` column
# because for the ROMANISED packs -- Mandarin, Japanese, Korean, Hebrew, Amharic,
# Arabic and the two invented languages -- `build_ipa.py` reads the *romanisation*
# column rather than the native script, so
# an unconverted letter passes straight through, and from there into the charset and
# the subset font of all 50 readers of that pack. It shipped.
#
# So the inventory is the check. Held as a set rather than a range test because IPA
# is not a contiguous block: it borrows a dozen Latin letters, the Greek beta, theta
# and chi, half a dozen modifier letters and the tone bars, and a range wide enough
# to cover all of that would readmit the orthography this is meant to exclude.
#
# Combining marks are accepted wholesale by `unicodedata.combining`, since the
# diacritics are an open set in practice and a mark is never an orthographic leak on
# its own -- it is the base letter that carries the error.
IPA_SYMBOLS = set(
    # All twenty-six basic Latin letters, every one of which is an IPA symbol --
    # several at values an English reader would not guess: `c` is the voiceless
    # palatal plosive, `q` the voiceless uvular, `y` the close front rounded vowel,
    # `j` the palatal approximant. So this line cannot narrow the check and is not
    # trying to; the exclusions that matter are the accented Latin letters a
    # romanisation is written in, and those are absent.
    "abcdefghijklmnopqrstuvwxyz"
    # Consonants and vowels from the extended blocks.
    "æçðøħŋœǀǁǂǃɐɑɒɓɔɕɖɗɘəɛɜɞɟɠɡɢɣɤɥɦɧɨɪɬɭɮɯɰɱɲɳɴɵɶɸɹɺɻɽɾʀʁʂʃʄʈʉʊʋʌʍʎʏʐʑʒʔʕʘʙʛʜʝʟʡʢ"
    # Greek, which IPA borrows for three fricatives.
    "βθχ"
    # Velarised l and the two rhotic schwas, which are single codepoints.
    "ɫɚɝ"
    # Superscripts: aspiration, palatalisation, labialisation, pharyngealisation,
    # nasal release, and the pre-nasalised stops the African packs need.
    "ʰʱʲʷʸˀˤᵐⁿᵑ"
    # The ejective, U+02BC. Amharic, Hausa and Georgian between them use it
    # 1,041 times. Deliberately *not* joined here by the ASCII apostrophe or
    # U+2019: no `ipa` cell in the corpus holds either, and one appearing would
    # mean a leaked orthographic apostrophe or an ejective that failed to
    # normalise -- exactly what this check exists to catch, so admitting them
    # would blind it.
    "ʼ"
    # Suprasegmentals: the two stress marks, length, half-length, extra-short.
    "ˈˌːˑ˘"
    # Tone: Chao letters for Mandarin, Thai, Lao, Vietnamese, Yoruba and Punjabi,
    # and the two contour arrows.
    "˥˦˧˨˩↗↘"
    # NFC forms of vowel + combining tilde. The corpus is NFC-normalised, so these
    # are what a nasal vowel actually looks like on disk rather than a base plus
    # U+0303 -- and rejecting them would fail every Hindi, Punjabi and Yoruba pack.
    "ãẽĩõũỹñ"
    # Punctuation a transcription carries through from the phrase it transcribes,
    # plus the two braces, which hold `{}`, `{target}` and `{source}`.
    " .,;:!?-|\u2016()[]/{}"
    # Digits and the percent sign, for the rows that transcribe a figure.
    "0123456789%"
    # Zero-width joiner and the tie bar, both of which bind two symbols into one.
    "\u200d\u0361"
)


# The whole vocabulary a translator's gender aside is made of, and nothing else --
# so a `literal` that matches is a note about grammar, not a back-translation.
GENDER_ASIDE = re.compile(
    r"^(?:\W|male|female|masc(?:uline)?|fem(?:inine)?|speaker|speaking|man|woman|men|women"
    r"|said|by|a|an|the|if|you|are|to|form|plural|singular|possessum|noun|or|and|vs|versus)*$",
    re.I)


def check_ipa_symbols(value, where):
    """Complain about anything in an `ipa` cell that is not a phonetic symbol."""
    stray = sorted({ch for ch in value
                    if ch not in IPA_SYMBOLS and not unicodedata.combining(ch)})
    if stray:
        shown = ", ".join(f"{ch!r} (U+{ord(ch):04X})" for ch in stray)
        errors.append(f"{where} has {shown} in its ipa, which is not a phonetic "
                      "symbol. Either the G2P leaked an orthographic letter -- the "
                      "usual cause, and it will reach the font subset of every "
                      "reader of this pack -- or the symbol is real and belongs in "
                      "IPA_SYMBOLS.")


# Every Hebrew point: the vowels, the dagesh, the shin/sin dots and the two qamats
# forms. Not the geresh U+05F3, which is a letter-modifying character the unpointed
# spelling keeps -- `ג׳` is /dʒ/ in both columns.
NIQQUD = {chr(c) for c in range(0x05B0, 0x05BE)} | {chr(c) for c in (
    0x05BF, 0x05C1, 0x05C2, 0x05C4, 0x05C5, 0x05C7)}


def check_drawable(text, stack, where, fatal=False):
    """Complain about anything in `text` the stack that renders it cannot draw."""
    for token in PLACEHOLDERS:
        text = text.replace(token, "")
    # Grouped by the faces that lack them, so one bad cell is one message.
    lacking = defaultdict(list)
    for ch in dict.fromkeys(text):
        if ch.isspace():
            continue
        without = tuple(f for f in STACK_FACES.get(stack, ()) if ord(ch) not in CMAPS[f])
        if without:
            lacking[without].append(ch)
    for faces, chars in lacking.items():
        found = ", ".join(f"U+{ord(c):04X} {c!r}" for c in chars)
        (errors if fatal else warnings).append(
            f"{where} prints in the {stack} stack, and {', '.join(faces)} "
            f"cannot draw {found}. It prints as an empty box in the PDF, where "
            "there is no system font to fall back to. Romanise it or drop it.")


NOTES_CHECKED = set()


def load(rel):
    path = DATA / rel
    with path.open(encoding="utf-8-sig") as fh:
        rows = list(csv.DictReader(fh))
    for n, row in enumerate(rows, start=2):
        if any(k is None or v is None for k, v in row.items()):
            errors.append(f"{rel}:{n}: wrong number of cells")
    if str(rel).startswith("lang/") and str(rel) not in NOTES_CHECKED:
        NOTES_CHECKED.add(str(rel))
        # `literal` prints as "word for word"; what is said to the next editor goes in
        # `note`, which never prints. 3,622 notes once sat after a " -- " in `literal`.
        if rows and "note" not in rows[0]:
            errors.append(f"{rel}: no `note` column")
        for n, row in enumerate(rows, start=2):
            if " -- " in (row.get("literal") or ""):
                errors.append(f"{rel}:{n}: `literal` carries a note after ' -- '; move it to `note`")
    return rows


def applies_to(concept, code):
    """Whether a concept belongs on `code`'s sheet. Mirrors `appliesTo` in core/pack.js."""
    only = (concept.get("applies_to") or "").strip()
    return not only or code in only.split(";")


def check_confidence(row, section, where):
    """Check the same translation threshold for base rows and speaker variants."""
    value = (row.get("confidence") or "").strip()
    if value not in {"0", "1", "2", "3"}:
        errors.append(f"{where} has confidence {value!r}, which is not one of 0-3")
    elif section in SAFETY_CRITICAL and int(value) < MIN_SAFE_CONFIDENCE:
        errors.append(f"{where} is in safety-critical section {section!r} with "
                      f"confidence {value!r} (need >= {MIN_SAFE_CONFIDENCE})")


def check_ipa(row, where, unread):
    """Validate each supplied pronunciation independently of translation confidence."""
    ipa = row.get("ipa") or ""
    provenance = row.get("provenance") or ""
    methods = [p[len("ipa="):] for p in provenance.split(";") if p.startswith("ipa=")]
    if ipa.strip():
        check_drawable(ipa, "latin", f"{where} ipa")
        check_ipa_symbols(ipa, where)
    # build_ipa.py protects cells explicitly marked reviewed from regeneration.
    if len(methods) > 1:
        errors.append(f"{where} has multiple ipa= tags in its provenance ({provenance!r})")
    elif not ipa.strip():
        return
    elif not methods or not methods[0].strip():
        errors.append(f"{where} has an ipa but its provenance ({provenance!r}) does not "
                      "say where it came from -- want an `ipa=<method>` element")
    elif methods[0] != "reviewed":
        unread[methods[0]] += 1


def warn_unreviewed_ipa(where, unread):
    for method, n in sorted(unread.items()):
        warnings.append(f"{where}: {n} ipa cells from {method!r} without recorded fluent review")


def generation_only(provenance):
    """A versioned batch label and technical tags provide no primary citation."""
    return bool(re.fullmatch(r"[a-zA-Z][a-zA-Z0-9-]*-v[0-9]+"
                             r"(?:;(?:ipa|roman|rule|alt-source|safety-rev)=[^;]+)*", provenance or ""))


def safety_revision(row, where):
    """A corrected base phrase can supersede a still-cached version of the same ID."""
    tags = [t for t in (row.get("provenance") or "").split(";") if t.startswith("safety-rev=")]
    if not tags:
        return None
    if len(tags) != 1 or not re.fullmatch(r"safety-rev=[1-9][0-9]*", tags[0]):
        errors.append(f"{where}: expected one positive safety-rev number")
        return None
    return tags[0].split("=")[1]


def check_critical_wording(row, seen, where):
    """Flag a shared translation across critical concepts in the same language."""
    cid = row["concept_id"]
    for field in ("text", "text_alt"):
        text = unicodedata.normalize("NFC", row.get(field) or "")
        # Preserve tones and vowel signs. Whitespace and punctuation alone
        # cannot distinguish a peanut restriction from a tree nut restriction.
        key = "".join(c for c in text.casefold() if not c.isspace()
                      and not unicodedata.category(c).startswith("P"))
        if not key:
            continue
        matches = seen.setdefault(key, set())
        if cid in matches:
            continue
        for other in sorted(matches):
            # Other overlaps may be valid paraphrases and need a reader to decide.
            exclusions = all(name.startswith("dietary-needs.no-") for name in (cid, other))
            issues = errors if exclusions else warnings
            issues.append(f"{where}: {cid} {field} {text!r} repeats {other}")
        matches.add(cid)


def check_phrase_sources(row, where):
    for entry in (row.get("provenance") or "").split(";"):
        tag, _, url = entry.partition("=")
        if tag not in {"text-source", "alt-source"}:
            continue
        field = "text" if tag == "text-source" else "text_alt"
        if not (row.get(field) or "").strip():
            errors.append(f"{where}: {tag} refers to an empty {field}")
        try:
            parsed = urlsplit(url)
            valid = parsed.scheme in {"http", "https"} and parsed.hostname and not re.search(r"\s", url)
        except ValueError:
            valid = False
        if not valid:
            errors.append(f"{where}: {tag} needs an HTTP(S) URL, got {url!r}")


def main():
    scripts = {r["iso15924"]: r for r in load("registry/scripts.csv")}
    languages = {r["bcp47"]: r for r in load("registry/languages.csv")}
    sections = {r["section_id"]: r for r in load("registry/sections.csv")}
    papers = load("registry/paper.csv")
    regions = {r["iso3166"]: r for r in load("registry/regions.csv")}

    for code, lang in languages.items():
        for field in ("script", "script_alt"):
            iso = lang[field]
            if iso and iso not in scripts:
                errors.append(f"languages.csv: {code} references unknown script {iso!r}")
        # Flags are built from these, so a malformed code would render as tofu.
        for region in filter(None, lang["regions"].split(";")):
            if len(region) != 2 or not region.isalpha() or region != region.upper():
                errors.append(f"languages.csv: {code} has bad region code {region!r} "
                              "(want ISO 3166-1 alpha-2, uppercase)")
        if not lang["speak_label"].strip() and code not in SILENT:
            errors.append(f"languages.csv: {code} has no speak_label")
    for iso, script in scripts.items():
        if script["font_stack"] not in STACK_FACES:
            errors.append(f"scripts.csv: {iso} names font stack "
                          f"{script['font_stack']!r}, which data/fonts/manifest.json "
                          "does not ship, so nothing in that script can be drawn")
    if not papers:
        errors.append("registry/paper.csv: no presets")

    # The key to the romanisation column, one line per (target, system). It prints in
    # the `latin` stack rather than the reader's own, because it quotes the target's
    # marks and Noto Sans Thai, Devanagari and Hebrew draw none of the tone-marked
    # pinyin vowels -- which is the asymmetry the `latin` argument here records, and
    # the reason this is checked against that stack and not against twenty-two.
    for line, row in enumerate(load("registry/romanizations.csv"), start=2):
        where = f"registry/romanizations.csv:{line}"
        declared = (languages.get(row["target"], {}).get("romanizations") or "").split(";")
        if row["target"] not in languages:
            errors.append(f"{where}: unknown target {row['target']!r}")
        elif row["system"] not in declared:
            errors.append(f"{where}: {row['target']} does not declare romanisation "
                          f"{row['system']!r}, so this line can never print")
        if not row["legend"].strip():
            errors.append(f"{where}: no legend -- a system with no mark worth explaining "
                          "should have no row at all")
        # **Fatal, because a romanisation legend is the one cell that cannot
        # degrade.** It prints in the `latin` stack whatever the target's script,
        # so a native glyph in it is an empty box in the PDF with no system font to
        # fall back to -- and a legend is precisely the row a reader consults when
        # they cannot read something. Five rows shipped that way: Marathi, Punjabi,
        # Gujarati and Nepali each illustrated a romanised letter with the letter it
        # stands for, and Armenian named the schwa with `ը`. Each one already said
        # the same thing in words beside the glyph, so the glyphs are gone and
        # nothing was lost -- except in Punjabi's `x ġ = ਖ਼ ਗ਼`, whose whole content
        # was two Gurmukhi letters, and which now names them instead.
        #
        # A warning was the wrong severity for a defect with no reading under which
        # the output is acceptable. Everything else `check_drawable` guards is a cell
        # a reader might merely find odd; this one is a box where the explanation
        # should be.
        check_drawable(row["legend"], "latin", f"{where} {row['system']} legend",
                       fatal=True)

    for code, region in regions.items():
        if len(code) != 2 or code != code.upper() or not code.isalpha():
            errors.append(f"regions.csv: bad code {code!r} (want ISO 3166-1 alpha-2)")
        try:
            confidence = int(region["confidence"])
        except ValueError:
            errors.append(f"regions.csv: {code} confidence {region['confidence']!r} is not a number")
            continue
        # Emergency numbers get printed and acted on, so a claim that they were
        # reviewed has to come with a source and a date.
        if confidence >= MIN_SAFE_CONFIDENCE:
            if not region["source"].strip():
                errors.append(f"regions.csv: {code} claims confidence {confidence} with no source")
            if not region["verified_at"].strip():
                errors.append(f"regions.csv: {code} claims confidence {confidence} with no verified_at")

    for code, lang in languages.items():
        for region in filter(None, lang["regions"].split(";")):
            if region not in regions:
                errors.append(f"languages.csv: {code} lists region {region!r}, "
                              "which registry/regions.csv does not define")

    groups = sorted({s["group"] for s in sections.values()})
    ready = [c for c, l in languages.items() if l["status"] == "ready"]
    # **Nobody speaks Morse.** It is a target -- a card of dots and dashes to learn --
    # and never a sheet's source, so the checks that look at a language as a reader
    # (its glosses of scoped concepts, its headings and emergency labels, its "I
    # speak" label) skip it. The same set is `SILENT` in build_ipa.py.
    spoken = [c for c in ready if c not in SILENT]
    partial = [c for c, l in languages.items() if l["status"] == "draft"]

    concepts = {}
    for group in groups:
        rel = f"concepts/{group}.csv"
        if not (DATA / rel).exists():
            warnings.append(f"{rel}: missing (no concepts for group {group!r} yet)")
            continue
        for row in load(rel):
            cid = row["concept_id"]
            if cid in concepts:
                errors.append(f"{rel}: duplicate concept_id {cid!r}")
            if row["section_id"] not in sections:
                errors.append(f"{rel}: {cid} references unknown section {row['section_id']!r}")
            elif sections[row["section_id"]]["group"] != group:
                errors.append(f"{rel}: {cid} belongs to group "
                              f"{sections[row['section_id']]['group']!r}, not {group!r}")
            try:
                imp = float(row["importance"])
                if not 0 <= imp <= 1:
                    errors.append(f"{rel}: {cid} importance {imp} outside 0..1")
            except ValueError:
                errors.append(f"{rel}: {cid} importance {row['importance']!r} is not a number")
            concepts[cid] = row

    if not concepts:
        errors.append("no concepts found at all")

    batch_only = defaultdict(int)
    critical_wording = defaultdict(dict)
    safety_revisions = defaultdict(dict)
    missing_critical = {}
    missing_other = {}
    for code in ready + partial:
        # Whether this language reads right to left, which decides whether a digit
        # in its text is a bidi hazard.
        lang = languages.get(code, {})
        rtl = scripts.get(lang.get("script", ""), {}).get("direction") == "rtl"
        stack = scripts.get(lang.get("script", ""), {}).get("font_stack", "")
        seen = set()
        unread = defaultdict(int)
        for group in groups:
            rel = f"lang/{code}/{group}.csv"
            if not (DATA / rel).exists():
                continue
            # A duplicate `concept_id` *within a pack* was the one shape of duplicate
            # nothing looked for. `concepts/*.csv` has been checked since the
            # beginning, but `loadLanguage` builds a dictionary and silently lets the
            # last row win -- so a re-imported edit or a careless append leaves two
            # rows for one concept, one of them dead, and every downstream count
            # agrees with itself while printing the wrong cell. Found by a hand-written
            # scan after it had already happened to `lang/it/profanity.csv`.
            in_pack = set()
            for line, row in enumerate(load(rel), start=2):
                cid = row["concept_id"]
                if cid in in_pack:
                    errors.append(f"{rel}:{line} duplicate concept_id {cid!r} -- "
                                  "loadLanguage keeps the last row and drops this one")
                in_pack.add(cid)
                seen.add(cid)
                if cid not in concepts:
                    errors.append(f"{rel}: unknown concept_id {cid!r}")
                    continue
                text = row["text"]
                is_note = concepts[cid]["default_template"] == "note"
                if not text.strip() and not is_note:
                    errors.append(f"{rel}: {cid} has empty text")
                if text != unicodedata.normalize("NFC", text):
                    errors.append(f"{rel}: {cid} text is not NFC-normalised")
                # **The Hebrew pack's two columns are one string.** `text` is the
                # unpointed spelling the card prints and `text_alt` is the same
                # letters with the vowels written, so one is the other with the
                # points stripped -- which is what makes the pointed column a
                # reading of the printed one rather than a second, differently
                # spelt phrase. It is worth a rule because the relationship is
                # invisible to anyone editing one column: pointing the *defective*
                # spelling, which is what the Academy prescribes for prose, gives
                # `תִּקְוָה` for `תקווה` -- one vav against two -- and nothing else
                # here would notice. See tmp/notes/hebrew.md for why this pack points the
                # full spelling instead.
                if code == "he" and row["text_alt"].strip():
                    bare = "".join(c for c in row["text_alt"] if c not in NIQQUD)
                    if bare != text:
                        errors.append(f"{rel}: {cid} text_alt is not text with the "
                                      f"points added -- stripping them gives {bare!r} "
                                      f"against {text!r}")
                slots = int(concepts[cid]["slots"] or 0)
                if text.strip() and text.count("{}") != slots:
                    errors.append(f"{rel}: {cid} has {text.count('{}')} slots, "
                                  f"concept declares {slots}")
                # The romanisation prints its own `{}` as the same ruled blank, so a
                # stray one is a space to fill in a sentence that has none -- three
                # Nepali cells carried one where the text has a zero-width joiner.
                for column in (c for c in row if c.startswith("romanization_")):
                    roman = row[column] or ""
                    if roman.strip() and roman.count("{}") != slots:
                        errors.append(f"{rel}: {cid} {column} has {roman.count('{}')} "
                                      f"slots, concept declares {slots}")
                # Seven concepts name a language, and `{target}` / `{source}` fill
                # from the pair. Two rules the mechanism cannot enforce itself, both
                # from `content/LANGUAGE-SLOTS.md`.
                if is_note and LANGUAGE_SLOT.search(text):
                    # A note prints source-side only, so both placeholders would
                    # resolve to constants inside one -- and hardcoded prose is
                    # clearer than a substitution that can never vary.
                    errors.append(f"{rel}: {cid} is a note and carries a language "
                                  "placeholder, which can only ever resolve one way")
                if code in LOWERCASE_LANGUAGE_NAMES and LANGUAGE_SLOT.match(text.strip()):
                    # These languages write language names lowercase, and ICU gives
                    # them that way, so a placeholder at the start of a sentence
                    # prints a lowercase initial. Reword rather than adding a
                    # capitalising token: no frame in the corpus needs one.
                    errors.append(f"{rel}: {cid} starts with a language placeholder, "
                                  f"and {code} writes language names lowercase")
                # A row's own writing prints in its language's stack whichever side
                # of the pair it lands on: as the target's script, or as the gloss
                # when this language is the reader's. Romanisation and the respelling
                # are Latin by definition, whatever the target is.
                #
                # A note is the one row that only ever prints source-side, because it
                # is prose the reader reads rather than something they show to anyone.
                # So it may use the reader's own script freely -- a Japanese reader's
                # note is Japanese -- and may not quote any other, which is exactly
                # what the shipped Mandarin card did, with its number note full of
                # empty boxes. That stays an error: a quoted script always has a
                # romanisation to fall back on, and nothing shipped violates it.
                for col in ("text", "text_alt"):
                    check_drawable(row.get(col) or "", stack,
                                   f"{rel}:{line} {cid} {col}", fatal=is_note)
                for col, value in row.items():
                    # `col` is None for a row with extra cells, which `load` reports.
                    if col and col.startswith("romanization_"):
                        check_drawable(value or "", "latin", f"{rel}:{line} {cid} {col}")
                check_ipa(row, f"{rel}:{line} {cid}", unread)
                # A right-to-left row carrying more than one digit will print with
                # the digits reversed -- 10 as 01, 1/2 as 2/1. The renderer shapes
                # a run right-to-left as a whole and nothing here implements the
                # bidi algorithm's rule that digits stay left-to-right inside an
                # RTL run, so the data has to keep them apart. Spell the number out
                # and put the numeral in text_alt.
                if rtl and sum(c.isdigit() for c in text) > 1:
                    errors.append(f"{rel}: {cid} is right-to-left and holds more than "
                                  f"one digit ({text!r}), which will print reversed. "
                                  "Spell it out and move the numeral to text_alt.")
                # Check confidence everywhere to catch shifted CSV columns.
                # A generation tag identifies a batch but gives no citation.
                section = concepts[cid]["section_id"]
                check_confidence(row, section, f"{rel}: {cid}")
                check_phrase_sources(row, f"{rel}: {cid}")
                if section in SAFETY_CRITICAL and applies_to(concepts[cid], code):
                    check_critical_wording(row, critical_wording[code], f"{rel}:{line}")
                    revision = safety_revision(row, f"{rel}:{line}")
                    if revision is not None:
                        safety_revisions[code][cid] = revision
                    if generation_only(row.get("provenance")):
                        batch_only[code] += 1
        warn_unreviewed_ipa(f"lang/{code}", unread)
        # A concept scoped to other languages is not a gap in this one.
        applicable = {cid for cid, c in concepts.items() if applies_to(c, code)}
        missing = applicable - seen
        if missing:
            critical = sorted(cid for cid in missing if concepts[cid]["section_id"] in SAFETY_CRITICAL)
            if critical:
                missing_critical[code] = critical
            other = sorted(missing.difference(critical))
            if other:
                missing_other[code] = other
            detail = f", missing critical entries: {', '.join(critical[:5])}" if critical else ""
            if len(critical) > 5:
                detail += f" and {len(critical) - 5} more"
            # Not an error, whatever the status. The concept bank is the union of
            # every sheet ported into it, so no single language covers all of it --
            # and which languages are advertised is an editorial call, recorded in
            # status and shown honestly via coverage.json.
            warnings.append(f"lang/{code}: {len(seen & applicable)} of {len(applicable)} "
                            f"concepts ({100 * len(seen & applicable) // max(1, len(applicable))}%){detail}")

    if batch_only:
        counts = ", ".join(f"{code}={n}" for code, n in sorted(batch_only.items()))
        warnings.append(f"{sum(batch_only.values())} safety-critical base rows name only a "
                        f"versioned batch for their translation. Check sources and review records ({counts})")

    # --- speaker variants -------------------------------------------------
    #
    # `data/lang/<code>/variants.csv` holds the wordings a language needs when the
    # traveller speaking is a woman rather than a man. Sparse by design and absent
    # for most languages, so nothing here requires a file to exist -- coverage is
    # reported by `scripts/speaker_coverage.mjs`, which is a gap list and not a
    # gate. What is an error is a row that can never be read: a key no language
    # declares, or a variant of a phrase this pack does not have.
    axes = defaultdict(dict)
    for row in load("registry/speaker-axes.csv"):
        held = axes[row["language"]].setdefault(row["axis"], {"values": [], "default": None})
        held["values"].append(row["value"])
        if row["default"] == "1":
            held["default"] = row["value"]
    for code, declared in sorted(axes.items()):
        if code not in languages:
            errors.append(f"speaker-axes.csv: unknown language {code!r}")
        for axis, held in sorted(declared.items()):
            # An axis with one value is not a choice, and one whose default is not
            # among its values leaves every reader in an unreachable state.
            if len(held["values"]) < 2:
                errors.append(f"speaker-axes.csv: {code}/{axis} offers "
                              f"{len(held['values'])} value(s), so it is not a choice")
            if held["default"] not in held["values"]:
                errors.append(f"speaker-axes.csv: {code}/{axis} defaults to "
                              f"{held['default']!r}, which is not one of its values")
            # Never about the listener. Replies are written neutral instead, and a
            # questionnaire about a stranger is what this design refuses.
            if re.search(r"listener|addressee|hearer", axis, re.I):
                errors.append(f"speaker-axes.csv: {code}/{axis} is about the listener, "
                              "which must never be asked -- write the reply neutral")
    # **Who is being spoken to**, in a registry of its own: never a question about the
    # reader, only a switch the reader may turn on the board, and only for what the
    # reader says -- the listener's own replies stay neutral. Its default is the base
    # row, worded so it is right to anyone, and the other values are the natural forms
    # to a man or to a woman.
    listener_axes = defaultdict(dict)
    for row in load("registry/listener-axes.csv"):
        held = listener_axes[row["language"]].setdefault(row["axis"], {"values": [], "default": None})
        held["values"].append(row["value"])
        if row["default"] == "1":
            held["default"] = row["value"]
    for code, declared in sorted(listener_axes.items()):
        if code not in languages:
            errors.append(f"listener-axes.csv: unknown language {code!r}")
        for axis, held in sorted(declared.items()):
            if held["default"] not in held["values"] or len(held["values"]) < 2:
                errors.append(f"listener-axes.csv: {code}/{axis} needs a default -- the base "
                              "row -- and at least one other form to switch to")
    for path in sorted(DATA.glob("lang/*/variants.csv")):
        code = path.parent.name
        rel = path.relative_to(DATA)
        declared = {**axes.get(code, {}), **listener_axes.get(code, {})}
        if not declared:
            errors.append(f"{rel}: {code} declares no axis in speaker-axes.csv or "
                          "listener-axes.csv, so no variant of it can ever be selected")
        # Every key the registries can actually produce. Sorted `axis=value` pairs,
        # matching `variantKey` in core/speaker.js, and never the all-defaults one --
        # that is the base row, which lives in the section file. Axes may combine, for a
        # sentence that changes with more than one of them.
        singles = {axis: [f"{axis}={value}" for value in held["values"] if value != held["default"]]
                   for axis, held in declared.items()}
        keys = set()
        for size in range(1, len(singles) + 1):
            for chosen in itertools.combinations(sorted(singles), size):
                keys |= {"|".join(sorted(parts)) for parts in itertools.product(*(singles[a] for a in chosen))}
        base_rows = {}
        for group in groups:
            src = DATA / f"lang/{code}/{group}.csv"
            if src.exists():
                for r in load(src.relative_to(DATA)):
                    base_rows[r["concept_id"]] = r
        base = set(base_rows)
        variants = load(rel)
        # A concept with rows for two axes needs their combined row too: `variantOf` tries
        # the whole key and then fewer of its parts, so without it one axis's row answers
        # for both -- a woman with the familiar switch on would be given a man's wording.
        varied = defaultdict(set)
        for row in variants:
            varied[row["concept_id"]].add(row["variant"])
        for cid, have in sorted(varied.items()):
            singles_here = sorted(k for k in have if "|" not in k)
            for i, a in enumerate(singles_here):
                for b in singles_here[i + 1:]:
                    if a.split("=")[0] != b.split("=")[0] and f"{a}|{b}" not in have:
                        errors.append(f"{rel}: {cid} has rows for {a} and {b} but none for "
                                      f"{a}|{b}, so one of them would answer for both")
        variant_unread = defaultdict(int)
        for line, row in enumerate(variants, start=2):
            where = f"{rel}:{line}"
            concept = concepts.get(row["concept_id"], {})
            check_confidence(row, concept.get("section_id"), where)
            check_phrase_sources(row, where)
            if concept.get("section_id") in SAFETY_CRITICAL and applies_to(concept, code):
                check_critical_wording(row, critical_wording[code], where)
            check_ipa(row, f"{where} {row['concept_id']}", variant_unread)
            if row["variant"] not in keys:
                errors.append(f"{where}: variant {row['variant']!r} is not a key "
                              f"{code} can produce -- want one of {sorted(keys)}")
            if row["concept_id"] not in concepts:
                errors.append(f"{where}: unknown concept_id {row['concept_id']!r}")
            elif row["concept_id"] not in base:
                errors.append(f"{where}: {code} has no base row for "
                              f"{row['concept_id']!r}, so this variant is unreachable")
            if not (row.get("text") or "").strip():
                errors.append(f"{where}: no text -- a variant with nothing to say "
                              "should not have a row")
            # The same slot rule the group files are held to, because a variant
            # replaces the row it patches: `أنا مقيمة في {}` that lost its `{}` would
            # print a sentence with the place silently missing from it, to a border
            # officer, and nothing else here would notice.
            elif row["concept_id"] in concepts:
                want = int(concepts[row["concept_id"]]["slots"] or 0)
                got = row["text"].count("{}")
                if got != want:
                    errors.append(f"{where}: has {got} slots, concept declares {want}")
        warn_unreviewed_ipa(rel, variant_unread)
        # **A variant that changes the wording and not the pronunciation.** `ipa`
        # feeds the respelling column, which is what the reader actually says out
        # loud, so a blank cell here inherits the other gender's pronunciation and
        # the card teaches her to say the wrong thing -- the exact failure the
        # row-based variant design exists to prevent. `build_ipa.py` fills this for
        # every language it has a route for, so in practice this catches the ones it
        # does not: Khmer's column is hand-analysed. A warning, because the fix is a
        # reader of that language rather than a rule.
        blind = [row["concept_id"] for row in variants
                 if not (row.get("ipa") or "").strip()
                 and (row.get("text") or "").strip()
                 and (base_rows.get(row["concept_id"], {}).get("ipa") or "").strip()]
        if blind:
            warnings.append(f"{rel}: {len(blind)} "
                            f"{'variant inherits' if len(blind) == 1 else 'variants inherit'} "
                            "the other gender's pronunciation while changing the "
                            f"wording ({', '.join(blind[:3])})")
        # **An English grammar note in a column that prints.** `literal` is a printed,
        # reader-selectable column, and six languages had used it as a translator's
        # aside -- `man speaking / woman speaking`, `-a if female` -- on rows whose
        # gender the variants table already handles. That prints a note about grammar
        # on the card where a back-translation belongs, for a distinction the reader
        # never sees. Three clauses, and the third is what makes it exact: the cell is
        # nothing but gender vocabulary, a variant row exists, and `text` shows one
        # form -- because where the text itself carries both (`ผม/ดิฉัน`) the literal
        # is doing real work by saying which is which. Fifty-eight were cleared once
        # by hand; this is so the next pack does not put them back.
        covered = {row["concept_id"] for row in variants}
        aside = [cid for cid, row in base_rows.items()
                 if cid in covered and "/" not in (row.get("text") or "")
                 and GENDER_ASIDE.fullmatch(re.sub(r"[^A-Za-z ]", " ", (row.get("literal") or "").strip()) or " ")
                 and (row.get("literal") or "").strip()]
        if aside:
            warnings.append(f"{rel}: {len(aside)} `literal` cell{'' if len(aside) == 1 else 's'} "
                            "carry an English gender note the variants already handle "
                            f"({', '.join(aside[:3])})")
        # Hebrew's `text_alt` is `text` with the vowel points added, which the group
        # loop above enforces -- so a variant that changes `text` and leaves
        # `text_alt` blank inherits the *other* gender's pointed spelling. A warning
        # rather than an error: 55 rows arrived this way and the pointing cannot be
        # derived from the unpointed string, so closing it needs a reader of Hebrew
        # and not a rule. Aggregated, because 55 identical lines say nothing 1 does.
        if code == "he":
            stale = sum(1 for row in variants
                        if not (row.get("text_alt") or "").strip()
                        and (base_rows.get(row["concept_id"], {}).get("text_alt") or "").strip())
            if stale:
                warnings.append(f"{rel}: {stale} variant{'' if stale == 1 else 's'} change "
                                "`text` but inherit the other gender's pointed "
                                "spelling in `text_alt`")

    # --- key words ------------------------------------------------------
    #
    # `data/emphasis/<code>.csv` names, per concept, the words of the sentence a
    # board sets in bold so the reader finds it at a glance; `key-tones.csv` gives some
    # concepts a colour for them too. A key that is not in the sentence can never be
    # drawn, so it is an error; one a variant's wording loses is a warning, because the
    # base form still shows it and the variant needs a reader of the language.
    TONES = {"cold", "warm", "stop", "go"}
    for line, row in enumerate(load("registry/key-tones.csv"), start=2):
        if row["concept_id"] not in concepts:
            errors.append(f"key-tones.csv:{line}: unknown concept_id {row['concept_id']!r}")
        if row["tone"] not in TONES:
            errors.append(f"key-tones.csv:{line}: tone {row['tone']!r} is not one of {sorted(TONES)}")
    keyed = []
    for path in sorted(DATA.glob("emphasis/*.csv")):
        code = path.stem
        if code not in languages:
            errors.append(f"{path.relative_to(DATA)}: unknown language {code!r}")
            continue
        rel = path.relative_to(DATA)
        keyed.append(code)
        base_rows = {}
        for group in groups:
            src = DATA / f"lang/{code}/{group}.csv"
            if src.exists():
                for r in load(src.relative_to(DATA)):
                    base_rows[r["concept_id"]] = r
        varied = defaultdict(list)
        if (DATA / f"lang/{code}/variants.csv").exists():
            for r in load(f"lang/{code}/variants.csv"):
                varied[r["concept_id"]].append(r)
        for line, row in enumerate(load(rel), start=2):
            where = f"{rel}:{line}"
            text = (base_rows.get(row["concept_id"]) or {}).get("text", "")
            if not text:
                errors.append(f"{where}: {code} has no sentence for {row['concept_id']!r}")
                continue
            keys = [k.strip() for k in row["key"].split("|") if k.strip()]
            if not keys:
                errors.append(f"{where}: no key word")
            # A key may belong to one wording only -- German `Arzt | Ärztin` -- since the
            # board bolds the keys a label contains; each must be in some wording, and
            # every wording should contain one.
            wordings = [("base", text)] + [(v["variant"], v["text"]) for v in varied[row["concept_id"]] if v.get("text")]
            for key in keys:
                if not any(key in said for _, said in wordings):
                    errors.append(f"{where}: {key!r} is in none of its wordings ({text!r})")
            for name, said in wordings:
                if keys and not any(key in said for key in keys):
                    warnings.append(f"{where}: the {name} wording {said!r} contains none of "
                                    f"{keys}, so it shows no key word")

    # --- the letters a typed name is guessed from ------------------------------
    #
    # `name-letters.csv` fills the sound keyboard's tiles (`guessSounds` in
    # core/respell.js), so every sound must be one of its keys -- a tile the keyboard
    # does not have cannot be corrected -- read from `SOUNDS` in ui/board-menu.js rather
    # than copied here. Letters are matched lower case and NFC, so a row in any other
    # form could never match.
    menu = (ROOT / "ui/board-menu.js").read_text(encoding="utf-8")
    found = re.search(r"export const SOUNDS = \[([^\]]+)\]", menu)
    if not found:
        errors.append("ui/board-menu.js: no SOUNDS array to check name-letters.csv against")
    sounds = set(re.findall(r"'([^']+)'", found.group(1))) if found else set()
    seen_letters = set()
    for line, row in enumerate(load("registry/name-letters.csv"), start=2):
        where = f"name-letters.csv:{line}"
        if row["script"] not in scripts:
            errors.append(f"{where}: unknown script {row['script']!r}")
        if row["language"] and row["language"] not in languages:
            errors.append(f"{where}: unknown language {row['language']!r}")
        letters = row["letters"]
        # Hangul is matched as its jamo, so its rows are written decomposed.
        form = "NFD" if row["script"] == "Kore" else "NFC"
        if not letters or letters != unicodedata.normalize(form, letters).lower():
            errors.append(f"{where}: letters {letters!r} are not lower-case {form}")
        # `^` and `$` mark a word's start and end, so only first and last, around letters.
        if not letters.strip("^$") or "^" in letters[1:] or "$" in letters[:-1]:
            errors.append(f"{where}: {letters!r} may have ^ only first and $ only last, around letters")
        if (row["language"], row["script"], letters) in seen_letters:
            errors.append(f"{where}: {letters!r} is read twice for {row['language'] or row['script']}")
        seen_letters.add((row["language"], row["script"], letters))
        stray = [s for s in row["sound"].split() if s not in sounds]
        if stray:
            errors.append(f"{where}: {stray} are not keys of the sound keyboard")

    # --- a template's alternatives -----------------------------------------------
    #
    # `[el|la]` is the word that agrees with what the traveller writes into a
    # template's blank, one alternative per gender in the order `genders.csv` gives
    # the language (core/alternation.js). So: only in a row with a blank to agree
    # with and no language name substituted into it (the groups' places are taken
    # before that); never on a board, whose blanks are filled with a whole sentence;
    # and a whole word outside Latin, Cyrillic and Greek, where a run cut inside a
    # word would lose its joins and its vowel signs.
    genders = defaultdict(list)
    for line, row in enumerate(load("registry/genders.csv"), start=2):
        if row["language"] not in languages:
            errors.append(f"genders.csv:{line}: unknown language {row['language']!r}")
        if not re.fullmatch(r"#[0-9a-f]{6}", row["color"]):
            errors.append(f"genders.csv:{line}: colour {row['color']!r} is not #rrggbb")
        genders[row["language"]].append(row["gender"])
    on_boards = set()

    def board_refs(node):
        if isinstance(node, dict):
            ref = node.get("phraseRef")
            if isinstance(ref, dict) and ref.get("kind") == "corpus":
                on_boards.add(ref["id"])
            for value in node.values():
                board_refs(value)
        elif isinstance(node, list):
            for value in node:
                board_refs(value)
    for path in (DATA / "boards").glob("*.json"):
        board_refs(json.loads(path.read_text(encoding="utf-8")))
    alternation = re.compile(r"\[([^\[\]{}]*\|[^\[\]{}]*)\]")
    apart = {"Latn", "Cyrl", "Grek"}

    def letter(ch):
        return unicodedata.category(ch)[0] in "LM"
    cells = [(code, path.name, row, column, row[column])
             for code in languages for path in sorted((DATA / f"lang/{code}").glob("*.csv"))
             for row in load(path.relative_to(DATA))
             for column in ("text", "text_alt", "ipa", *(c for c in row if c.startswith("romanization_")))
             if row.get(column)]
    cells += [(path.name.split("__")[0], path.name, row, "respell", row["respell"])
              for path in sorted((DATA / "respell/overrides").glob("*.csv"))
              for row in load(path.relative_to(DATA))]
    for code, name, row, column, value in cells:
        found = list(alternation.finditer(value))
        if not found:
            continue
        where = f"{code}/{name} {row['concept_id']} {column}"
        if "{}" not in value or re.search(r"\{(?:target|source)\}", value):
            errors.append(f"{where}: alternatives belong in a row with a blank and no language name")
        if row["concept_id"] in on_boards:
            errors.append(f"{where}: alternatives in a concept a board says")
        script = languages[code]["script"] if column in ("text", "text_alt") else "Latn"
        for m in found:
            n = m.group(1).count("|") + 1
            if n != len(genders[code]):
                errors.append(f"{where}: [{m.group(1)}] has {n} alternatives, and genders.csv "
                              f"gives {code} {len(genders[code])}")
            inside = (m.start() and letter(value[m.start() - 1])) or (m.end() < len(value) and letter(value[m.end()]))
            if inside and script not in apart:
                errors.append(f"{where}: [{m.group(1)}] is inside a word in {script}; write the whole word")

    # A curated respelling is written for one wording, and `text` says which: a row
    # reworded since would print its old pronunciation beside its new words.
    for path in sorted((DATA / "respell/overrides").glob("*.csv")):
        code = path.name.split("__")[0]
        said = {}
        for group in groups:
            src = DATA / f"lang/{code}/{group}.csv"
            if src.exists():
                said.update({r["concept_id"]: r["text"] for r in load(src.relative_to(DATA))})
        for row in load(path.relative_to(DATA)):
            if row["concept_id"] not in concepts:
                errors.append(f"{path.name}: unknown concept_id {row['concept_id']!r}")
            elif row.get("text") != said.get(row["concept_id"]):
                errors.append(f"{path.name}: {row['concept_id']} respells {row.get('text')!r}, but the row now "
                              f"says {said.get(row['concept_id'])!r} -- rewrite the respelling or remove it")

    # A respelling rule table is a borrowed pronunciation key plus named
    # departures from it, and both halves are load-bearing. Every standard worth
    # borrowing has to be overruled somewhere, always for the same reason -- the
    # standard produces a permanent spelling and we produce a disposable hint -- so
    # a table with a `derives_from` and no `deviations` is either unfinished or
    # claiming a fidelity it does not have. That is also the answer to "why does
    # our Korean not match the official transcription", which is a question a
    # reader will eventually ask.
    SLOTS = {"onset", "nucleus", "coda", "any"}
    POLICY_VALUES = {"stress": {"caps", "acute", "grave", "prime", "none"},
                     "length": {"none", "double", "colon", "accent"},
                     "tone": {"keep", "drop"},
                     "fixups": {"first", "all"},
                     # `script` relabels the finished respelling into a writing system
                     # the rules cannot be authored in, which today is Klingon pIqaD.
                     # A typo here would be silent -- an unknown device is simply not
                     # applied and the column prints Latin -- which is the same class
                     # of failure the other four are listed for.
                     "script": {"none", "piqad"}}
    listed = set(json.loads((DATA / "respell/rules/index.json").read_text(encoding="utf-8")))
    for path in sorted((DATA / "respell/rules").glob("*.json")):
        if path.name == "index.json":
            continue
        table = json.loads(path.read_text(encoding="utf-8"))
        where = path.stem
        status = table.get("status", "draft")
        if status not in ("draft", "ready"):
            errors.append(f"respell/rules/{where}: status {status!r}, not draft or ready")
        if status != "ready":
            # A table under construction is a legitimate state -- it is worked on in
            # place, because `respell_check.mjs` reads this directory so it can be
            # run before it ships. So the checks below are held until its author
            # says it is finished.
            warnings.append(f"respell/rules/{where}: draft, so nothing loads it yet")
            continue
        if where not in listed:
            errors.append(f"respell/rules/{where}: ready but not in index.json -- "
                          f"run `npm run shell`")
        if where != f"{table.get('source')}__{table.get('accent')}":
            errors.append(f"respell/rules/{where}: source/accent disagree with the filename")
        if not table.get("derives_from"):
            errors.append(f"respell/rules/{where}: no derives_from -- name the key it "
                          f"borrows, or say it was read off the corpus")
        elif not table.get("deviations"):
            errors.append(f"respell/rules/{where}: derives_from with no deviations")
        # `reader_onsets` is IPA clusters, so it must not contain output letters --
        # it is intersected with the table read off the target, which is IPA.
        max_onset = (table.get("policy") or {}).get("max_onset", 3)
        for cluster in (table.get("policy") or {}).get("reader_onsets", "").split():
            if len(cluster) < 2:
                errors.append(f"respell/rules/{where}: reader_onsets has {cluster!r}, "
                              f"which is one phoneme rather than a cluster")
            # Counted in characters, which over-counts a modified consonant -- so
            # this catches only the clear case, an entry no `max_onset` can consult.
            elif len(cluster) > max_onset + 2:
                errors.append(f"respell/rules/{where}: reader_onsets has {cluster!r}, "
                              f"which is longer than max_onset={max_onset} can admit")
        for field, allowed in POLICY_VALUES.items():
            value = (table.get("policy") or {}).get(field)
            if value is not None and value not in allowed:
                errors.append(f"respell/rules/{where}: policy.{field}={value!r}, "
                              f"not one of {sorted(allowed)}")
        for rule in table.get("phonemes", []):
            if rule.get("slot") not in SLOTS:
                errors.append(f"respell/rules/{where}: phoneme {rule.get('ipa')!r} has "
                              f"slot {rule.get('slot')!r}")
            if not rule.get("ipa"):
                errors.append(f"respell/rules/{where}: a phoneme rule with no ipa")
        # A fixup that does not compile is silent: `createRespeller` builds the
        # RegExp at load time and the whole pair loses its respelling column.
        for fixup in table.get("syllable_fixups", []):
            try:
                re.compile(fixup["match"])
            except re.error as exc:
                errors.append(f"respell/rules/{where}: fixup {fixup['match']!r} "
                              f"does not compile ({exc})")
        for target in table.get("targets", {}):
            if target not in languages:
                errors.append(f"respell/rules/{where}: targets block for unknown "
                              f"language {target!r}")
        # The reader's own key to the respelling column, which the `legend` head slot
        # prints in the reader's face -- so it is checked against the reader's stack,
        # the same asymmetry the section titles and emergency labels are checked for.
        # Nothing checked this until the slot grew a second half, and the nine tables
        # that already had a legend had never been read by a face.
        src = table.get("source")
        if table.get("legend") and src in languages:
            stack = scripts.get(languages[src]["script"], {}).get("font_stack", "")
            check_drawable(table["legend"], stack, f"respell/rules/{where} legend")
    for key in sorted(listed):
        if not (DATA / f"respell/rules/{key}.json").exists():
            errors.append(f"respell/rules/index.json lists {key}, which does not exist")

    # Coverage drives the gallery. Declared status is intent; this is fact, and a
    # language with no rows must not offer a button that produces an empty sheet.
    # `emphasis`: the languages with key words, so a board asks only for files that
    # exist -- offline, asking for one that does not is a failed load.
    coverage = {"total": len(concepts), "languages": {}, "emphasis": sorted(keyed),
                "missingCritical": missing_critical, "missingOther": missing_other,
                "safetyRevisions": safety_revisions}
    for code in languages:
        have = 0
        for group in groups:
            rel = f"lang/{code}/{group}.csv"
            if (DATA / rel).exists():
                have += sum(1 for r in load(rel) if r["text"].strip() or
                            concepts.get(r["concept_id"], {}).get("default_template") == "note")
        coverage["languages"][code] = have
    (DATA / "coverage.json").write_text(json.dumps(coverage, indent=2) + "\n", encoding="utf-8")
    # Two things a reader sees only if their *own* language supplies them, and that
    # nothing else checks -- because coverage is scored against a language as a
    # sheet's target, and both of these are read off it as a sheet's source.
    #
    # A `note` is prose about the target written for the reader: Chinese
    # classifiers, Japanese counters. It renders from the source row, so a language
    # missing that row loses the note entirely and a language with a blank row used
    # to draw an empty box. Spanish had one worse than either -- a note about
    # Spanish numerals sitting in a concept scoped to Chinese, so a Spanish reader
    # learning Chinese got a paragraph about Spanish.
    note_ids = [cid for cid, c in concepts.items() if c["default_template"] == "note"]
    for cid in note_ids:
        blank = []
        # A language is never its own sheet's source, so a note scoped to one needs
        # no text in it: the Thai politeness note is read by everyone learning Thai,
        # which is everyone except Thai speakers.
        scope = {c.strip() for c in (concepts[cid].get("applies_to") or "").split(";") if c.strip()}
        for code in sorted(set(spoken) - scope):
            group = sections[concepts[cid]["section_id"]]["group"]
            rel = f"lang/{code}/{group}.csv"
            if not (DATA / rel).exists():
                blank.append(code)
                continue
            row = next((r for r in load(rel) if r["concept_id"] == cid), None)
            if not row or not row["text"].strip():
                blank.append(code)
        if blank:
            warnings.append(f"concepts: the note {cid!r} has no text for "
                            f"{', '.join(blank)}, so those readers do not get it")

    # **The mirror of the note rule, for the other kind of source-side row.** A
    # concept with an `applies_to` renders only on the targets it names -- but on
    # those pairs the *gloss* is read from whichever of the other eighteen languages
    # is the source, and `buildBlocks` drops a row with no source row at all. So a
    # scoped concept needs text in every ready language *outside* its scope, and
    # nothing checked it: coverage is scored against a language as a sheet's target,
    # and a concept scoped away from it is not in its applicable set.
    #
    # The eight currencies the `coordinator-gaps-v2` batch added -- the won, the
    # euro, the lira, the dong, the ruble, the rupiah, the shilling, the baht -- got
    # an English gloss row and no other, so `numbers-money.baht` at importance 0.80
    # prints on `th <- en` and on none of the seventeen other Thai pairs. The
    # zh-Hans and ja concepts of the same shape do have their rows, which is what
    # makes this an omission rather than a design.
    for cid, concept in concepts.items():
        scope = {c.strip() for c in (concept.get("applies_to") or "").split(";") if c.strip()}
        if not scope or concept["default_template"] == "note":
            continue                              # notes have their own rule above
        group = sections[concept["section_id"]]["group"]
        blank = [code for code in sorted(set(spoken) - scope)
                 if not (DATA / f"lang/{code}/{group}.csv").exists()
                 or not next((r for r in load(f"lang/{code}/{group}.csv")
                              if r["concept_id"] == cid and r["text"].strip()), None)]
        if blank:
            warnings.append(f"concepts: {cid!r} is scoped to {'/'.join(sorted(scope))} "
                            f"but has no gloss in {', '.join(blank)}, so it prints on "
                            f"{len(spoken) - len(scope) - len(blank)} of its "
                            f"{len(spoken) - len(scope)} pairs")

    # **A word row and its symbol row must print on the same cards.** The pair is one
    # fact said twice -- the name of the money and the sign beside a price -- and a
    # card carrying one without the other is not a shorter card, it is a sign nobody
    # can read or a word nobody can point at.
    #
    # This is not a hypothetical invariant. `numbers-money.franc` was scoped
    # `de;fr;it;sw;ha` while `franc-symbol` was scoped `...;yo`, so a Yoruba card
    # printed `F CFA` with no word beside it. The concept's own note argues the
    # widening at length -- "Yoruba is indigenous to, not merely spoken in, both
    # Benin and Togo" -- and the symbol row's note says "yo joins for the same reason
    # as the row above", so the intent was recorded in the file and one of the two
    # `applies_to` fields was simply never edited. An error rather than a warning,
    # because there is no reading of the pair under which the two scopes differing is
    # what someone meant.
    for cid, concept in concepts.items():
        sibling = concepts.get(f"{cid}-symbol")
        if not sibling:
            continue
        word = (concept.get("applies_to") or "").strip()
        symbol = (sibling.get("applies_to") or "").strip()
        if word != symbol:
            errors.append(f"concepts: {cid!r} applies to {word or '(all)'} but "
                          f"{cid + '-symbol'!r} applies to {symbol or '(all)'}; a word "
                          f"and its symbol have to print on the same cards")
        # **And they must fall on the same side of every priority step**, which is
        # the other way the pair can come apart and the one that had actually
        # happened. Sharing `applies_to` only says they reach the same *cards*; the
        # ladder then decides which rows on a card print, and a pair straddling a
        # step prints one of the two.
        #
        # `numbers-money.pound` was 0.790 against `pound-symbol` 0.730 where every
        # other currency pair in the file is 0.800/0.740, so at `wide` -- whose step
        # is 0.74 -- the English card printed the word `pound` and no `GBP`, on the
        # most-read pack in the corpus. Nothing looked, because the scope check above
        # was satisfied and each row's own importance is perfectly reasonable.
        #
        # The steps are duplicated from `PRIORITY_STEPS` in `core/pack.js` rather
        # than parsed out of it: five numbers, and a regex over JavaScript to read
        # them would be the more fragile of the two couplings.
        try:
            above = {step for step in (0.74, 0.82, 0.85, 0.95)
                     if (float(concept["importance"]) >= step)
                     != (float(sibling["importance"]) >= step)}
        except ValueError:
            above = set()  # a malformed importance is already an error elsewhere
        if above:
            errors.append(f"concepts: {cid!r} at importance {concept['importance']} "
                          f"and {cid + '-symbol'!r} at {sibling['importance']} "
                          f"straddle the priority step(s) {sorted(above)}, so a card "
                          "at that level prints one of the pair. Give them "
                          "importances on the same side of every step.")

    # The emergency note's service words and its frame come from the registry in the
    # reader's language. Absent, they fall back to English, which is what every
    # sheet not glossed into English was printing.
    wanted_labels = {"_frame"}
    for r in regions.values():
        for part in r["emergency_numbers"].split(";"):
            label = part.strip().split(" ", 1)
            if len(label) == 2 and label[1].strip():
                wanted_labels.add(label[1].strip())
    # Both of these, and the section headings beside them, print in the *source's*
    # face -- they are the reader's own furniture rather than anything shown to a
    # local -- so a Korean heading is only ever set in the Korean stack. That
    # asymmetry is why the U+30FB middle dot in thirty Korean and Chinese headings
    # went unnoticed until it drew a row of boxes: no check ever looked at a
    # language as a sheet's source.
    for code in sorted(spoken):
        stack = scripts.get(languages[code]["script"], {}).get("font_stack", "")
        rel = f"registry/section-titles/{code}.csv"
        if (DATA / rel).exists():
            for line, row in enumerate(load(rel), start=2):
                check_drawable(row["title"], stack,
                               f"{rel}:{line} {row['section_id']} title")

        rel = f"registry/emergency-labels/{code}.csv"
        rows = load(rel) if (DATA / rel).exists() else []
        missing = wanted_labels - {r["label"] for r in rows}
        if missing:
            warnings.append(f"registry/emergency-labels: {code} is missing "
                            f"{len(missing)} of {len(wanted_labels)} labels, so its "
                            "emergency note prints in English")
        for line, row in enumerate(rows, start=2):
            check_drawable(row["text"], stack, f"{rel}:{line} {row['label']} text")
        # The frame is the only string here with placeholders, and dropping one is
        # silent: `{numbers}` missing prints the country and no numbers at all,
        # under the Emergency heading, which is the worst possible place for it.
        frame = next((r["text"] for r in rows if r["label"] == "_frame"), "")
        for token in ("{region}", "{numbers}"):
            if frame and token not in frame:
                errors.append(f"{rel}: the _frame has no {token}, so the "
                              "emergency note would print without it")

    # **The redundancy table has to match what it came from, and say which that is.**
    # `registry/redundancy.csv` says which concepts substitute for which, and
    # `core/solve/weights.js` discounts an item once for every substitute already on
    # the card. A row gets there one of two ways and `provenance` names which:
    #
    #   * `rated` -- aggregated from the independent passes in the file beside it, so
    #     a row edited here by hand is a judgement nobody made.
    #   * `rule:<name>` -- asserted by a named rule in `build_redundancy.RULES`,
    #     which is how `numbers-money` is modelled: 36% of the candidate pairs, and
    #     mechanical enough that a rule is more defensible than 12,000 judgements.
    #
    # Both halves are regenerated by `python3 scripts/build_redundancy.py`, so the
    # check is the same either way -- rebuild and compare. **What must not be shared
    # is the pass count.** An asserted row carries none, because none were made;
    # writing `passes,agree = 3,3` beside a rule would be the one thing this gate
    # exists to catch, a rating that no rater produced.
    rel = "registry/redundancy-ratings/passes.csv"
    pass_rows = load(rel)
    unknown = {r["relation"] for r in pass_rows} - set(build_redundancy.RELATIONS)
    if unknown:
        errors.append(f"{rel}: {', '.join(sorted(unknown))} is not a relation")
    else:
        redundancy_concepts = build_redundancy.load_concepts()
        expected = build_redundancy.build_table(
            redundancy_concepts, build_redundancy.aggregate(pass_rows),
            build_redundancy.derive_asserted(redundancy_concepts))
        if [dict(r) for r in load("registry/redundancy.csv")] != expected:
            errors.append("registry/redundancy.csv does not match "
                          f"{rel} and build_redundancy.RULES "
                          "-- run `python3 scripts/build_redundancy.py`")

    provenances = {"rated"} | {f"rule:{name}" for name, _ in build_redundancy.RULES}
    seen = set()
    asserted_rows = 0
    for n, row in enumerate(load("registry/redundancy.csv"), start=2):
        where = f"registry/redundancy.csv:{n}"
        for side in ("concept_a", "concept_b"):
            if row[side] not in concepts:
                errors.append(f"{where}: unknown concept {row[side]!r}")
        # Symmetric, so each pair is stored once in id order. Both directions on
        # disk would be two rows that could disagree.
        if row["concept_a"] >= row["concept_b"]:
            errors.append(f"{where}: {row['concept_a']!r} x {row['concept_b']!r} "
                          "is not in id order")
        if (row["concept_a"], row["concept_b"]) in seen:
            errors.append(f"{where}: duplicate pair")
        seen.add((row["concept_a"], row["concept_b"]))
        if row["provenance"] not in provenances:
            errors.append(f"{where}: provenance {row['provenance']!r} is neither "
                          "`rated` nor a rule build_redundancy.RULES defines")
        elif row["provenance"] == "rated":
            if int(row["passes"] or 0) < 2:
                errors.append(f"{where}: rated by {row['passes']} pass(es); one judge "
                              "is one judge, so a relation needs at least two")
            if int(row["agree"] or 0) > int(row["passes"] or 0):
                errors.append(f"{where}: {row['agree']} of {row['passes']} passes agreed")
        else:
            asserted_rows += 1
            if row["passes"] or row["agree"]:
                errors.append(f"{where}: {row['provenance']} is a rule, but the row "
                              f"claims {row['passes']} pass(es) -- an asserted "
                              "relation has no raters to count")

    reviewed = sum(1 for r in regions.values() if int(r["confidence"] or 0) >= MIN_SAFE_CONFIDENCE)
    if reviewed < len(regions):
        warnings.append(f"registry/regions.csv: {len(regions) - reviewed} of {len(regions)} "
                        "regions have unreviewed emergency numbers, which are withheld "
                        "from sheets until a fluent speaker confirms them")

    rated_pairs = len({(r["concept_a"], r["concept_b"]) for r in pass_rows})
    print(f"data/registry/redundancy.csv  {len(seen)} relations "
          f"({len(seen) - asserted_rows} rated, {asserted_rows} asserted by rule) "
          f"from {rated_pairs} rated pairs of "
          f"{len(concepts) * (len(concepts) - 1) // 2}")
    print(f"data/coverage.json  " + ", ".join(
        f"{c}={n}" for c, n in coverage["languages"].items() if n))

    for w in warnings:
        print(f"warn  {w}")
    for e in errors:
        print(f"ERROR {e}")
    print(f"\n{len(concepts)} concepts, {len(sections)} sections, "
          f"{len(ready)} ready languages, {len(errors)} errors, {len(warnings)} warnings")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
