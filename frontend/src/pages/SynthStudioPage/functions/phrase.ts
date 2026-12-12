/** Four bars at 84 BPM. The small offsets are intentional hand movement, in beats. */
export interface Strike {
  start: number;
  duration: number;
  midi: number;
  velocity: number;
}

export function pianoPhrase(): Strike[] {
  const beat = 60 / 84;
  const score: Strike[] = [];
  function play(at: number, length: number, ...notes: [number, number][]) {
    notes.forEach(([midi, velocity], i) => score.push({
      midi, velocity, start: (at + i * 0.016) * beat, duration: (length - i * 0.009) * beat,
    }));
  }
  play(0, 2.7, [41, 67], [48, 50]);
  play(0.044, 1.82, [57, 53], [64, 66], [67, 79], [72, 91]);
  play(1.58, 0.35, [76, 66]);
  play(2.05, 0.82, [57, 48], [64, 57], [67, 62], [74, 91]);
  play(3.03, 0.38, [72, 71]);
  play(3.54, 0.31, [69, 63]);
  play(4, 1.76, [40, 69], [47, 46]);
  play(4.05, 1.16, [55, 57], [62, 66], [66, 65], [71, 83]);
  play(5.23, 0.25, [72, 70]);
  play(5.56, 0.31, [71, 62]);
  play(6, 1.87, [45, 71]);
  play(6.063, 1.5, [55, 49], [61, 64], [64, 57], [70, 80]);
  play(7.55, 0.25, [67, 61]);
  play(8, 1.91, [38, 67], [45, 51]);
  play(8.044, 1.55, [53, 61], [60, 62], [64, 72], [69, 97]);
  play(9.61, 0.24, [72, 66]);
  play(10, 1.75, [43, 74]);
  play(10.052, 1.05, [53, 61], [59, 59], [64, 68], [76, 101]);
  play(11.22, 0.24, [74, 79]);
  play(11.52, 0.22, [71, 71]);
  play(11.8, 0.19, [69, 57]);
  play(12, 3.56, [36, 61], [43, 52]);
  play(12.065, 2.83, [52, 55], [59, 49], [62, 61], [67, 83]);
  play(13.56, 0.55, [64, 59]);
  play(14.15, 1.55, [72, 55], [76, 45]);
  return score;
}
