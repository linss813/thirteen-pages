import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  server: {
    proxy: { "/collab": { target: "http://127.0.0.1:18141", ws: true } },
  },
  build:
    mode === "lib"
      ? {
          outDir: "dist/sdk",
          lib: {
            entry: Object.fromEntries(
              ["core", "react", "vue", "element", "collab"].map((k) => [
                k,
                "packages/" + k + "/index.ts",
              ]),
            ),
            formats: ["es"],
            fileName: (_, entry) => entry + ".js",
          },
          rollupOptions: {
            external: (id) =>
              !id.startsWith(".") &&
              !id.startsWith("/") &&
              !id.includes("?") &&
              !id.startsWith("\0"),
          },
        }
      : {
          outDir: "dist/site",
          rollupOptions: { input: ["index.html", "apps/examples/index.html"] },
        },
}));
