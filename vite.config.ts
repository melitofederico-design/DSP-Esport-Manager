import { defineConfig, type PluginOption } from "vite";
import react from "@vitejs/plugin-react";

// PREVIEW_SINGLEFILE=1 (solo workflow "Anteprima web"): tutta l'app in un unico file HTML
// da aprire con un doppio clic nel browser, per controllare velocemente la grafica.
export default defineConfig(async () => {
  const plugins: PluginOption[] = [react()];
  const single = !!process.env.PREVIEW_SINGLEFILE;
  if (single) {
    const { viteSingleFile } = await import("vite-plugin-singlefile");
    plugins.push(viteSingleFile());
  }
  return {
    plugins,
    base: single ? "./" : "/",
    clearScreen: false,
    server: { port: 1420, strictPort: true },
    envPrefix: ["VITE_"],
    build: { target: "es2021", sourcemap: false, ...(single ? { outDir: "dist-preview", assetsInlineLimit: 100_000_000 } : {}) },
  };
});
