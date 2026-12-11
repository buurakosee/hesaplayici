import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const result = await build({
  entryPoints: [path.join(root, "src/ui/client.js")],
  bundle: true,
  minify: true,
  format: "esm",
  write: false,
});

const js = result.outputFiles[0].text;
const template = fs.readFileSync(path.join(root, "src/ui/index.html"), "utf8");
const bundled = template.replace(
  '<script type="module" src="./client.js"></script>',
  () => `<script type="module">\n${js}\n</script>`
);

fs.mkdirSync(path.join(root, "dist"), { recursive: true });
fs.writeFileSync(path.join(root, "dist/app.html"), bundled, "utf8");
console.log(`Built dist/app.html (${(Buffer.byteLength(bundled) / 1024).toFixed(1)} KB)`);
