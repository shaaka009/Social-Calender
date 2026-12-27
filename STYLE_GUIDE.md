# Social Calendar — Style guide

This is the standard the repo is audited against. It is written from interface guidelines and typography practice, plus one product decision: the brand hue is the add-tag orchid, darkened so a white label clears contrast. It is not a description of `constants/theme.js`, and a screen that matches the current theme is not a pass.

The color audit is a separate record of what the app does today. Audit by comparing the repo to the roles in this document. A color, type style, symbol, or space value with no role here is a finding.

## The brand color

The brand fill is a deeper orchid, `#a43ba5`, with a white label. White on it is 5.60:1.

`#ca60ca`, the add-tag color, is the seed. It sits at OKLCH lightness 0.66, chroma 0.19, hue 327. White on that seed is 3.48:1, under the 4.5:1 bar for text. `#a43ba5` is the same hue and the same chroma, darkened to lightness 0.54, so a white plus and a white button label clear the bar. The seed is not used as a fill, a link, or a focus ring.

Hue stays 327 for every brand step. A second magenta is a miss, in the app or on the marketing site.

## Color

Color is a set of roles. A hex has one job. Apple’s Human Interface Guidelines and Material 3 both work this way: a fill is paired with an “on” color. This fill is dark enough for white type. Dark-mode links use a lighter step of the same hue, because `#a43ba5` is too close to the dark page to read as text.

WCAG 2.2 is the bar. Normal text, including a semibold button label at Body or Callout size, needs 4.5:1. Icons and control boundaries need 3:1. Large text (18pt, or 14pt bold) may use 3:1. Disabled controls are exempt. Apple asks custom text to aim toward 7:1 where a screen can afford it. The pairs below clear 4.5:1 with a margin, and the body ink is well past 7:1.

The screen is mostly neutral. The orchid is for the action, the link, the selected tab, and the focus ring. A product UI is not a 60/30/10 poster.

### Light

| Role | Hex | Use | Contrast |
| --- | --- | --- | --- |
| Background | `#fefafe` | Page | — |
| Surface | `#f6f2f6` | Cards, search fields, grouped rows | 1.07:1 against the page. The hairline does the separating. |
| Brand container | `#f9def8` | Week thumb, tinted banners, untagged event bars | Labels on it use Ink. Brand text here is 4.49:1. |
| Selected day | `#d5cdd3` | Selected calendar day | Washed warm gray, so the orchid event bar stays visible. Ink on it is 11.7:1. |
| Ink | `#181517` | Large titles, and labels on the brand container | 17.5:1 on background |
| Text | `#353135` | Body | 12.4:1 on background |
| Secondary | `#585358` | Supporting text, placeholders that are the only name of a field | 7.3:1 on background |
| Tertiary | `#615b61` | Captions, timestamps | 6.0:1 on surface |
| Brand fill | `#a43ba5` | Primary buttons, the add-tag circle, the Events plus | 5.42:1 on background, 5.06:1 on surface |
| On brand | `#ffffff` | Label and icon on the brand fill | 5.60:1 |
| Brand text | `#a43ba5` | Links, active tab, icons on a page or card | Same hex as the fill. 5.42:1 on background, 5.06:1 on surface. |
| Border | `#dcd5dc` | Hairline under a row, card edge | Decorative. A field is identified by its surface fill. |
| Focus | `#a43ba5` | Focused input border | 5.42:1 on background |

Neutrals carry a trace of hue 327 so the gray is warm with the orchid. A pure gray, or a cool blue-gray, is a different temperature and fails this role.

### Dark

Dark mode is a second palette, not an inversion. The base is a dark warm gray, not `#000000`. Material’s dark-theme guidance is the source of that: pure black leaves no room to lift a card, and light text on pure black is harsher than it needs to be. A saturated orchid also blooms if it covers a large area, so the brand fill stays on buttons and the plus. It does not paint cards or the page.

| Role | Hex | Use | Contrast |
| --- | --- | --- | --- |
| Background | `#100b10` | Page | — |
| Surface | `#1e181e` | Cards, sheets | Lifted from the page |
| Elevated | `#2b242b` | Menus, popovers | One step lighter again |
| Text | `#ebe6eb` | Body and titles | 15.8:1 on background |
| Secondary | `#bcb5bb` | Supporting text | 9.7:1 on background, 7.5:1 on elevated |
| Tertiary | `#9d959d` | Captions | 6.0:1 on surface |
| Brand fill | `#a43ba5` | Same buttons as light mode, white label | Label is 5.60:1. The fill is 3.48:1 on the page and 3.11:1 on a card, so the control clears 3:1. On elevated it is 2.70:1, so a brand button does not sit on a menu or popover. |
| On brand | `#ffffff` | Same white label as light mode | 5.60:1 on the fill |
| Brand text | `#dd9edc` | Links, active tab, icons on a dark surface | 9.3:1 on background, 8.3:1 on a card, 7.2:1 on elevated |
| Selected day | `#3c353c` | Selected calendar day | Washed warm gray, close to the untagged event bar `#3d2440` but not the same fill. Text on it is 9.7:1. |

`#a43ba5` as text on the dark page is 3.48:1. Dark-mode links and icons use `#dd9edc`. The button fill does not.

### Status

Status colors are not tags, and they are not the brand. Red means destructive or error. Green means success or a recent contact. Amber means warning. A birthday is not an error and does not use the danger color.

Solids are the same in both modes. White text on each solid clears 4.5:1. On a dark surface, status *text* uses the lighter step, because the solid is too dark to read as type on `#100b10`.

| Role | Solid (fill, white label) | Text on a dark surface | Pale container (light mode) |
| --- | --- | --- | --- |
| Success | `#1e7729` (5.6:1) | `#6dba70` | `#dbf3db` |
| Danger | `#b33736` (6.0:1) | `#eb827b` | `#ffe2de` |
| Warning | `#a34d00` (5.8:1) | `#e28d4f` | `#ffe4d6` |

Inline status text on a light surface uses the solid hex. Recency keeps a shape as well as a color: circle, triangle, square. Color is never the only signal.

### Tags

Tags are categories. They are a second palette on purpose, spaced around the wheel, kept off hue 327 so none of them reads as the brand. Each mark clears 4.5:1 on white, so an outline chip is visible. A selected chip uses the wash with the mark color as the label.

| Name | Mark | Wash |
| --- | --- | --- |
| Red | `#a03f3c` | `#ffe2de` |
| Orange | `#9d4616` | `#ffe4d6` |
| Gold | `#855b00` | `#f8eace` |
| Green | `#27762f` | `#dbf3db` |
| Teal | `#007974` | `#cef4f1` |
| Blue | `#1666aa` | `#d8eeff` |
| Violet | `#5d55a9` | `#e8e8ff` |

There is no magenta tag. Gold is a label, not the warning color. Danger red and the red tag are both reds; a tag never replaces an error, and an error never replaces a tag.

People use a separate identity palette: similar lightness across the set, none of them the brand hue, none of them a status color.

### Rules

- One brand fill. Primary buttons, the add-tag circle, and the Events plus all use `#a43ba5` with a white label.
- Brand text on a light page or card is `#a43ba5`. On the brand container, the label is Ink. Brand text on a dark surface is `#dd9edc`.
- Do not use `#ca60ca` as a fill, a link, or a focus ring.
- Do not paint a page, a card, or a long banner with the brand fill.
- A component reads its color from a role. Raw hex belongs in the token source, not in a screen.

## Type

Use the system face. San Francisco on iOS (`System`), Roboto on Android (`sans-serif`). SF Pro already has the weights this UI needs, it tracks with Dynamic Type, and a custom face would be a second voice on top of the orchid. Apple’s New York serif is for long reading, which this app is not.

Weights are Regular (400), Medium (500), Semibold (600), and Bold (700). Apple’s typography guidance says to avoid Ultralight, Thin, and Light in UI text. A weight above Bold is outside this scale.

The scale is Apple’s Large (default) Dynamic Type table. Sizes are points. Leading is the line height. Text scales with the system text-size setting. Clamping or turning that scaling off is a finding.

| Style | Size | Leading | Weight | Emphasized |
| --- | --- | --- | --- | --- |
| Large Title | 34 | 41 | Bold | Bold |
| Title | 28 | 34 | Bold | Bold |
| Title 2 | 22 | 28 | Bold | Bold |
| Title 3 | 20 | 25 | Semibold | Semibold |
| Headline | 17 | 22 | Semibold | Semibold |
| Body | 17 | 22 | Regular | Semibold |
| Callout | 16 | 21 | Regular | Semibold |
| Subhead | 15 | 20 | Regular | Semibold |
| Footnote | 13 | 18 | Regular | Semibold |
| Caption | 12 | 16 | Regular | Semibold |
| Caption 2 | 11 | 13 | Regular | Semibold |

11pt is the floor. Apple’s minimum for iOS is 11pt. A size that is not in the table, including one point under Body, is a finding. Bringhurst’s comfortable measure is about 45–75 characters, near 66. A single phone column sits in that range. Body text stretched across a wide window does not.

On a dark surface, do not drop to a light weight. Material’s type guidance is to hold Medium or above when the background is dark and the size is small. This scale already does that for headings. Captions stay Regular, not Light.

## Symbols

Symbol behavior follows Apple’s SF Symbols guidance. This repo has one drawing set, Ionicons. A second set, or a symbol used as the app icon, is a finding. Apple forbids SF Symbols in logos; the same rule applies here so the icon is not a second pictogram style.

- Monochrome. One color per symbol, taken from the text role beside it, or from On brand when it sits on the brand fill.
- Outline next to text. Filled when the item is selected, including the active tab.
- Match the weight of the nearby text. Do not place a heavy filled icon beside Regular body copy.
- Sizes: 16pt minimum beside text, 20pt in rows and the add-tag circle, 24pt in navigation. 32pt is only the glyph inside the large plus. A 12pt symbol is not a standalone icon.
- Anything tappable has a 44×44pt hit target, including a visually smaller circle. Apple and Material share that floor.
- A slash or a second shape carries “off” or “unavailable.” Color does not do that alone.
- Do not recolor a symbol in a status hue unless the row is that status.

## Space, corner, depth

Space is a 4pt grid, the step Material uses and the step iOS layout resolves to. A value off that grid, including a 2pt layout gap, is a finding. Screen padding is 20.

| Token | pt | Use |
| --- | --- | --- |
| xs | 4 | Icon-to-label gap, tight stack |
| sm | 8 | Related items |
| md | 12 | Inside a control |
| lg | 16 | Between groups |
| xl | 20 | Screen edge |
| xxl | 24 | Section break |
| xxxl | 32 | Major section |
| huge | 48 | Empty-state offset |

Corners are one step tighter than Material’s small and medium shapes, and they are drawn as continuous corners on iOS. A 16pt corner is a finding. Two radii, plus circles.

| Role | pt |
| --- | --- |
| Control, input, button, card | 8 |
| Sheet, modal | 12 |
| Tag chip | Pill |
| Avatar, add control | Circle |

A tag chip is one pill: 32pt tall, corner radius half of that. An avatar and the add control stay circles. A 16pt corner on a card, button, or sheet is a finding.

Light mode separates a card with the surface color and a hairline. Dark mode separates it by lifting the surface. Shadows on a near-black page do little; do not add a heavier shadow to compensate.

## Marketing site

The marketing site is in scope. Its accent fill is `#a43ba5`, its accent label is white, and its text and surfaces use the warm neutrals in this guide. A rosier accent or a cool gray is a finding.

## Sources

- Apple Human Interface Guidelines: [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Color](https://developer.apple.com/design/human-interface-guidelines/color), [Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode), [SF Symbols](https://developer.apple.com/design/human-interface-guidelines/sf-symbols). Default iOS text size 17pt, minimum 11pt. Dark mode palettes are not inversions. Prominent actions take the accent on the fill. Symbols: outline beside text, fill for selection, weight matched to San Francisco.
- Material Design 3: [color roles](https://m3.material.io/styles/color/roles), [color contrast](https://m3.material.io/foundations/designing/color-contrast), and the Material dark-theme notes on gray surfaces (`#121212` as the classic base), lighter surfaces at higher elevation, and desaturated accents. Type scale groups are display, headline, title, body, and label. Thin type on dark backgrounds is avoided.
- WCAG 2.2 success criteria 1.4.3 (text contrast) and 1.4.11 (non-text contrast).
- Robert Bringhurst, *The Elements of Typographic Style*: body line length about 45–75 characters, with 66 as the aim.
- Matthew Butterick, *Practical Typography*: UI text wants a familiar text face at a readable size more than a display face.
