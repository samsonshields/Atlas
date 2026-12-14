/// <reference types="vite/client" />
declare module "virtual:atlas-mesh" {
  const geometry: { dots: number[][]; nodes: number[][]; edges: number[][] };
  export default geometry;
}
