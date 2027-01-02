# Recordings for scoring

Audio files placed in this folder stay on your machine. Git ignores everything here except this file.

## How to record

* Open Voice Memos on your phone.
* Place the phone where a music stand would be, about a metre away.
* Record in a normal room, no studio setup needed.
* One sound per file. Pluck or strum cleanly and let it ring for about 3 seconds.
* Tune the guitar with another tuner before you start.
* Copy the files into this folder (`recordings/`). Any common format works: `m4a`, `wav`, `aiff`, `mp3`, `flac` or `ogg`.

## File names

Use five parts separated by underscores:

`kind_name_instrument_device_take.ext`

* **kind**: `note`, `chord` or `none`
* **name**: note with octave (`E2`, `Fs3`, `Bb4`), chord (`C`, `Am`, `E7`, `Csus4`, `Am7`, `C-G`, `D-Fs`), or a word for `none` (`talking`, `muted`, `empty`)
* **instrument**: `guitar`, `piano`, `voice`, `room`
* **device**: `phone`, `laptop`
* **take**: digits (`01`, `02`)

For sharps in file names, `Fs` is safe everywhere (`F#` and `F♯` also work). `Fsus4` means F sus4; `Fssus4` means F sharp sus4. Use a dash for a bass note, like `C-G` for C with G in the bass.

Examples:

```text
note_E2_guitar_phone_01.m4a
chord_Am7_guitar_phone_01.m4a
chord_C-G_piano_phone_01.m4a
none_muted_guitar_phone_01.m4a
```

## Checklist (114 files total)

Start with Round 1. Those 30 files are enough for the first real baseline.

### Round 1: 30 files, guitar, phone

Tune with another tuner first. Use take `01` for all 30 files.

* 6 open strings: `E2`, `A2`, `D3`, `G3`, `B3`, `E4`
* 5 notes high on the neck: `A4`, `B4`, `C5`, `D5`, `E5`
* 7 major chords: `C`, `D`, `E`, `F`, `G`, `A`, `B`
* 3 minor chords: `Am`, `Dm`, `Em`
* 3 dominant 7th chords: `E7`, `A7`, `D7`
* 4 sus and power chords: `Csus4`, `Dsus2`, `E5`, `A5`
* 2 seventh chords: `Am7`, `Cmaj7`

Count: 6 + 5 + 7 + 3 + 3 + 4 + 2 = 30 files.

### Round 2: 25 files, guitar, phone

* 19 barre shapes higher up the neck: all 19 chords from Round 1 (`C`, `D`, `E`, `F`, `G`, `A`, `B`, `Am`, `Dm`, `Em`, `E7`, `A7`, `D7`, `Csus4`, `Dsus2`, `E5`, `A5`, `Am7`, `Cmaj7`), using take `02`
* 6 more chords: `G6`, `Bdim`, `Caug`, `Cadd9`, `C-G`, `D-Fs`, using take `01`

Count: 19 + 6 = 25 files.

### Round 3: 46 files, piano, phone

* 8 notes: `A1`, `C2`, `E3`, `A3`, `C4`, `A4`, `C5`, `E6`, using take `01`
* 19 chords from Round 1 in root position, using take `01`
* 19 chords from Round 1 in one inversion, using take `02`

Count: 8 + 19 + 19 = 46 files.

### Round 4: 3 files, `none`, phone

The right answer for these is no answer on screen.

* 1 talking file: `none_talking_voice_phone_01.m4a`
* 1 muted strings file: `none_muted_guitar_phone_01.m4a`
* 1 empty room file: `none_empty_room_phone_01.m4a`

Count: 3 files.

### Round 5: 10 files, guitar, laptop

Record 10 files from Round 1 again through the laptop mic, using `laptop` as the device and take `01`:

* 3 open strings: `E2`, `G3`, `E4`
* 7 chords: `C`, `G`, `A`, `Am`, `Em`, `E7`, `Am7`

Count: 3 + 7 = 10 files.

## Commands

Score the folder and save a baseline before changing the engine:

```bash
bun run score --save before
```

Score again after a change and compare side by side:

```bash
bun run score --compare before
```

## Until our own recordings exist: open ones

Real guitar and piano, recorded by others. They show whether a change helps on real strings. They do not show how the app does on your phone in your room, so they do not replace round 1.

* [GuitarSet](https://zenodo.org/records/3371780), acoustic guitar, six players, CC BY 4.0 (Q. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, 2018). Unpack `annotation.zip` to `guitarset/ann` and `audio_mono-mic.zip` to `guitarset/audio`.
* [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MISpiano.html), piano, free for any use. Put the `Piano.mf.*.aiff` files in `iowa`.

```bash
bun scripts/score/public-sounds.ts <downloads> recordings/public 24
bun run score recordings/public/check-chord --save before
```

Chords mixed from the single notes, for types that hardly ever turn up in songs:

```bash
bun scripts/score/mix-chords.ts <folder with the note folders> 48
```

Train the chord model, first on everything but one player to see how good it is, then on all of it:

```bash
bun scripts/chord-model/features.ts <features> <folder> ...
uv run scripts/chord-model/train.py <features> --hold-out 3
uv run scripts/chord-model/train.py <features> --out src/lib/chord-weights.ts
```

Players 0 to 2 end up in `work`, for improving the engine. Players 3 to 5 end up in `check`, only for testing it. Keep them apart, or the score flatters itself. The chords are cut out of whole songs, so the chord before often still rings. That makes them harder than one clean strum.
