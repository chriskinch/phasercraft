/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
    /** Armory REST API base URL (e.g. "/api/armory"); unset → merchant unavailable. */
    readonly VITE_ARMORY_URL?: string;
    /** "1" builds the perf harness (`window.__perf`, #526) into the bundle. */
    readonly VITE_PERF?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
