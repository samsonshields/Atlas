/// <reference types="vite/client" />
declare module "virtual:stelline-mesh" {
  /** Base64 land mask: 360 × 180 one-degree cells, row 0 at 89.5°N, column 0 at 179.5°W. */
  const geometry: { land: string };
  export default geometry;
}
