// Shared shapes for the whole app. Types only -- this module emits nothing at runtime.
// All lengths are PostScript points (1/72in) unless a name says otherwise.

/**
 * One column of data an item can show. `script` is the target language's own
 * orthography, `gloss` is the source language's rendering of the same concept.
 * @typedef {'script'|'script_alt'|'roman'|'ipa'|'gloss'|'respell'|'literal'|'numeral'} FieldId
 */

/**
 * Where a field sits inside an item's sub-grid, and how it is drawn. No font is
 * named here: which face a field needs follows from the field itself (`script`
 * is the target language's, `gloss` the source language's, `roman`/`ipa` are
 * always Latin) so it is resolved once in render/fonts.js instead of being
 * repeated in every theme.
 * `align` is direction-relative: 'start' hugs the reading-order-leading edge.
 * @typedef {Object} FieldStyle
 * @property {FieldId} field
 * @property {number} row
 * @property {number} col
 * @property {number} size
 * @property {number} leading
 * @property {boolean} bold
 * @property {boolean} italic
 * @property {'ink'|'muted'|'section'} color
 * @property {'start'|'end'|'center'} align
 * @property {boolean} [condensed]  use the narrow Latin face, cf. \tablelatin
 */

/**
 * A parameterised item shape. This one type replaces the reference document's
 * `\entry` / `\vocabentry` / `\routeitem` plus its eight `\reftable*` variants:
 * they differ only in grid size, type scale, and whether column widths are
 * solved per row (phrase rows) or shared across the group (reference tables).
 * @typedef {Object} ItemTemplate
 * @property {string} id
 * @property {number} rows
 * @property {number} cols
 * @property {FieldStyle[]} fields
 * @property {'per-row'|'shared'} widthMode
 * @property {[number,number,number,number]} pad  top,right,bottom,left inside the item box
 * @property {number} colGap
 * @property {number} rowGap     may be negative; the reference tucks the second line up
 * @property {boolean} shadeAlternate
 * @property {number} accentPt   left border rule, in the section colour
 * @property {number} rulePt     bottom hairline
 * @property {number} stretch    glue weight after each item (the `\rowflex` fil)
 * @property {number} [rowStretch]  multiplies grid row height, cf. `\arraystretch`
 * @property {'top'|'middle'} [valign] cell alignment within a grid row
 * @property {number} [minFrac]     column-width search bounds, as fractions of usable width
 * @property {number} [maxFrac]
 */

/**
 * @typedef {Object} ItemRow
 * @property {string} conceptId
 * @property {Partial<Record<FieldId,string>>} values
 * @property {number} weight   coverage value, used by the add/subtract solver
 * @property {Partial<Record<FieldId, import('./alternation.js').Group[]>>} [alternates]
 *   where a field's alternatives for the slot's gender sit in its printed text
 * @property {ItemRow[]} [members]  original rows before merging, including the first
 * @property {string[]} [mergedFrom]  other concepts that came out as the same
 *   target text and were folded into this row. They are on the sheet, inside this
 *   row's gloss -- anything asking "is this concept shown?" has to count them, or
 *   the balance solver offers to add a phrase that is already printed.
 */

/**
 * Content is a flat, ordered list of blocks. Section grouping is carried on the
 * block rather than nested, because every consumer (breaking, reordering,
 * rendering) wants the flat sequence.
 * @typedef {Object} Block
 * @property {'heading'|'items'|'note'} kind
 * @property {string} [conceptId]   selectable note
 * @property {string} sectionId
 * @property {string} colorRole
 * @property {number} stretch
 * @property {1|2|3} [level]        heading only
 * @property {string} [text]        heading and note
 * @property {string|null} [icon]   heading only
 * @property {string} [templateId]  items only
 * @property {ItemRow[]} [rows]     items only
 */

/**
 * @typedef {Object} Geometry
 * @property {number} pageW
 * @property {number} pageH
 * @property {number} marginTop
 * @property {number} marginBottom
 * @property {number} marginLeft
 * @property {number} marginRight
 * @property {number} columns
 * @property {number} columnGap
 * @property {number} faces
 * @property {number} [fold]  panels a face folds into, 2 or 3. `pageW` is the whole
 *   sheet and the columns are a whole number per panel, so they always divide: the
 *   gutters at the folds widen by `FOLD_GUTTER` and a dashed fold line is drawn down
 *   each. Absent or 0 is a flat card.
 * @property {'panel'|'sheet'} [foldSized]  what the size the reader chose measures on
 *   a folded card: the folded card (`panel`, the default -- the sheet is that times
 *   the fold) or the unfolded sheet (`sheet` -- each panel is a fraction of it).
 * @property {boolean} [screen]  a preset that is displayed rather than printed --
 *   the phone card. It has no back, so there is nothing to duplex and no reason for
 *   its faces to come in pairs.
 * @property {{top:number, bottom:number}} [reserve]  fractions of the page height
 *   kept clear at each end, for the parts of a lock screen the operating system
 *   draws over. Only meaningful on a `screen` preset. Fractions rather than points
 *   because it is a fraction of a screen that gets covered whatever the screen's
 *   size, and because neither OS publishes a figure -- see `RESERVE_CHOICES`.
 */

/**
 * Printer/paper facts that change the safe area and the legibility floor.
 * @typedef {Object} PaperSpec
 * @property {string} presetId
 * @property {boolean} borderless
 * @property {number} oversprayPct     borderless enlargement to inset against
 * @property {number} nonprintablePt   hardware margin when bordered
 * @property {number} minRulePt
 * @property {number} minSizeDelta     added to each script's min size
 */

/**
 * A line along the top or bottom of every face, outside the columns.
 *
 * Two slots rather than one string, because the useful cases are a label on one
 * side and a folio on the other -- and a folio belongs in a corner. `custom` takes
 * `text`; the rest are derived, so they stay right when the pair or the region
 * changes.
 * @typedef {'none'|'page'|'pair'|'region'|'legend'|'theme'|'logo'|'custom'} HeadSlot
 *
 * A line of furniture along one edge, in three positions.
 *
 * Each position takes a *list* of slots, joined with a bullet, because the useful
 * shapes are combinations: a folio in one corner, the pair in the other, and the
 * local emergency number in the middle where a stranger can find it. A single slot
 * is still accepted and read as a list of one, so a spec saved before that change
 * keeps working.
 *
 * **Position is which field the band sits in, not a value inside it.** It was an
 * `at` of `'none' | 'top' | 'bottom'`, which made a header and a footer mutually
 * exclusive for no reason other than the shape of the type -- and a folio at the
 * foot with the emergency number at the head is an obvious thing to want. So
 * `spec.head` is the top band and `spec.foot` the bottom one, each absent when it is
 * off. `headBands` in `core/solve/index.js` migrates the old form.
 * @typedef {Object} HeadBand
 * @property {'full'|'left'|'center'|'right'} [span]  where the band's content sits.
 *   `full` distributes the three positions across the width, as a running head
 *   normally does. The other three concatenate all three positions into one group at
 *   that edge, for a reader who wants a tab rather than a rule of furniture across
 *   the whole face.
 * @property {HeadSlot|HeadSlot[]} [left]
 * @property {HeadSlot|HeadSlot[]} [center]
 * @property {HeadSlot|HeadSlot[]} [right]
 * @property {string} [text]  for a `custom` slot
 * @property {string} [fill]  a theme colour key, or `section` for whichever section
 *   owns most of the face. Set, the band's content sits on a solid rectangle of that
 *   colour in white type, flush with the page edge at whichever corner `span` names
 *   -- a tab, so a stack of printed cards can be told apart by their edges without
 *   reading them. Unset, the band is type on paper.
 * @property {'band'|'corner'|'edge'} [fillReach]  how much of the face's edge that
 *   rectangle takes. `span` says where the band's *content* sits; this says how far
 *   its *colour* goes, and the two are different axes -- the content is placed
 *   horizontally, the colour grows vertically, into the margin the columns never had.
 *   `band` (the default, and what a tab has always been) is the band's own strip,
 *   projecting in from the side: there is paper above it. `corner` runs on to the
 *   page's own top or bottom edge, so the colour fills the corner and is flush on two
 *   sides. `edge` adds a rail of the same colour down the outer margin beside the
 *   column the tab sits over, from the top of the face to the bottom, for a stack
 *   fanned sideways rather than offset up the page -- except under `span: 'center'`,
 *   which has no outer margin to run down and keeps the corner alone, the same reason
 *   a centred tab does not bleed sideways either. A tab is charged to the columns its
 *   `span` covers and no more, whatever its reach; the rail alone asks for room, as a
 *   lane beside the outer columns -- a band's width and a column gap -- so the
 *   columns move in to make room rather than having colour laid against their words.
 * @property {string} [colour]  a theme colour key -- `ink`, `muted`, or
 *   `roles.<role>` -- for every part in this band. Unset keeps the default, which is
 *   muted with emphasis promoted to ink; set, it colours the whole band and emphasis
 *   is carried by weight alone. Emphasis and colour are different questions and the
 *   band had only the first.
 *
 * The shape this replaced, still read from saved specs, `data/presets.json` and
 * exported sheets.
 * @typedef {Object} RunningHead
 * @property {'none'|'top'|'bottom'} at
 * @property {HeadSlot|HeadSlot[]} [left]
 * @property {HeadSlot|HeadSlot[]} [center]
 * @property {HeadSlot|HeadSlot[]} [right]
 * @property {string} [text]
 */

/** One run of head furniture: its text and whether it carries emphasis. A part is
 * bold where the thing it names is what a stranger has to read first -- the digits
 * of an emergency number, and nothing else so far.
 *
 * `latin` sets the part in the Latin face rather than the reader's, which the
 * romanisation half of the `legend` slot needs: it quotes the target's own marks, and
 * Noto Sans Thai, Devanagari and Hebrew draw none of `ǎ ǐ ǒ ǔ ṭ ḍ ṇ ṣ`.
 *
 * `logo` marks the part that is the mark rather than type: its `text` is a word
 * joiner, so it survives the trims that drop blank parts, and it is measured and
 * drawn from `core/logo-shapes.js` instead of a face.
 * @typedef {{text:string, bold:boolean, latin?:boolean, sep?:boolean, logo?:boolean}} HeadPart */

/**
 * What a section may set apart from the card: the options that shape an item rather
 * than the card as a whole. A key that is absent follows the card.
 * @typedef {Object} SectionFormat
 * @property {number} [across]  how many items stand side by side in one column; 1, the
 *   card's own, when absent
 * @property {SheetSpec['arrangement']} [arrangement]
 * @property {SheetSpec['split']} [split]
 */

/**
 * @typedef {Object} SheetSpec
 * @property {string} target
 * @property {string} source
 * @property {string} accent
 * @property {string} romanization
 * @property {string} register
 * @property {Record<string,string>} [speaker]  what the reader has told the app
 *   about themselves, per axis — `{ speaker_gender: 'feminine' }`. Part of the spec
 *   rather than a global, because it changes the words and therefore the measured
 *   widths, and an exported sheet that did not carry it would come back different.
 *   Absent means unset, which resolves to every language's own declared default and
 *   is what the corpus has been printing all along. See `core/speaker.js`.
 * @property {string} region  ISO 3166-1 alpha-2; supplies local emergency numbers
 * @property {FieldId[]} fieldSet
 * @property {Geometry} geometry
 * @property {PaperSpec} paper
 * @property {string} themeId
 * @property {Record<string,string>} [themeColors]  overrides on the theme's own
 *   palette, keyed as the theme files are: `ink`, `muted`, `rule`, `shade`,
 *   `paper`, and `roles.<role>` for a section colour. Set when the reader has
 *   picked colours of their own; `themeId` still names the theme underneath, so
 *   everything not overridden -- type sizes, leadings, rules -- comes from it.
 * @property {'sans'|'serif'|'cond'|'cond-serif'} typeface  a script with no such
 *   variant falls back to its plain stack, which is why a condensed Mandarin sheet
 *   is condensed Latin against unchanged Han
 * @property {'full'|'low-ink'|'mono'} inkMode
 * @property {import('./ornaments.js').OrnamentStyle} [ornamentStyle] decorative
 *   section rules and corner flourishes. Absent means classic; never changes fitting.
 * @property {HeadBand|RunningHead} [head]  the band along the top. The second form is
 *   a spec saved before a header and a footer could both be on, and `headBands`
 *   migrates it -- including an `at: 'bottom'`, which becomes the foot.
 * @property {HeadBand} [foot]  the band along the bottom
 * @property {BackgroundSpec} [background]  the paper's own colour. Absent or `none`
 *   is white, which is the default and what the reference card is.
 * @property {boolean} autoFaces  let the solver add or drop pairs of faces
 * @property {number} padding  extra breathing room around every text element, in
 *   points at nominal type size. Named for what it does: larger means more space.
 *   It was called `density`, which meant the opposite of its effect.
 * @property {'mixed'|'two-column'|'one-row'|'stacked'} arrangement  item field layout
 * @property {'consistent'|'adaptive'} [split]  whether the divider between an
 *   item's two halves is solved once per section or once per row. Defaults to
 *   `consistent`; per row is worth 5-23% of type size and is what the hand-built
 *   reference sheets do
 * @property {boolean} [flush]  whether a column the glue leaves short is brought to the
 *   foot of the face by sharing the rest of the room between its items. On unless
 *   `false`; see `placeColumn` in `core/solve/justify.js`
 * @property {Record<string,string>} [sectionColors]  section id -> colour role,
 *   overriding the registry's own. Colour is how the sheet codes its sections, so
 *   which section takes which is an editorial choice rather than a fact.
 * @property {Record<string, string[]>} [itemOrder]  section id -> its rows in the order
 *   the reader dragged them into, by concept id. Absent is the default order; see
 *   `sectionOrder` in `core/pack.js`.
 * @property {Record<string, SectionFormat>} [sectionFormats]  section id -> the format
 *   that section keeps in place of the card's. Absent, or a section absent from it,
 *   is the card's own format.
 * @property {{level:'beginner'|'intermediate'|'advanced',
 *   kept:{selection:{sections:Record<string,boolean>, items:Record<string,boolean>},
 *   autoFaces:boolean, faces:number}}} [lockScreen]  a screen card set up as a lock
 *   screen for a level of the language (`lockScreenSelection` in `ui/chips.js`), and
 *   what it set aside to be, so Off puts it back. Absent is off. Nothing in `core/`
 *   reads it: the selection and the face count it chose are the spec's own fields.
 * @property {RunningHead} [head]  a line of furniture along the top or bottom
 * @property {number} scale
 * @property {number} priority  keep only concepts whose `importance` reaches this,
 *   0 for all of them. A floor on the corpus rather than a count, so the same
 *   setting means the same content on every pair: importance is a property of the
 *   concept, and every language realises the same bank. An item the reader ticked
 *   by hand outranks it -- see `buildBlocks`.
 * @property {{sections:Record<string,boolean>, items:Record<string,boolean>}} selection
 */

/** `opacity` is only ever set by a `soft` row box, which is what lets a page
 * background show through the row shading. Both renderers take it natively -- SVG as
 * `fill-opacity`, `pdf-lib` as `opacity` -- so nothing has to pre-blend, which
 * matters because a `sections` or `flag` wash is a different colour under every row.
 * @typedef {{x:number,y:number,w:number,h:number,fill:string,r?:number,opacity?:number}} Rect */

/**
 * A wash behind the columns. `tint` takes `color`; `flag` reads the countries that
 * speak the target language and `sections` the sheet's own section colours, so
 * neither needs one. `strength` is how far from paper it goes, 0 to 1 -- the default
 * is 0.06, and much past 0.15 the muted 5pt type starts to lose contrast.
 * @typedef {Object} BackgroundSpec
 * @property {'none'|'tint'|'flag'|'sections'} mode
 * @property {string} [color]
 * @property {number} [strength]
 * @property {number} [rowShading]  how opaque the alternating item shading is, 0 to
 *   1, default 1. The shade colour is the theme's own; this is only how much of it
 *   there is, so a page background shows through as it comes down and at 0 the boxes
 *   are gone. A slider rather than three named modes, because the useful values are
 *   in between and naming them was guessing which ones.
 * @property {string[]} [flagRegions]  which of the target language's countries the
 *   `flag` wash reads, as ISO 3166-1 alpha-2. Absent means the registry's first two,
 *   which is what this did unconditionally -- so a Spanish card was always Spain and
 *   Mexico and an Arabic one always Saudi Arabia and Egypt, whoever was holding it.
 */

/** Text already broken to a single line and positioned. Renderers do not re-wrap.
 * @typedef {Object} TextRun
 * @property {string} text
 * @property {number} x        left edge after alignment
 * @property {number} y        baseline
 * @property {string} fontId
 * @property {number} size
 * @property {string} fill
 * @property {boolean} bold
 * @property {boolean} italic
 * @property {'ltr'|'rtl'} dir
 */

/** Icon geometry; `name` is resolved against data/icons.json by the renderer.
 * @typedef {{x:number,y:number,size:number,name:string,fill:string}} IconMark */

/** Decorative path in local point coordinates, with its full ink inside w × h.
 * @typedef {{x:number,y:number,w:number,h:number,d:string,stroke:string,strokeWidth:number,fill?:string}} PathMark */

/** @typedef {{x:number,y:number,w:number,h:number,conceptId?:string,sectionId?:string}} HitBox */

/** `rotate` is a whole-page rotation in degrees, set by imposition when a
 * duplex flip would otherwise print the back of a card upside down.
 * @typedef {{rects:Rect[], runs:TextRun[], icons:IconMark[], hits:HitBox[], paths?:PathMark[], rotate?:number}} Face */

/**
 * A remedy the reader can apply with one click. `patch` is a shallow overlay on
 * the SheetSpec, so a warning can offer the fix rather than only describe it.
 * Named the way a warning is: a stable `code` and its numbers, which the UI looks up
 * as `fix.<code>`, and the English `label` that Node-side scripts print.
 * @typedef {Object} WarningFix
 * @property {string} code
 * @property {Record<string, number>} [params]
 * @property {string} label
 * @property {Partial<SheetSpec>} patch
 */

/**
 * @typedef {Object} Warning
 * @property {string} code
 * @property {'info'|'warn'|'error'} severity
 * @property {string} message  English, and the fallback: Node-side scripts print this
 * @property {Record<string, string|number>} [params] values the translated form
 *   interpolates. The solver cannot translate -- it has no business knowing what
 *   language the interface is in -- so it emits a stable `code` plus the numbers,
 *   and the UI looks up `warn.<code>` and fills them in. A code with no catalogue
 *   entry falls back to `message`, so an untranslated warning is still a warning.
 * @property {WarningFix[]} [fixes]
 * @property {number} [faceIndex]
 * @property {string} [conceptId]
 */

/**
 * @typedef {Object} LayoutPlan
 * @property {number} pageW
 * @property {number} pageH
 * @property {Face[]} faces
 * @property {Warning[]} warnings
 * @property {number} scale       the scale actually used, after autofit
 * @property {number[]} looseness per-column residual slack, for diagnostics
 * @property {Geometry} geometry  as resolved: `faces` is a real count even when
 *   the spec asked for auto
 * @property {{top:number, bottom:number, left:number, right:number}} bands  what the
 *   furniture takes from the page beyond the margins: the bands' heights and an edge
 *   tab's lanes, so the studio's handles put the columns where the solver did
 */

/** @typedef {{conceptId:string, sectionId:string, label:string, reason:string}} DiffEntry */
/** @typedef {{adds:DiffEntry[], removes:DiffEntry[]}} Diff */

/**
 * Measures text for the solver. Implemented twice -- against the DOM in the
 * browser, against HarfBuzz for headless rendering -- and the two are held to
 * agreement by tests/measure-parity.test.mjs.
 * @typedef {Object} TextMeasurer
 * @property {(text:string, fontId:string, size:number)=>number} width
 * @property {(text:string, fontId:string, size:number)=>number[]} segments
 */

export {};
