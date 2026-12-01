/**
 * Vérifie, sans lancer le jeu, que chaque cible de mixin existe dans les
 * classes Minecraft de la version visée (classe, méthode, ancêtres).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const UNCHECKABLE = "cible pleinement qualifiee (Lowner;name)";

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

function collectImports(source) {
  const imports = new Map();
  for (const [, fqcn] of source.matchAll(/^\s*import\s+(?:static\s+)?([\w.$]+)\s*;/gm)) {
    imports.set(fqcn.slice(fqcn.lastIndexOf(".") + 1), fqcn);
  }
  return imports;
}

function resolveClass(simpleName, imports, file) {
  if (simpleName.includes(".")) {
    return simpleName;
  }
  const fqcn = imports.get(simpleName);
  if (!fqcn) {
    throw new Error(`${path.basename(file)}: @Mixin(${simpleName}.class) sans import correspondant`);
  }
  return fqcn;
}

function collectTargets(source) {
  const targets = [];
  for (const [, raw] of source.matchAll(/method\s*=\s*(\{[^}]*\}|"(?:[^"\\]|\\.)*")/g)) {
    for (const [, value] of raw.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
      targets.push(value);
    }
  }
  return targets;
}

function parseMixin(file) {
  const source = stripComments(fs.readFileSync(file, "utf8"));
  const imports = collectImports(source);

  const mixin = /@Mixin\s*\(([^)]*)\)/.exec(source);
  if (!mixin) {
    return null;
  }

  const classes = [...mixin[1].matchAll(/([\w.$]+)\s*\.\s*class/g)]
    .map((match) => resolveClass(match[1], imports, file));

  return { file, classes, targets: collectTargets(source) };
}

function inspect(fqcn, classpath) {
  let output;
  try {
    output = execFileSync("javap", ["-p", "-cp", classpath, fqcn], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch {
    return null;
  }

  const simpleName = fqcn.slice(fqcn.lastIndexOf(".") + 1);
  const methods = new Set();
  let superclass = null;

  for (const line of output.split("\n")) {
    const declaration = /\b(?:class|interface)\s+[\w.$]+/.exec(line);
    if (declaration) {
      superclass = /\bextends\s+([\w.$]+)/.exec(line)?.[1] ?? null;
      continue;
    }

    const name = /([A-Za-z_$][\w$]*)\s*\(/.exec(line)?.[1];
    if (name) {
      methods.add(name === simpleName ? "<init>" : name);
    }
  }

  return { methods, superclass };
}

function findInAncestors(superclass, method, classpath) {
  let current = superclass;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const parent = inspect(current, classpath);
    if (!parent) {
      return null;
    }
    if (parent.methods.has(method)) {
      return current;
    }
    current = parent.superclass;
  }
  return null;
}

function mixinFiles(version) {
  const dirs = [
    path.join(root, "src/main/java/gg/paranoia/client/mixin"),
    path.join(root, "versions", version, "src/main/java/gg/paranoia/client/mixin"),
  ];

  if (version !== "1.21.8") {
    dirs.push(path.join(root, "src/main/java-modern/gg/paranoia/client/mixin"));
  }

  return dirs
    .filter((dir) => fs.existsSync(dir))
    .flatMap((dir) =>
      fs.readdirSync(dir)
        .filter((name) => name.endsWith(".java"))
        .map((name) => path.join(dir, name)));
}

function checkConfig(version, files, problems) {
  const config = path.join(root, "versions", version, "src/main/resources/paranoia_client.mixins.json");
  if (!fs.existsSync(config)) {
    problems.push(`${version}: paranoia_client.mixins.json introuvable`);
    return;
  }

  const declared = new Set(JSON.parse(fs.readFileSync(config, "utf8")).client ?? []);
  const present = new Set(files.map((file) => path.basename(file, ".java")));

  for (const name of present) {
    if (!declared.has(name)) {
      problems.push(`${version}: ${name} n'est pas declare dans paranoia_client.mixins.json (il ne serait jamais applique)`);
    }
  }
  for (const name of declared) {
    if (!present.has(name)) {
      problems.push(`${version}: paranoia_client.mixins.json declare ${name}, dont la source n'existe pas`);
    }
  }
}

function checkVersion(version, classpath) {
  const problems = [];
  const files = mixinFiles(version);
  checkConfig(version, files, problems);

  let checked = 0;
  for (const file of files) {
    const mixin = parseMixin(file);
    if (!mixin) {
      problems.push(`${path.basename(file)}: aucune annotation @Mixin`);
      continue;
    }

    for (const fqcn of mixin.classes) {
      const target = inspect(fqcn, classpath);
      if (!target) {
        problems.push(`${version}: classe ciblee introuvable dans le jar remappe: ${fqcn}`);
        continue;
      }

      for (const raw of mixin.targets) {
        if (raw.startsWith("L") && raw.includes(";")) {
          console.log(`  ${version} ${path.basename(file)}: ${raw} non verifie (${UNCHECKABLE})`);
          continue;
        }

        const name = raw.split("(")[0];
        checked += 1;
        if (target.methods.has(name)) {
          continue;
        }

        const owner = findInAncestors(target.superclass, name, classpath);
        const hint = owner
          ? ` -- elle est declaree sur ${owner}, dont ${fqcn} herite: mixin ne peut pas s'y injecter depuis la sous-classe`
          : " -- aucune classe parente ne la declare non plus (renommee ou supprimee dans cette version ?)";
        problems.push(`${version}: ${path.basename(file)} injecte dans ${name}, absente de ${fqcn}${hint}`);
      }
    }
  }

  return { problems, checked };
}

function main() {
  const versionsDir = path.join(root, "versions");
  const versions = fs.readdirSync(versionsDir)
    .filter((name) => fs.existsSync(path.join(versionsDir, name, "build/compile-classpath.txt")))
    .sort();

  if (versions.length === 0) {
    throw new Error(
      "aucun classpath disponible: lancer `gradle writeCompileClasspath` avant ce script");
  }

  const problems = [];
  for (const version of versions) {
    const classpath = fs
      .readFileSync(path.join(versionsDir, version, "build/compile-classpath.txt"), "utf8")
      .trim();

    const result = checkVersion(version, classpath);
    problems.push(...result.problems);
    console.log(`${version}: ${result.checked} cible(s) verifiee(s), ${result.problems.length} probleme(s)`);

    if (result.checked === 0) {
      problems.push(`${version}: aucune cible d'injection trouvee dans les sources -- l'analyse des mixins est cassee`);
    }
  }

  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`::error::${problem}`);
    }
    process.exit(1);
  }

  console.log("Toutes les cibles d'injection existent sur les classes visees.");
}

main();
