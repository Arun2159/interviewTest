/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Demo-only bearer token. Anything in VITE_* is shipped to the browser — never put a real secret here. */
  readonly VITE_API_TOKEN?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
