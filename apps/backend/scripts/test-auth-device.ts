/** Test : connexion par code contre un faux Microsoft (attente, puis succès). */
import assert from "node:assert/strict";
import http from "node:http";

let sondages = 0;
const tickets: string[] = [];
const serveur = http.createServer(async (req, res) => {
  let corps = "";
  for await (const bout of req) corps += bout;
  const repond = (status: number, json: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(json));
  };
  switch (req.url) {
    case "/oauth20_connect.srf":
      return repond(200, { user_code: "ABCD", device_code: "dc", verification_uri: "https://x/link", interval: 5, expires_in: 900 });
    case "/oauth20_token.srf":
      return sondages++ === 0
        ? repond(400, { error: "authorization_pending" })
        : repond(200, { access_token: "tk", refresh_token: "rt" });
    case "/user/authenticate": {
      const ticket = JSON.parse(corps).Properties.RpsTicket;
      tickets.push(ticket);
      // Un jeton obtenu par code n'est accepte qu'avec "t=".
      return ticket.startsWith("t=") ? repond(200, { Token: "xbl", DisplayClaims: { xui: [{ uhs: "h" }] } }) : repond(400, {});
    }
    case "/xsts/authorize":
      return repond(200, { Token: "xsts" });
    case "/authentication/login_with_xbox":
      return repond(200, { access_token: "mc", expires_in: 3600 });
    default:
      return repond(200, { id: "uuid", name: "Joueur" });
  }
});
await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(serveur.address() as { port: number }).port}`;
process.env.MICROSOFT_LOGIN_BASE_URL = base;
process.env.XBOX_LIVE_BASE_URL = base;
process.env.XBOX_XSTS_BASE_URL = base;
process.env.MINECRAFT_SERVICES_BASE_URL = base;

const { startDeviceLogin, pollDeviceLogin } = await import("../src/modules/auth/auth.microsoft.js");
assert.equal((await startDeviceLogin()).userCode, "ABCD");
assert.equal(await pollDeviceLogin("dc"), null);
const compte = await pollDeviceLogin("dc");
assert.equal(compte?.minecraftUsername, "Joueur");
assert.equal(compte?.microsoftRefreshToken, "rt");
assert.deepEqual(tickets, ["d=tk", "t=tk"]);
serveur.close();
console.log("connexion par code: ok");
