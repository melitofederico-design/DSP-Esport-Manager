/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  /** "1" nella build Android con Firebase configurato: notifiche push agli amministratori */
  readonly VITE_PUSH?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
