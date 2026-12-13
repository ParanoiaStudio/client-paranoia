/**
 * Compile le backend Node en exécutable autonome (sidecar Tauri) pour la
 * plateforme courante, nommé selon le triplet cible attendu par Tauri.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const scriptDir = dirname(fileURLToPath(import.meta.url));
const backendDir = resolve(scriptDir, "..");
const repoRoot = resolve(backendDir, "..", "..");
const workDir = join(backendDir, "dist-sidecar");
const outDir = join(repoRoot, "apps", "launcher", "src-tauri", "binaries");

const isWindows = process.platform === "win32";
const exeSuffix = isWindows ? ".exe" : "";
const BINARY_NAME = "paranoia-server";

function targetTriple() {
  const output = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
  const match = /^host:\s*(\S+)$/m.exec(output);
  if (!match) {
    throw new Error("Impossible de determiner la cible rustc (rustc -vV)");
  }
  return match[1];
}

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: "inherit", ...options });
}

async function main() {
  const triple = targetTriple();
  console.log(`[sidecar] cible: ${triple}`);

  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const bundlePath = join(workDir, "server.cjs");
  console.log("[sidecar] bundle esbuild...");
  const esbuild = await import("esbuild");
  await esbuild.build({
    entryPoints: [join(backendDir, "src", "main.ts")],
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    outfile: bundlePath,
    logLevel: "info",
    // Le depot est public : le webhook vient d'un secret CI et n'est ecrit que dans le binaire.
    define: process.env.DISCORD_BUG_WEBHOOK_URL
      ? { "process.env.DISCORD_BUG_WEBHOOK_URL": JSON.stringify(process.env.DISCORD_BUG_WEBHOOK_URL) }
      : {},
  });

  const seaConfigPath = join(workDir, "sea-config.json");
  const blobPath = join(workDir, "sea-prep.blob");
  writeFileSync(
    seaConfigPath,
    JSON.stringify(
      {
        main: bundlePath,
        output: blobPath,
        disableExperimentalSEAWarning: true,
      },
      null,
      2,
    ),
  );

  console.log("[sidecar] generation du blob SEA...");
  run(process.execPath, ["--experimental-sea-config", seaConfigPath]);

  const exePath = join(outDir, `${BINARY_NAME}-${triple}${exeSuffix}`);
  copyFileSync(process.execPath, exePath);

  if (isWindows) {
    try {
      run("C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.26100.0\\x64\\signtool.exe", ["remove", "/s", exePath], { stdio: "ignore" });
      console.log("[sidecar] signature d'origine retiree");
    } catch {
      console.log("[sidecar] signtool indisponible, signature laissee en l'etat");
    }
  }

  if (process.platform === "darwin") {
    try {
      run("codesign", ["--remove-signature", exePath]);
      console.log("[sidecar] signature d'origine retiree");
    } catch {
      console.log("[sidecar] codesign --remove-signature ignore");
    }
  }

  console.log("[sidecar] injection postject...");
  const extraDarwin = process.platform === "darwin" ? " --macho-segment-name NODE_SEA" : "";
  const cp = await import("node:child_process");
  cp.execSync(`npx --yes postject "${exePath}" NODE_SEA_BLOB "${blobPath}" --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2${extraDarwin}`, { stdio: "inherit" });

  if (process.platform === "darwin") {
    run("codesign", ["--sign", "-", exePath]);
    console.log("[sidecar] binaire signe ad-hoc");
  }

  if (!isWindows) {
    run("chmod", ["+x", exePath]);
  }

  try {
    const fs = await import("node:fs");
    const targetPrismaDir = join(repoRoot, "apps", "launcher", ".prisma", "client");
    
    const candidateDirs = [
      (() => {
        try {
          return dirname(require.resolve("prisma/package.json"));
        } catch {
          return "";
        }
      })(),
      (() => {
        try {
          return join(dirname(require.resolve("@prisma/client/package.json")), "..", "..", ".prisma", "client");
        } catch {
          return "";
        }
      })(),
      join(repoRoot, "node_modules", "prisma"),
      join(repoRoot, "node_modules", ".prisma", "client"),
      join(backendDir, "node_modules", "prisma"),
      join(backendDir, "node_modules", ".prisma", "client"),
    ].filter(Boolean);

    let copiedAny = false;
    fs.mkdirSync(targetPrismaDir, { recursive: true });

    for (const dir of candidateDirs) {
      if (fs.existsSync(dir)) {
        const files = fs.readdirSync(dir);
        for (const file of files) {
          if (file.includes("query_engine")) {
            fs.copyFileSync(join(dir, file), join(targetPrismaDir, file));
            console.log(`[sidecar] Copied Prisma engine from ${dir}: ${file}`);
            copiedAny = true;
          }
        }
      }
    }
    if (!copiedAny) {
      console.warn("[sidecar] Warning: No Prisma query engine binaries were found in candidates.");
    }
  } catch (err) {
    console.warn("[sidecar] Warning: failed to copy Prisma engines:", err);
  }

  console.log(`[sidecar] genere: ${exePath}`);
}

await main();
