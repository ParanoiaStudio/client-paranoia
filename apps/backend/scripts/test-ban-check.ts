/**
 * Test : `checkBan` contre un faux serveur (banni, bannissement permanent,
 * sans raison, « false » en chaîne, erreur 500, absence de réponse).
 */
import http from "node:http";
import assert from "node:assert/strict";
import { checkBan, permanentBan } from "../src/modules/launcher/banCheck.js";

const replies: Record<string, (res: http.ServerResponse) => void> = {
	"/banned": (r) => { r.statusCode = 403; r.end(JSON.stringify({ banned: true, reason: "Triche" })); },
	"/perma": (r) => { r.statusCode = 403; r.end(JSON.stringify({ banned: true, permanent: true, reason: "Cheat" })); },
	"/noreason": (r) => r.end(JSON.stringify({ banned: true })),
	"/ok": (r) => r.end(JSON.stringify({ banned: false })),
	"/stringtrue": (r) => r.end(JSON.stringify({ banned: "false" })),
	"/500": (r) => { r.statusCode = 500; r.end("oops"); },
	"/hang": () => {},
};
let lastBody: { accessToken?: string; hwid?: string } = {};
const server = http.createServer((req, res) => {
	let raw = "";
	req.on("data", (c) => (raw += c));
	req.on("end", () => {
		assert.equal(req.method, "POST");
		lastBody = JSON.parse(raw);
		replies[new URL(req.url!, "http://x").pathname](res);
	});
});
await new Promise<void>((ok) => server.listen(0, ok));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const acc = { accessToken: "jeton-minecraft" };

assert.equal(await checkBan(acc, `${base}/banned`), "Triche");
assert.equal(lastBody.accessToken, "jeton-minecraft", "le jeton Minecraft est envoye, pas le pseudo/UUID");
assert.match(lastBody.hwid ?? "", /^[0-9a-f]{64}$/, "le HWID est envoye");
assert.equal(await checkBan(acc, `${base}/noreason`), "Non spécifiée");
assert.equal(await checkBan(acc, `${base}/ok`), null);
assert.equal(await checkBan(acc, `${base}/stringtrue`), null);
assert.equal(await checkBan(acc, `${base}/500`), null);
assert.equal(await checkBan(acc, "http://127.0.0.1:1/"), null);
assert.equal(permanentBan, null, "un ban sans `permanent: true` ne declenche rien");
assert.equal(await checkBan(acc, `${base}/perma`), "Cheat");
assert.equal(permanentBan, "Cheat", "un ban definitif est retenu");
const t = Date.now();
assert.equal(await checkBan(acc, `${base}/hang`), null);
assert.ok(Date.now() - t < 7000, "le delai coupe un site qui ne repond pas");
server.closeAllConnections(); server.close();
console.log("ban check: ok");
