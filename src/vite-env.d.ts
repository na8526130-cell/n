/// <reference types="vite/client" />

declare module '*.toml?raw' {
  const src: string;
  export default src;
}
