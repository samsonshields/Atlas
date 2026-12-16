import { readFileSync } from "node:fs";

// Rasterize the bundled Natural Earth 1:110m land polygons at build time.
export function mesh() {
  const land: number[][][][] = JSON.parse(
    readFileSync(new URL("./land-110m.json", import.meta.url), "utf8"),
  );
  // Rasterize land into a 1° grid, one bit per cell. Row 0 is 89.5°N, column 0 is 179.5°W.
  // Intersect each cell-centre parallel with the coastline rings, then fill between crossings.
  const bits = new Uint8Array((360 * 180) / 8);
  for (let row = 0; row < 180; row++) {
    const lat = 89.5 - row;
    const xs: number[] = [];
    for (const poly of land)
      for (const ring of poly)
        for (let i = 1; i < ring.length; i++) {
          const [a, b] = ring[i - 1],
            [c, d] = ring[i];
          if (b > lat !== d > lat) xs.push(a + ((lat - b) * (c - a)) / (d - b));
        }
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 2)
      for (let col = 0; col < 360; col++) {
        const lon = col - 179.5;
        if (lon >= xs[i - 1] && lon < xs[i]) {
          const bit = row * 360 + col;
          bits[bit >> 3] |= 128 >> (bit & 7);
        }
      }
  }
  return `export default ${JSON.stringify({ land: Buffer.from(bits).toString("base64") })}`;
}
