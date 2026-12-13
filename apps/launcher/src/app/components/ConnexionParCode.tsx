/**
 * Connexion par code: secours quand la page Microsoft répond "Bad Request".
 * Le code se saisit sur microsoft.com/link, y compris depuis un téléphone.
 */
import { useEffect, useState } from "react";
import type { MicrosoftAccount } from "@paranoia/contracts";

import { pollDeviceLogin, startDeviceLogin, type CodeConnexion } from "../../shared/api/authClient";
import { openLink } from "./tabs/mod-details/ui";

export function ConnexionParCode({ onConnected }: { onConnected: (account: MicrosoftAccount) => void }) {
	const [code, setCode] = useState<CodeConnexion | null>(null);
	const [erreur, setErreur] = useState<string | null>(null);
	const [demande, setDemande] = useState(false);

	useEffect(() => {
		if (!code) return;
		let annule = false;
		let minuteur: ReturnType<typeof setTimeout>;
		const fin = Date.now() + code.expiresIn * 1000;
		let echecs = 0;
		const sonde = async () => {
			try {
				const account = await pollDeviceLogin(code.deviceCode);
				if (annule) return;
				echecs = 0;
				if (account) {
					setCode(null);
					onConnected(account);
				} else if (Date.now() > fin) {
					setCode(null);
					setErreur("Le code a expiré, redemandes-en un.");
				} else {
					minuteur = setTimeout(() => void sonde(), code.interval * 1000);
				}
			} catch (e) {
				if (annule) return;
				// Une coupure réseau ne doit pas jeter le code que le joueur est en train de taper.
				if (++echecs < 3) {
					minuteur = setTimeout(() => void sonde(), code.interval * 1000);
					return;
				}
				setCode(null);
				setErreur(e instanceof Error ? e.message : "La connexion par code a échoué.");
			}
		};
		minuteur = setTimeout(() => void sonde(), code.interval * 1000);
		return () => {
			annule = true;
			clearTimeout(minuteur);
		};
		// onConnected change a chaque rendu du parent: ne pas relancer le sondage pour autant.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [code]);

	async function demander() {
		setDemande(true);
		setErreur(null);
		try {
			setCode(await startDeviceLogin());
		} catch (e) {
			setErreur(e instanceof Error ? e.message : "Impossible d'obtenir un code.");
		} finally {
			setDemande(false);
		}
	}

	return (
		<div className="flex flex-col items-center gap-2 text-center text-sm">
			{code ? (
				<>
					<p className="m-0 text-neutral-300">
						Va sur{" "}
						<button type="button" onClick={() => openLink(code.verificationUri)} className="underline hover:text-accent">
							{code.verificationUri.replace(/^https:\/\/(www\.)?/, "")}
						</button>{" "}
						(sur ce PC ou ton téléphone) et tape ce code :
					</p>
					<p className="m-0 select-text font-mono text-2xl font-bold tracking-[0.2em]">{code.userCode}</p>
					<button type="button" onClick={() => setCode(null)} className="text-neutral-400 underline">
						Annuler
					</button>
				</>
			) : (
				<button type="button" onClick={() => void demander()} disabled={demande} className="text-neutral-400 underline hover:text-accent disabled:opacity-50">
					{demande ? "Demande du code…" : "La connexion ne marche pas ? Se connecter avec un code"}
				</button>
			)}
			{erreur && <p role="alert" className="m-0 text-danger">{erreur}</p>}
		</div>
	);
}
