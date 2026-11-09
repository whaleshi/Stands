/** Keep MediaRecorder's unknown-sized Segment/Cluster boundaries. Some metadata
 * writers otherwise wrap later streaming clusters inside a finite first cluster. */
export async function preserveStreamBoundaries(
  original: Blob,
  fixed: Blob,
): Promise<Blob> {
  const source = new Uint8Array(await original.arrayBuffer());
  const bytes = new Uint8Array(await fixed.arrayBuffer());
  const find = (data: Uint8Array, id: number[]) => {
    for (let i = 0; i < Math.min(4096, data.length - id.length); i++) {
      if (id.every((b, j) => data[i + j] === b)) return i + id.length;
    }
    return -1;
  };
  const width = (data: Uint8Array, at: number) => {
    for (let n = 1; n <= 8; n++) if (data[at] & (1 << (8 - n))) return n;
    return 0;
  };
  for (const id of [
    [0x18, 0x53, 0x80, 0x67],
    [0x1f, 0x43, 0xb6, 0x75],
  ]) {
    const src = find(source, id),
      dest = find(bytes, id);
    if (src < 0 || dest < 0) continue;
    const len = width(source, src),
      outLen = width(bytes, dest);
    if (!len || !outLen) continue;
    const unknown =
      source[src] === (1 << (9 - len)) - 1 &&
      Array.from(source.slice(src + 1, src + len)).every((b) => b === 255);
    if (unknown) {
      bytes[dest] = (1 << (9 - outLen)) - 1;
      bytes.fill(255, dest + 1, dest + outLen);
    }
  }
  return new Blob([bytes], { type: fixed.type });
}
