# Cosmétiques

Types : cape, ailes, halo, chapeau, particules, emote (`cosmetics.store.ts`). Le catalogue est un JSON validé par zod et rechargé à chaud ; les images sont dans `COSMETICS_ASSETS_DIR`.

- **Solde** : paracoins, état par joueur dans `state.json` (écriture atomique via `mutate`).
- **Achat** : `POST /v1/cosmetics/purchase`. 402 si solde insuffisant ; un objet déjà possédé renvoie `deja: true`. Les admins n'ont pas de dépense.
- **Équipement** : `PUT /v1/cosmetics/equipped`, 16 ids maximum, un seul objet par type (le dernier gagne), il faut le posséder.
- **Côté launcher** : `CosmeticsScreen` + `screens/cosmetics/` ; le backend local relaie vers l'API avec le jeton du compte (`paranoiaApi.ts` renouvelle le jeton s'il a expiré).
- **Côté jeu** : le mod client interroge `/v1/users/lookup` pour afficher les cosmétiques des autres joueurs.
- Ajouter une cape : `apps/api/data/templates/verifier-cape.mjs` contrôle les dimensions du PNG.
