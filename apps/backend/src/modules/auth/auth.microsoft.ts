/**
 * Chaîne d'authentification Microsoft → Xbox Live → XSTS → Minecraft :
 * URL d'autorisation, échange du code, renouvellement (EchecRenouvellement
 * si le jeton de rafraîchissement est refusé).
 */
import { logger } from "../../logger.js";
const MINECRAFT_CLIENT_ID = "00000000402b5328";

const LIVE = () =>
  process.env.MICROSOFT_LOGIN_BASE_URL ?? "https://login.live.com";
const XBL = () =>
  process.env.XBOX_LIVE_BASE_URL ?? "https://user.auth.xboxlive.com";
const XSTS = () =>
  process.env.XBOX_XSTS_BASE_URL ?? "https://xsts.auth.xboxlive.com";
const MINECRAFT = () =>
  process.env.MINECRAFT_SERVICES_BASE_URL ?? "https://api.minecraftservices.com";

const TOKEN_ENDPOINT = () => `${LIVE()}/oauth20_token.srf`;

export class EchecRenouvellement extends Error {
  readonly definitif: boolean;

  constructor(message: string, definitif: boolean) {
    super(message);
    this.name = "EchecRenouvellement";
    this.definitif = definitif;
  }
}

export interface MinecraftAccountTokens {
  minecraftUuid: string;
  minecraftUsername: string;
  skinUrl: string | undefined;
  minecraftAccessToken: string;
  microsoftRefreshToken: string;
  expiresAt: string;
}

export function getMicrosoftAuthorizeUrl(redirectUri: string, state: string) {
  const url = new URL(`${LIVE()}/oauth20_authorize.srf`);
  url.searchParams.set("client_id", MINECRAFT_CLIENT_ID);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "XboxLive.signin offline_access openid profile email");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");
  return { authorizeUrl: url.toString() };
}

async function requestOauthTokens(
  params: URLSearchParams,
): Promise<{ oauthToken: string; refreshToken: string }> {
  let response: Response;
  try {
    response = await fetch(TOKEN_ENDPOINT(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new EchecRenouvellement(
      `Microsoft injoignable: ${err instanceof Error ? err.message : String(err)}`,
      false,
    );
  }

  if (!response.ok) {
    const corps = await response.text().catch(() => "");
    let code = "";
    try {
      code = (JSON.parse(corps) as { error?: string }).error ?? "";
    } catch {
    }

    throw new EchecRenouvellement(
      `Microsoft a refuse le renouvellement (${response.status}${code ? ` ${code}` : ""})`,
      code === "invalid_grant",
    );
  }

  const data = await response.json();
  return { oauthToken: data.access_token, refreshToken: data.refresh_token };
}

async function etape(
  nom: string,
  url: string,
  init: RequestInit,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (err) {
    throw new EchecRenouvellement(
      `${nom} injoignable: ${err instanceof Error ? err.message : String(err)}`,
      false,
    );
  }

  if (!response.ok) {
    throw new EchecRenouvellement(`${nom} a repondu ${response.status}`, false);
  }
  return response;
}

async function resolveMinecraftAccount(
  oauthToken: string,
  refreshToken: string,
): Promise<MinecraftAccountTokens> {
  const xblRes = await etape("Xbox Live", `${XBL()}/user/authenticate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
    },
    body: JSON.stringify({
      Properties: {
        AuthMethod: "RPS",
        SiteName: "user.auth.xboxlive.com",
        RpsTicket: `d=${oauthToken}`,
      },
      RelyingParty: "http://auth.xboxlive.com",
      TokenType: "JWT",
    }),
  });
  const xblData = await xblRes.json();

  const xstsRes = await etape("XSTS", `${XSTS()}/xsts/authorize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
    },
    body: JSON.stringify({
      Properties: {
        SandboxId: "RETAIL",
        UserTokens: [xblData.Token],
      },
      RelyingParty: "rp://api.minecraftservices.com/",
      TokenType: "JWT",
    }),
  });
  const xstsData = await xstsRes.json();

  const userHash =
    xstsData?.DisplayClaims?.xui?.[0]?.uhs ||
    xblData.DisplayClaims?.xui?.[0]?.uhs;
  const xstsToken = xstsData.Token;

  const mcRes = await etape(
    "Minecraft",
    `${MINECRAFT()}/authentication/login_with_xbox`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Accept: "application/json",
        "User-Agent": "MinecraftLauncher/2.2.10675",
      },
      body: JSON.stringify({
        identityToken: `XBL3.0 x=${userHash};${xstsToken}`,
        ensureLegacyEnabled: true,
      }),
    },
  );
  const mcData = await mcRes.json();
  const mcAccessToken = mcData.access_token;
  const mcExpiresIn = mcData.expires_in;

  const profileRes = await etape(
    "profil Minecraft",
    `${MINECRAFT()}/minecraft/profile`,
    { headers: { Authorization: `Bearer ${mcAccessToken}` } },
  );
  const profileData = await profileRes.json();
  logger.info(`[AUTH] Successfully logged in as ${profileData.name}`);

  return {
    minecraftUuid: profileData.id,
    minecraftUsername: profileData.name,
    skinUrl: profileData.skins?.[0]?.url,
    minecraftAccessToken: mcAccessToken,
    microsoftRefreshToken: refreshToken,
    expiresAt: new Date(Date.now() + mcExpiresIn * 1000).toISOString(),
  };
}

export async function completeMicrosoftCallback(opts: {
  code: string;
  state: string;
  redirectUri: string;
}): Promise<MinecraftAccountTokens> {
  const { oauthToken, refreshToken } = await requestOauthTokens(
    new URLSearchParams({
      client_id: MINECRAFT_CLIENT_ID,
      code: opts.code,
      grant_type: "authorization_code",
      redirect_uri: opts.redirectUri,
    }),
  );

  return resolveMinecraftAccount(oauthToken, refreshToken);
}

export async function refreshMicrosoftAccount(
  microsoftRefreshToken: string,
): Promise<MinecraftAccountTokens> {
  let derniere: unknown;

  for (let essai = 1; essai <= 3; essai++) {
    try {
      const { oauthToken, refreshToken } = await requestOauthTokens(
        new URLSearchParams({
          client_id: MINECRAFT_CLIENT_ID,
          refresh_token: microsoftRefreshToken,
          grant_type: "refresh_token",
        }),
      );

      return await resolveMinecraftAccount(
        oauthToken,
        refreshToken || microsoftRefreshToken,
      );
    } catch (err) {
      derniere = err;
      if (err instanceof EchecRenouvellement && err.definitif) {
        throw err;
      }
      if (essai < 3) {
        logger.warn(
          `[AUTH] renouvellement en echec (essai ${essai}/3): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        await new Promise((resoudre) => setTimeout(resoudre, essai * 1500));
      }
    }
  }

  throw derniere instanceof Error
    ? derniere
    : new EchecRenouvellement(String(derniere), false);
}
