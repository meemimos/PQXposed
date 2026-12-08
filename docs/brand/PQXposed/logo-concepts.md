# PQXposed logo concepts

Status: **final logo chosen.** It's the magnifier-Q wordmark below. The earlier concepts and the original brief are kept for reference.

## Final logo

![Final logo preview](logo/preview.png)

- **Wordmark:** Inter Bold converted to outlines. The **Q is a magnifying glass** ("we look up your key") and it sits over a pink **X** (exposed). This is a cleaned-up redraw of the Codex sketch: the arc over the Q is gone and the X sits further right, so the middle isn't busy. Files: [`logo/wordmark.svg`](logo/wordmark.svg) for light backgrounds and [`logo/wordmark-light.svg`](logo/wordmark-light.svg) for dark ones. The site header uses an inline copy that follows the light/dark theme.
- **App icon (48 px and up):** the Q-magnifier and X mark on cream. File: [`logo/icon.svg`](logo/icon.svg).
- **Browser tab (16 and 32 px):** the magnifier and X turn into a blob at 16 px, so tab sizes use the flat **Cut X** (concept E) in the same colours. File: [`logo/favicon-small.svg`](logo/favicon-small.svg).
- **Colours:** navy `#1b2466` (`#e6efe9` on dark), pink `#e5097f` (`#ff4fa8` on dark), cream `#fbfbf2`.
- **Social card:** [`logo/og-image.png`](logo/og-image.png) at 1200×630.

![Concept preview sheet](concepts/preview-sheet.png)

## Earlier concepts

| | Concept | Idea | Small-size notes |
|---|---|---|---|
| **A** | [Bold X](concepts/a-bold-x.svg) | A chunky pink X with round ends on navy, and an "exposed key" dot in the centre. | The dot turns to mush at 16 px, so drop it there. |
| **B** | [Split X](concepts/b-split-x.svg) | A pink tile where one stroke of the X is cream and the other is navy and broken in the middle (the exposed key). | The break is hard to see at 16 px. It still reads as an X. |
| **E** | [Cut X](concepts/e-cut-x.svg) ([one colour](concepts/e-cut-x-mono.svg), [wordmark](concepts/e-wordmark.svg)) | A solid pink square with an X cut straight through it, so the navy layer underneath is "exposed". The wordmark X uses the same angle. | Only the square and the thick cut remain. Keep the cut at 16% or more of the icon width. Recommended. |

Palette: hot pink `#d6127e`, highlight `#ff4fa8`, navy `#0d1c24`, cream `#fbfbf2`. These come from the site's `style.css`. The favicon version uses flat `#d6127e` with no gradient.

## Brief

### What PQXposed is
A free, open-source web portal (github.com/meemimos/pqxposed, MIT, hosted on Vercel). Users paste a Solana, Bitcoin or Ethereum address and see whether its public key is exposed on-chain, meaning it would be breakable by a quantum computer on "Q-day". It shows the value at risk, a risk tier ("Quantum Ready" to "Sitting Duck"), a Q-day countdown, a whale leaderboard and a playbook for getting safe.

Audience: crypto holders, devs and the crypto-Twitter crowd. Tone: bold, slightly edgy, trustworthy, not fear-mongering.

### Task
Create the PQXposed icon and wordmark. **Deliver real files, not just descriptions.**

### Direction
- Keep the spelling **PQXposed**. The **X is the hero** and should be iconic.
- **Pink vibe:** primary hot pink `#d6127e`, highlight `#ff4fa8`, and navy `#0b1230` as the base or contrast.
- Preferred concept: **an X-shaped cut through a solid pink square that reveals navy (the "exposed" layer) underneath.** Use the same X angle in the wordmark's X so the icon and the lettering match.
- Optional alternative: a bold pink X on navy with a small "exposed key" dot in the centre.

### Constraints
- Must read clearly at 16×16 px. Drop any fine detail at small sizes.
- Works in one colour (all pink or all white).
- Flat vector with no gradients in the favicon version.

### Deliverables (put in `docs/brand/`)
- `icon.svg`, `icon-mono.svg`, `wordmark.svg`, `lockup.svg` (icon + wordmark)
- PNGs at 16, 32, 48, 180 (apple-touch), 192 and 512, plus `favicon.ico`
- `og-image.png` at 1200×630 for X/social shares
- `logo-concepts.md`: a short rationale, hex codes and small-size rules

### Reference
Earlier concepts (A: Bold X, B: Split X) are in `pqxposed-icon/preview-sheet.png` if available.
