export type Mode = "tuner" | "note" | "chord";

export type Preset = {
  id: string;
  name: string;
  strings: { label: string; midi: number }[];
  /**
   * True when the tuning is named in flats (Half step down). The engine
   * names notes with sharps, so the screen and the screen reader swap to
   * the flat name for these presets only.
   */
  flats?: boolean;
};

// Menu order: the common tunings first, Chromatic last. Low string first.
export const PRESETS: Preset[] = [
  {
    id: "standard",
    name: "Standard tuning",
    strings: [
      { label: "E", midi: 40 },
      { label: "A", midi: 45 },
      { label: "D", midi: 50 },
      { label: "G", midi: 55 },
      { label: "B", midi: 59 },
      { label: "e", midi: 64 },
    ],
  },
  {
    id: "halfdown",
    name: "Half step down",
    flats: true,
    strings: [
      { label: "E♭", midi: 39 },
      { label: "A♭", midi: 44 },
      { label: "D♭", midi: 49 },
      { label: "G♭", midi: 54 },
      { label: "B♭", midi: 58 },
      { label: "e♭", midi: 63 },
    ],
  },
  {
    id: "dropd",
    name: "Drop D",
    strings: [
      { label: "D", midi: 38 },
      { label: "A", midi: 45 },
      { label: "D", midi: 50 },
      { label: "G", midi: 55 },
      { label: "B", midi: 59 },
      { label: "e", midi: 64 },
    ],
  },
  {
    id: "dropc",
    name: "Drop C",
    strings: [
      { label: "C", midi: 36 },
      { label: "G", midi: 43 },
      { label: "C", midi: 48 },
      { label: "F", midi: 53 },
      { label: "A", midi: 57 },
      { label: "d", midi: 62 },
    ],
  },
  {
    id: "dadgad",
    name: "DADGAD",
    strings: [
      { label: "D", midi: 38 },
      { label: "A", midi: 45 },
      { label: "D", midi: 50 },
      { label: "G", midi: 55 },
      { label: "A", midi: 57 },
      { label: "d", midi: 62 },
    ],
  },
  {
    id: "opend",
    name: "Open D",
    strings: [
      { label: "D", midi: 38 },
      { label: "A", midi: 45 },
      { label: "D", midi: 50 },
      { label: "F♯", midi: 54 },
      { label: "A", midi: 57 },
      { label: "d", midi: 62 },
    ],
  },
  {
    id: "openg",
    name: "Open G",
    strings: [
      { label: "D", midi: 38 },
      { label: "G", midi: 43 },
      { label: "D", midi: 50 },
      { label: "G", midi: 55 },
      { label: "B", midi: 59 },
      { label: "d", midi: 62 },
    ],
  },
  { id: "chroma", name: "Chromatic", strings: [] },
];
