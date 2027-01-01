import { build } from "esbuild";

// npm start must have the same production boundaries with or without an
// environment file. Keep npm run dev on the TypeScript entry point.
const common = { bundle: true, platform: "node", format: "cjs", packages: "external" };
const server = await build({
  ...common,
  entryPoints: ["server.ts"],
  outfile: "dist/server.cjs",
  sourcemap: true,
  metafile: true,
  define: { "process.env.NODE_ENV": '"production"', "import.meta.dirname": "__dirname" },
});
const bundle = server.metafile.outputs["dist/server.cjs"];
for (const module of ["server/creatorDeepAgentRoutes.ts", "server/routes/localProjectRoutes.ts", "src/lib/api.ts"]) {
  if (bundle.inputs[module]) throw new Error(`Development module in server bundle: ${module}`);
}
if (bundle.imports.some(item => item.path === "vite")) throw new Error("Production server imports Vite");
console.log(`Production server bundle: ${bundle.bytes} bytes`);

await build({
  ...common,
  entryPoints: ["server/scenarioSnapshotWorker.mjs"],
  outfile: "dist/scenarioSnapshotWorker.cjs",
});
