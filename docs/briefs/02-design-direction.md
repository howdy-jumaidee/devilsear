# 02 Design direction

Dee and Opus settle this together. No building until one screen is approved.

Dee's words: more luxurious, Apple and Legora like. The current UI is ugly.

## Settled by Dee

- Very Apple and Legora. Same family as her other product, values below.
- Light mode only for now. Dark is DE-19.
- Guitar and piano, so no strings, picks or guitar shapes as decoration.
- The chord screen needs room for long names (F#m7b5/A) and for a second name.
- Open Google fonts only. No western display font, not even for the name.

## Starting values

| What | Value |
|---|---|
| Font | Geist, with Geist Mono for Hz and cents. Weights 400 and 500 only, never bold |
| Background | `#F7F7F4`, flat. Cards `#FFFFFF` |
| Text | `#26251E`, quiet text `#6B6B66` |
| Lines | 1px `#E6E5E0` |
| Accent | Red `#DA4143`, for one meaning only. Suggestion: in tune |
| Radius | 20px cards, full pill for buttons and mode switch |
| Shadow | One soft shadow at most, `0 1px 2px` and `0 12px 32px`, under 8 percent |
| Motion | 120 to 250 ms, `cubic-bezier(0.2, 0, 0, 1)` |

The name is set in Geist 500. Sentence case everywhere, no spaced capitals.

Take away: cream paper, film grain, rivets, amp meter, boxed tabs, glow.

One thing per screen: the note, very large. The meter supports it. Built for a phone on a music stand, read from a metre away.

## Still open

1. What the meter is: line, arc, or the note itself moving
2. What in tune feels like
3. Whether tuner, note and chord stay as three modes

## Output

One approved screen in three states (waiting, off pitch, in tune), then tokens, then `docs/briefs/03-ui.md`.
