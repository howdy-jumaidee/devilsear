# DE-15 Note and chord screens

Read `CLAUDE.md`, then `docs/briefs/03-ui.md`, then `docs/design/direction.html` (its CSS and the `note()` and `chord` functions in its script). Rebuild the note and chord modes so they use the same shell as the tuner (DE-13) and match the drawing, within what the engine can say today.

Other agents work at the same time on other files. Only change the files listed under Files. Do not touch `src/lib/audio-engine.ts`, `src/hooks/use-listener.ts` or `src/styles.css`. Do not add packages. Do not commit or push. Do not run git commands that change anything.

## Files

- New: `src/lib/note-words.ts` and `src/lib/note-words.test.ts`
- New: `src/components/note-card.tsx`, `src/components/chord-card.tsx`
- Change: `src/routes/index.tsx`, only the note and chord parts of the slots, and the top bar label for those modes
- Change: `src/components/top-bar.tsx`, only to accept a fixed label with no picker
- Delete: `src/components/note-panel.tsx`, `src/components/chord-panel.tsx`

Reuse `StatusLine`, `BigNote` and the `card-glass` class. No raw colours. Red never appears in note or chord mode, red means in tune in the tuner only.

## Words, `src/lib/note-words.ts`

Pure functions with tests:

- `noteWords(name)`: the engine names notes with sharps (`C#`, `D#`, `F#`, `G#`, `A#`). Return the display name with a real sharp sign (`C♯`), the spoken name ("C sharp") and the other name ("also D flat"). Naturals have no other name.
- `parseChord(label)`: the engine's chord labels are a root from `NOTE_NAMES` followed by nothing (major), `min` (minor) or `7` (dominant seventh), for example `C`, `C#min`, `A7`. Return root, type, short name (`C`, `C♯m`, `A7`), spoken name ("C major", "C sharp minor", "A seventh") and the chord tones: pitch names with interval names ("Root", "Major third" or "Minor third", "Fifth", "Minor seventh"). Return null for anything else. Do not add chord types the engine does not have.

## Note mode

As the drawing's `note()`:

- Top bar: label "Any instrument", no picker.
- Not listening: "Ready" / "Tap the microphone to start".
- Listening, nothing held: "Ready" / "Play or sing one note", the three grey dots.
- Held note: status is the spoken name, sub is the other name when there is one, else "Held". Big note is the display name with the octave.
- Card (`note-card.tsx`): live Hz on the left in Geist Mono from `usePitch(pitchStore, 10)`, "held" on the right. Below, pills with the last four held notes, newest last and filled white. Keep that history in the component, add a note when the held note changes to a different one.

## Chord mode

As the drawing's chord screens, without the twin names and without notes heard, which the engine cannot give yet:

- Top bar: label "Guitar and piano", no picker.
- Not listening: "Ready" / "Tap the microphone to start".
- No chord yet: "Ready" / "Strum a chord", the three grey dots.
- Confident chord (confidence at or above 0.55, as today): status is the spoken name, sub "Strum again to check". Big note is the short name at 124px on phone, 330px from 760px wide.
- Not sure (a chord below 0.55): big "?", status "Not sure", sub "Play it once more". Card says "Not enough to name a chord". Never show a chord name in this state.
- Card (`chord-card.tsx`) for a confident chord: heading the short name, line "<root> is the root", then one row per chord tone with a round pitch badge and the interval name, like `.list` in the drawing. The first badge is dark.

## Done when

- At 390 by 844 and 1280 by 800, note and chord look like the drawing's phones, minus what the engine cannot give.
- `bun test src` covers `noteWords` and `parseChord`, including `C#min` and an unknown label.
- No file over 250 lines. `bun run check` passes.

End with your files, and anything you could not match.
