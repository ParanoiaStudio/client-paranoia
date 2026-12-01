/**
 * Routes /v1/event : lecture publique de l'événement en cours, mise en ligne
 * (PUT) et suppression (DELETE) réservées à l'administrateur (en-tête
 * x-admin-key comparé en temps constant), téléchargement de la bannière et du pack.
 */
import { timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import express, { Router, type Request, type RequestHandler, type Response } from "express";
import AdmZip from "adm-zip"
import { env } from "../../config/env.js";

const dir = () => resolve(env.EVENT_DIR);
const packFile = () => join(dir(), "pack.mrpack");
const metaFile = () => join(dir(), "meta.json");

type Meta = { name: string; version: string; description?: string; mods?: string[]; banner?: string };

function readMeta(): Meta | null {
  try {
    return existsSync(packFile()) ? (JSON.parse(readFileSync(metaFile(), "utf8")) as Meta) : null;
  } catch {
    return null;
  }
}

export function requireAdmin(req: Request, res: Response, next: () => void): void {
  if (!env.ADMIN_KEY) {
    res.status(503).json({ error: "ADMIN_KEY non configuree" });
    return;
  }
  const given = Buffer.from(req.get("x-admin-key") ?? "");
  const expected = Buffer.from(env.ADMIN_KEY);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    res.status(401).json({ error: "Cle invalide" });
    return;
  }
  next();
}

export const eventRouter = Router();

eventRouter.get("/", (_req, res) => {
  res.json({ event: readMeta() });
});

eventRouter.put(
  "/",
  requireAdmin,
  express.raw({ type: () => true, limit: "256mb" }),
  (req, res) => {
    const name = String(req.query.name ?? "").trim().slice(0, 64);
    const body = req.body as Buffer;
    if (!name) {
      res.status(400).json({ error: "Nom manquant" });
      return;
    }
    if (!Buffer.isBuffer(body) || body.length < 4 || body.toString("latin1", 0, 2) !== "PK") {
      res.status(422).json({ error: "Ce fichier n'est pas un .mrpack" });
      return;
    }
    let description = "";
    let mods: string[] = [];
    let banner: string | undefined;
    let bannerData: Buffer | undefined;
    try {
        const zip = new AdmZip(body);
        const index = JSON.parse(zip.readAsText("modrinth.index.json")) as {
              summary?: string;
              files?: { path: string }[];
        };
        description = String(index.summary ?? "").slice(0, 2000);
        const listed = (index.files ?? []).map((f) => f.path).filter((p) => p.startsWith("mods/"));
        const bundled = zip.getEntries().map((e) => e.entryName).filter((p) => /^overrides\/mods\/.+\.jar$/.test(p));
        const image = zip.getEntries().find((e) => /^banner\.(png|jpe?g|webp)$/i.test(e.entryName));
        if (image) {
            bannerData = image.getData();
            banner = `banner${extname(image.entryName).toLowerCase()}`;
        }
        mods = [...listed, ...bundled].map((p) => p.split("/").pop()!.replace(/\.jar$/, "")).sort();
    } catch {
        res.status(422).json({ error: "mrpack invalide (modrinth.index.json manquant)" });
        return;
    }
    mkdirSync(dir(), { recursive: true });
    for (const ext of ["png", "jpg", "jpeg", "webp"]) rmSync(join(dir(), `banner.${ext}`), { force: true });
    if (banner && bannerData) writeFileSync(join(dir(), banner), bannerData);
    const tmp = `${packFile()}.tmp`;
    writeFileSync(tmp, body);
    renameSync(tmp, packFile());
    const meta: Meta = { name, version: String(Date.now()), description, mods, ...(banner ? { banner } : {}) };
    writeFileSync(metaFile(), JSON.stringify(meta));
    res.json({ event: meta });
  },
);

eventRouter.put(
  "/banner",
  requireAdmin,
  express.raw({ type: () => true, limit: "10mb" }),
  (req, res) => {
    const meta = readMeta();
    const body = req.body as Buffer;
    if (!meta) {
      res.status(409).json({ error: "Aucun evenement en cours" });
      return;
    }
    const isPng = Buffer.isBuffer(body) && body.length > 8 && body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const isJpg = Buffer.isBuffer(body) && body.length > 3 && body[0] === 0xff && body[1] === 0xd8;
    const isWebp = Buffer.isBuffer(body) && body.length > 12 && body.toString("latin1", 0, 4) === "RIFF" && body.toString("latin1", 8, 12) === "WEBP";
    if (!isPng && !isJpg && !isWebp) {
      res.status(422).json({ error: "Image attendue (png, jpg ou webp)" });
      return;
    }
    for (const ext of ["png", "jpg", "jpeg", "webp"]) rmSync(join(dir(), `banner.${ext}`), { force: true });
    const banner = isPng ? "banner.png" : isJpg ? "banner.jpg" : "banner.webp";
    writeFileSync(join(dir(), banner), body);
    const next: Meta = { ...meta, banner };
    writeFileSync(metaFile(), JSON.stringify(next));
    res.json({ event: next });
  },
);

eventRouter.delete("/", requireAdmin, (_req, res) => {
  rmSync(packFile(), { force: true });
  res.json({ event: null });
});

export const eventBannerDownload: RequestHandler = (_req, res) => {
  const banner = readMeta()?.banner;
  if (!banner) {
    res.status(404).json({ error: "Aucune image" });
    return;
  }
  res.sendFile(join(dir(), banner));
};

export const eventPackDownload: RequestHandler = (_req, res) => {
  if (!readMeta()) {
    res.status(404).json({ error: "Aucun evenement" });
    return;
  }
  res.sendFile(packFile());
};

const PAGE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Événement Paranoia</title>
<style>body{font:16px system-ui;background:#111;color:#eee;max-width:520px;margin:48px auto;padding:0 16px;display:grid;gap:16px}
input{padding:10px;border-radius:6px;border:1px solid #444;background:#1c1c1c;color:#eee}
#drop{border:2px dashed #666;border-radius:10px;padding:48px 16px;text-align:center}#drop.over{border-color:#fff}
button{padding:10px;border-radius:6px;border:0;background:#7c3aed;color:#fff;cursor:pointer}#msg{min-height:1.5em}</style>
<h1>Événement</h1>
<p id="current">…</p>
<input id="key" type="password" placeholder="Clé admin" autocomplete="off">
<input id="name" placeholder="Nom de l'événement">
<div id="drop" tabindex="0">Glisse le modpack (.mrpack) ici<br><small>ou clique pour choisir</small></div>
<input id="file" type="file" accept=".mrpack,.zip" hidden>
<button id="stop">Terminer l'événement</button>
<p id="msg" role="status"></p>
<script>
const $=id=>document.getElementById(id), msg=t=>$("msg").textContent=t;
$("key").value=sessionStorage.getItem("k")||"";
async function show(){const r=await fetch("/v1/event");const{event}=await r.json();
$("current").textContent=event?"En cours : "+event.name:"Aucun événement en cours";}
async function send(file){
  const name=$("name").value.trim();if(!name)return msg("Donne un nom à l'événement.");
  sessionStorage.setItem("k",$("key").value);msg("Envoi de "+file.name+"…");
  const r=await fetch("/v1/event?name="+encodeURIComponent(name),{method:"PUT",headers:{"x-admin-key":$("key").value},body:file});
  msg(r.ok?"Publié : les launchers téléchargeront ce pack.":(await r.json()).error);show();}
$("drop").onclick=()=>$("file").click();
$("file").onchange=e=>e.target.files[0]&&send(e.target.files[0]);
$("drop").ondragover=e=>{e.preventDefault();$("drop").classList.add("over")};
$("drop").ondragleave=()=>$("drop").classList.remove("over");
$("drop").ondrop=e=>{e.preventDefault();$("drop").classList.remove("over");e.dataTransfer.files[0]&&send(e.dataTransfer.files[0])};
$("stop").onclick=async()=>{const r=await fetch("/v1/event",{method:"DELETE",headers:{"x-admin-key":$("key").value}});msg(r.ok?"Événement terminé.":(await r.json()).error);show();};
show();
</script></html>`;

export const adminEventPage: RequestHandler = (_req, res) => {
  res.type("html").send(PAGE);
};
