# 04 Engine (parked)

Do not start until Dee says go. Dee reports wrong single notes and wrong chords, chords most of all. The scope is all common chords, along the whole neck and on piano. See the PRD.

## Known so far

- `autoCorrelate` reads the first 4096 samples of an 8192 buffer. Those are the oldest, so readings lag by about 90 ms. It should read the last 4096.
- "In tune" covers plus or minus 5 cents, which is loose.
- Chords: only major, minor and 7th exist. Every sus, maj7, m7 or power chord gets a wrong name.
- Chords: FFT bins are over 5 Hz wide. Low E to F is 4.9 Hz, so bass notes blur together.
- Simulated strums scored 97 to 98 percent, so simulation does not reproduce the problem. Real recordings are needed.

## First step

Recordings from Dee's phone and laptop, with file names that say what was played (`chord_Am7_phone_01.wav`, `note_E2_laptop_01.wav`). Then a script that scores the engine on them. Then changes, one at a time.
