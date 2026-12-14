export const rad = Math.PI / 180;
export const dot = (a: number[], b: number[]) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function vector(lon: number, lat: number) {
  const r = Math.cos(lat * rad);
  return [
    r * Math.sin(lon * rad),
    Math.sin(lat * rad),
    r * Math.cos(lon * rad),
  ];
}
export function center(lon: number, lat: number) {
  return [vector(lon + 90, 0), vector(lon, lat + 90), vector(lon, lat)];
}
export function turn(view: number[][], x: number, y: number, z = 0) {
  const angle = Math.hypot(x, y, z);
  if (!angle) return view;
  const a = x / angle,
    b = y / angle,
    c = z / angle,
    s = Math.sin(angle),
    k = Math.cos(angle),
    t = 1 - k;
  const rotation = [
    [k + a * a * t, a * b * t - c * s, a * c * t + b * s],
    [b * a * t + c * s, k + b * b * t, b * c * t - a * s],
    [c * a * t - b * s, c * b * t + a * s, k + c * c * t],
  ];
  return rotation.map((row) =>
    row.map(
      (_, i) => row[0] * view[0][i] + row[1] * view[1][i] + row[2] * view[2][i],
    ),
  );
}
