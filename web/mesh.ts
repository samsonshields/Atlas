import { readFileSync } from "node:fs";

// Natural Earth 1:110m land polygons.
export function mesh() {
  const land: number[][][][] = JSON.parse(
    readFileSync(new URL("./land-110m.json", import.meta.url), "utf8"),
  );
  const rad = Math.PI / 180;
  let seed = 1204;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const dots: number[][] = [],
    nodes: number[][] = [];
  // Intersect each parallel with coastline rings, then sample at even surface spacing.
  for (let lat = -89; lat < 90; lat += 0.74) {
    const xs: number[] = [];
    for (const poly of land)
      for (const ring of poly)
        for (let i = 1; i < ring.length; i++) {
          const [a, b] = ring[i - 1],
            [c, d] = ring[i];
          if (b > lat !== d > lat) xs.push(a + ((lat - b) * (c - a)) / (d - b));
        }
    xs.sort((a, b) => a - b);
    const step = 0.74 / Math.cos(lat * rad);
    for (let i = 1; i < xs.length; i += 2)
      for (let x = Math.ceil(xs[i - 1] / step) * step; x < xs[i]; x += step) {
        dots.push([x, lat, rand()]);
        if (rand() < 0.058) nodes.push([x, lat]);
      }
  }
  for (let i = 0; i < 610; i++)
    nodes.push([rand() * 360, Math.asin(rand() * 2 - 1) / rad]);
  const edges: number[][] = [];
  for (let i = 0; i < nodes.length; i++) {
    const [a, b] = nodes[i],
      near: number[][] = [];
    nodes.forEach(([c, d], j) => {
      const x = (((c - a + 1620) % 360) - 180) * Math.cos(((b + d) * rad) / 2),
        y = d - b,
        l = x * x + y * y;
      if (j !== i && l < 240) near.push([l, j]);
    });
    for (const [, j] of near.sort((a, b) => a[0] - b[0]).slice(0, 5))
      if (j > i) edges.push([i, j]);
  }

  // Quantize to a thousandth of a degree and one byte of brightness.
  const pack = ([lon, lat]: number[]) => [
    Math.round(lon * 1000),
    Math.round(lat * 1000),
  ];
  return `export default ${JSON.stringify({ dots: dots.map((p) => [...pack(p), Math.round(p[2] * 255)]), nodes: nodes.map(pack), edges })}`;
}
