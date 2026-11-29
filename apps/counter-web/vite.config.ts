import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served at /counter/ beside the console on Firebase Hosting; at / in dev.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/counter/" : "/",
  plugins: [react()],
  server: { port: 5174, strictPort: true },
  build: { target: "es2022", sourcemap: true, outDir: "../console/dist/counter", emptyOutDir: true },
}));
