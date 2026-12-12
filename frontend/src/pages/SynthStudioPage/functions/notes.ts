const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const spoken = ["C", "C sharp", "D", "D sharp", "E", "F", "F sharp", "G", "G sharp", "A", "A sharp", "B"];

const pitchClass = (midi: number) => ((midi % 12) + 12) % 12;
const octave = (midi: number) => Math.floor(midi / 12) - 1;

export const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(pitchClass(midi));
export const noteName = (midi: number) => `${names[pitchClass(midi)]}${octave(midi)}`;
export const spokenNoteName = (midi: number) => `${spoken[pitchClass(midi)]} ${octave(midi)}`;
export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function formatHz(hz: number) {
  if (hz >= 100) return String(Math.round(hz));
  const rounded = hz.toFixed(1);
  return rounded.endsWith(".0") ? rounded.slice(0, -2) : rounded;
}
