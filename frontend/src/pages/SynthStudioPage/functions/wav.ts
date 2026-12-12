/** Canonical stereo little-endian PCM16. A saved take never includes microphone input. */
export function wavBlob(chunks: Int16Array[], rate: number) {
  const length = chunks.reduce((sum, block) => sum + block.length, 0) * 2;
  if (!length || length % 4 || !Number.isInteger(rate) || rate <= 0) throw new Error("No complete stereo frames");
  const header = new DataView(new ArrayBuffer(44));
  const tag = (at: number, name: string) => {
    for (let i = 0; i < name.length; i++) header.setUint8(at + i, name.charCodeAt(i));
  };
  tag(0, "RIFF");
  header.setUint32(4, length + 36, true);
  tag(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 2, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * 4, true);
  header.setUint16(32, 4, true);
  header.setUint16(34, 16, true);
  tag(36, "data");
  header.setUint32(40, length, true);
  const pcm = new DataView(new ArrayBuffer(length));
  let offset = 0;
  for (const block of chunks) {
    for (const value of block) {
      pcm.setInt16(offset, value, true);
      offset += 2;
    }
  }
  return new Blob([header.buffer, pcm.buffer], { type: "audio/wav" });
}
