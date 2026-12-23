# 02 Design direction

Dee and Opus settle this together. No building until one screen is approved.

Dee's words: more luxurious, Apple and Legora like. The current UI is ugly.

## The direction

`docs/design/direction.html` is the drawing. Open it in a browser. It shows every state on the phone and in the browser, and a live tuner with a slider. Copy its values into the tokens.

What Dee wants: the feel of the Legora mobile app and Apple. Borrow the feel. Do not copy their screens, icons or name.

## What makes the feel

1. **Cool grey light.** The background falls from `#C9CACD` at the top to `#F4F4F5` at the bottom. Not warm, not flat white.
2. **Two lines of big light type, top left.** First line near black, second line grey. Here they carry the status: "Flat / Tune up", "In tune / Leave it there", "C sixth / or A minor seventh".
3. **One very large note.** Geist 350. Nothing competes with it.
4. **Frosted cards.** White at 52 percent, blur 24, a bright 1px inner edge, radius 26, one soft shadow. A second card peeks in from the right when there is more to see.
5. **Round things.** Note circles, pill switch, black round mic button at the bottom, in thumb reach.
6. **Red `#DA4143` means in tune and nothing else.** Note and marker turn red, the background warms slightly over 250 ms. No flash.

## Rules

- Geist and Geist Mono, weights 350 to 500. Sentence case.
- Guitar and piano. No instrument decoration. String names only in guitar tunings.
- Chord names shrink to fit. Longest to test: `F♯m7♭5/A`.
- One markup for phone and browser. From 760px wide: words and card left, note right.
- Every state is also said in words. Quiet text at least 4.5 to 1, large type 3 to 1.
- Where `backdrop-filter` is missing, cards are solid `#F7F7F8`.
- With reduced motion, nothing slides.
- Light only. Dark is DE-19.
- Interval names and "not sure" on the chord screen are drawn ahead of the engine. Until phase 3, show only what the engine knows today and never invent notes.

## Output

Dee's yes on `direction.html`, then `docs/briefs/03-ui.md`.
