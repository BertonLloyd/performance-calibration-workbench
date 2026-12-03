import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"
import { viteSingleFile } from "vite-plugin-singlefile"

export default defineConfig(({ mode }) => {
  const standalone = mode === "standalone"
  return {
    base: "./",
    plugins: [react(), standalone ? viteSingleFile() : undefined].filter(Boolean),
    build: standalone
      ? {
          outDir: "dist-standalone",
          emptyOutDir: true,
          cssCodeSplit: false,
          assetsInlineLimit: 100000000,
          rollupOptions: {
            output: {
              inlineDynamicImports: true,
            },
          },
        }
        : {
          outDir: "dist",
          emptyOutDir: true,
          chunkSizeWarningLimit: 1600,
        },
    server: {
      host: "127.0.0.1",
      port: 43123,
      strictPort: true,
    },
    preview: {
      host: "127.0.0.1",
      port: 43124,
    },
    test: {
      environment: "node",
      include: ["src/**/*.test.ts"],
    },
  }
})
