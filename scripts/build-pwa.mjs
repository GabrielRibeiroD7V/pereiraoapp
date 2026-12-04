import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
export async function buildPwa(directory = resolve("dist")) {
  const staticFiles = [
    "offline.html",
    "pwa/offline.css",
    "pwa/offline-retry.js",
    "images/brand/pereirao-384.png",
    "images/pwa/pereirao-v2-192.png",
    "images/pwa/pereirao-v2-512.png",
    "images/pwa/pereirao-v2-maskable-512.png",
    "images/pwa/pereirao-v2-apple-180.png",
  ];
  const built = await readdir(resolve(directory, "assets"));
  staticFiles.push(
    ...built
      .filter((name) => /^[a-zA-Z0-9_-]+\.(?:js|css|woff2)$/.test(name))
      .map((name) => "assets/" + name),
  );
  staticFiles.sort();
  const template = await readFile(
    new URL("../src/pwa/service-worker.js", import.meta.url),
    "utf8",
  );
  const indexPath = resolve(directory, "index.html");
  const index = (await readFile(indexPath, "utf8")).replace(/<meta name="pereirao-build" content="[a-f0-9]{20}">\n?/g, '');
  const hash = createHash("sha256")
    .update(index)
    .update(template)
    .update(await readFile(resolve(directory, "manifest.webmanifest")))
    .update(await readFile(resolve(directory, "admin.webmanifest")));
  for (const file of staticFiles)
    hash.update(file).update(await readFile(resolve(directory, file)));
  const version = hash.digest("hex").slice(0, 20);
  const worker = template
    .replace("__PWA_VERSION__", version)
    .replace(
      "__STATIC_ASSETS__",
      JSON.stringify(staticFiles.map((file) => "/" + file)),
    );
  await writeFile(resolve(directory, "sw.js"), worker);
  const shell = index.replace('</head>', `<meta name="pereirao-build" content="${version}">\n</head>`);
  await writeFile(indexPath, shell);
  await writeFile(resolve(directory, "admin-shell.html"), shell
    .replace(/<link rel="manifest" href="\/manifest\.webmanifest"\s*\/?>\s*/, '')
    .replace('name="apple-mobile-web-app-title" content="PEREIRÃO"', 'name="apple-mobile-web-app-title" content="Pereirão Admin"')
    .replace(/<title>[^<]*<\/title>/, '<title>Pereirão Admin</title>'));
  await writeFile(resolve(directory, "version.json"), JSON.stringify({ version }));
  return { version, assets: staticFiles.length };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  console.log("PEREIRAO_PWA_BUILD " + JSON.stringify(await buildPwa()));
