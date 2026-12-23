export type Mode = "tuner" | "note" | "chord";

export type Preset = { id: string; name: string; strings: { label: string; midi: number }[] };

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
