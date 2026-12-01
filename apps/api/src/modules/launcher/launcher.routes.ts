/**
 * Routes de contrôle au lancement : `POST /v1/launcher/verify` indique si un
 * compte, un matériel (hwid) ou une IP est banni ; le routeur admin liste,
 * ajoute et retire les bannissements (stockés en JSON).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { dirname, resolve } from "node:path";
import { Router, type RequestHandler } from "express";

import { env } from "../../config/env.js";
import { requireAdmin } from "../event/event.routes.js";

interface Ban {
  reason: string;
  permanent: boolean;
  expiresAt?: number;
}
// Ban d'un materiel (HWID) ou d'une IP, independant d'un compte ; "source" = uuid du joueur banni avec.
interface Block extends Ban {
  id: string;
  type: "hwid" | "ip";
  value: string;
  source?: string;
  createdAt: number;
}
interface User {
  username: string;
  hwids: string[];
  ips?: string[];
  firstSeen: number;
  lastSeen: number;
  ban?: Ban;
}

const file = () => resolve(env.LAUNCHER_USERS_FILE);
const blocksFile = () => resolve(env.LAUNCHER_BANS_FILE);
const launchesFile = () => resolve(env.LAUNCHER_LOG_FILE);

function readJson<T>(path: string, fallback: T): T {
  try {
    return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, path);
}

const users = readJson<Record<string, User>>(file(), {});
let blocks = readJson<Block[]>(blocksFile(), []);

const save = () => writeJson(file(), users);
const saveBlocks = () => writeJson(blocksFile(), blocks);

const live = <T extends { expiresAt?: number }>(b: T | undefined): T | undefined =>
  b && (!b.expiresAt || b.expiresAt > Date.now()) ? b : undefined;

const asBan = (b: Ban): Ban => ({
  reason: b.reason,
  permanent: b.permanent,
  ...(b.expiresAt ? { expiresAt: b.expiresAt } : {}),
});

function banFor(uuid: string, hwid: string, ip: string): Ban | undefined {
  const own = live(users[uuid]?.ban);
  if (own) return asBan(own);
  for (const u of Object.values(users)) {
    const shared = live(u.ban);
    if (shared && u.hwids.includes(hwid)) return asBan(shared);
  }
  const hit = blocks.find((b) => live(b) && ((b.type === "hwid" && b.value === hwid) || (b.type === "ip" && b.value === ip)));
  return hit ? asBan(hit) : undefined;
}

export const launcherRouter = Router();

launcherRouter.post("/verify", async (req, res) => {
  const { accessToken, hwid } = (req.body ?? {}) as { accessToken?: unknown; hwid?: unknown };
  if (typeof accessToken !== "string" || !accessToken || typeof hwid !== "string" || !/^[0-9a-f]{64}$/.test(hwid)) {
    res.status(400).json({ error: "Requete invalide" });
    return;
  }

  let profile: { id?: string; name?: string };
  try {
    const r = await fetch("https://api.minecraftservices.com/minecraft/profile", {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) {
      res.status(401).json({ error: "Jeton Minecraft refuse" });
      return;
    }
    profile = (await r.json()) as { id?: string; name?: string };
  } catch {
    res.status(502).json({ error: "Mojang injoignable" });
    return;
  }
  if (!profile.id || !profile.name) {
    res.status(401).json({ error: "Profil introuvable" });
    return;
  }

  const uuid = profile.id.toLowerCase();
  const now = Date.now();
  const user = (users[uuid] ??= { username: profile.name, hwids: [], firstSeen: now, lastSeen: now });
  user.username = profile.name;
  user.lastSeen = now;
  if (!user.hwids.includes(hwid)) user.hwids.push(hwid);
  const ip = req.ip ?? "";
  const ips = (user.ips ??= []);
  if (ip && !ips.includes(ip)) {
    ips.push(ip);
    if (ips.length > 20) ips.shift();
  }
  save();
  // Journal des ouvertures de l'app (une ligne JSON par vérification); shortcut: fichier jamais purgé, à faire tourner si il grossit.
  try {
    mkdirSync(dirname(launchesFile()), { recursive: true });
    appendFileSync(launchesFile(), `${JSON.stringify({ at: now, uuid, username: profile.name, ip })}\n`);
  } catch { /* le journal ne doit jamais bloquer le lancement */ }

  const ban = banFor(uuid, hwid, ip);
  res.status(ban ? 403 : 200).json(ban ? { banned: true, ...ban } : { banned: false });
});

export const adminLauncherRouter = Router();
adminLauncherRouter.use(requireAdmin);

adminLauncherRouter.get("/", (_req, res) => {
  res.json({ users: Object.entries(users).map(([uuid, u]) => ({ uuid, ...u, hwids: u.hwids.length })) });
});

const duration = (hours: unknown) =>
  typeof hours === "number" && hours > 0 ? { expiresAt: Date.now() + hours * 3_600_000 } : {};

adminLauncherRouter.post("/:uuid/ban", (req, res) => {
  const uuid = req.params.uuid ?? "";
  const user = users[uuid];
  if (!user) {
    res.status(404).json({ error: "Joueur inconnu" });
    return;
  }
  const body = (req.body ?? {}) as { reason?: unknown; permanent?: unknown; hours?: unknown; hwid?: unknown; ip?: unknown };
  const base = {
    reason: typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 200) : "Non spécifiée",
    permanent: body.permanent === true,
    ...duration(body.hours),
  };
  user.ban = base;

  const add = (type: Block["type"], value: string) => {
    if (!blocks.some((x) => x.type === type && x.value === value && x.source === uuid)) {
      blocks.push({ ...base, id: randomUUID(), type, value, source: uuid, createdAt: Date.now() });
    }
  };
  if (body.hwid === true) user.hwids.forEach((h) => add("hwid", h));
  if (body.ip === true) (user.ips ?? []).forEach((i) => add("ip", i));

  save();
  saveBlocks();
  res.json({ ok: true });
});

adminLauncherRouter.delete("/:uuid/ban", (req, res) => {
  const uuid = req.params.uuid ?? "";
  const user = users[uuid];
  if (!user) {
    res.status(404).json({ error: "Joueur inconnu" });
    return;
  }
  delete user.ban;
  blocks = blocks.filter((b) => b.source !== uuid);
  save();
  saveBlocks();
  res.json({ ok: true });
});

adminLauncherRouter.get("/launches", (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 1000);
  const lines = existsSync(launchesFile()) ? readFileSync(launchesFile(), "utf8").split("\n").filter(Boolean) : [];
  const launches = lines.slice(-limit).reverse().flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  res.json({ launches, total: lines.length });
});

// Bans manuels (materiel ou IP sans compte connu) : /v1/admin/launcher-users/bans
adminLauncherRouter.get("/bans", (_req, res) => {
  res.json({ bans: blocks.filter((b) => live(b)) });
});

adminLauncherRouter.post("/bans", (req, res) => {
  const body = (req.body ?? {}) as { type?: unknown; value?: unknown; reason?: unknown; permanent?: unknown; hours?: unknown };
  const value = typeof body.value === "string" ? body.value.trim().toLowerCase() : "";
  const valid = body.type === "hwid" ? /^[0-9a-f]{64}$/.test(value) : body.type === "ip" ? isIP(value) !== 0 : false;
  if (!valid || (body.type !== "hwid" && body.type !== "ip")) {
    res.status(400).json({ error: "type (hwid|ip) ou valeur invalide" });
    return;
  }
  const block: Block = {
    id: randomUUID(),
    type: body.type,
    value,
    reason: typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 200) : "Non spécifiée",
    permanent: body.permanent === true,
    createdAt: Date.now(),
    ...duration(body.hours),
  };
  blocks.push(block);
  saveBlocks();
  res.json({ ban: block });
});

adminLauncherRouter.delete("/bans/:id", (req, res) => {
  const before = blocks.length;
  blocks = blocks.filter((b) => b.id !== req.params.id);
  if (blocks.length === before) {
    res.status(404).json({ error: "Ban inconnu" });
    return;
  }
  saveBlocks();
  res.json({ ok: true });
});

const PAGE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Joueurs du launcher</title>
<style>body{font:15px system-ui;background:#111;color:#eee;max-width:760px;margin:32px auto;padding:0 16px;display:grid;gap:12px}
input{padding:8px;border-radius:6px;border:1px solid #444;background:#1c1c1c;color:#eee}
table{border-collapse:collapse}td{padding:6px 8px;border-bottom:1px solid #333}
button{padding:6px 10px;border-radius:6px;border:0;background:#7c3aed;color:#fff;cursor:pointer}.b{color:#f87171}</style>
<h1>Joueurs du launcher</h1>
<input id="key" type="password" placeholder="Clé admin" autocomplete="off">
<p id="msg" role="status"></p><table id="t"></table>
<script>
const $=id=>document.getElementById(id), H=()=>({"x-admin-key":$("key").value,"content-type":"application/json"});
$("key").value=sessionStorage.getItem("k")||"";
$("key").onchange=()=>{sessionStorage.setItem("k",$("key").value);load()};
async function act(u,ban){
  if(ban){var reason=prompt("Raison du ban ?");if(reason===null)return;var h=prompt("Durée en heures (vide = illimité)","");var permanent=confirm("Ban DÉFINITIF ? (le launcher se supprime)");var hwid=confirm("Bannir aussi le matériel (HWID) ?");var ip=confirm("Bannir aussi les IP connues ?");}
  const r=await fetch("/v1/admin/launcher-users/"+u.uuid+"/ban",{method:ban?"POST":"DELETE",headers:H(),body:ban?JSON.stringify({reason,permanent,hours:h?Number(h):undefined,hwid,ip}):undefined});
  if(!r.ok)$("msg").textContent=(await r.json()).error;load();}
async function load(){
  const r=await fetch("/v1/admin/launcher-users",{headers:H()});
  if(!r.ok){$("msg").textContent=(await r.json()).error;return}
  $("msg").textContent="";const t=$("t");t.replaceChildren();
  (await r.json()).users.sort((a,b)=>b.lastSeen-a.lastSeen).forEach(u=>{
    const tr=t.insertRow();tr.insertCell().textContent=u.username;
    tr.insertCell().textContent=new Date(u.lastSeen).toLocaleString("fr-FR");
    const c=tr.insertCell();if(u.ban){c.className="b";c.textContent="Banni : "+u.ban.reason+(u.ban.expiresAt?" (jusqu'au "+new Date(u.ban.expiresAt).toLocaleString("fr-FR")+")":"")}
    const b=document.createElement("button");b.textContent=u.ban?"Débannir":"Bannir";b.onclick=()=>act(u,!u.ban);tr.insertCell().append(b);});}
load();
</script></html>`;

export const adminLauncherPage: RequestHandler = (_req, res) => {
  res.type("html").send(PAGE);
};
