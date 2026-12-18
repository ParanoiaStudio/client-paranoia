#!/bin/sh
# Publie les cosmétiques de ParanoiaMod (capes du mod et capes Mojang, ailes, auras, têtes, dos, familiers, boucliers)
# dans le catalogue, gratuits pour tous (ids « mod_ »). La liste est lue dans les sources du mod.
# Après déploiement de l'API :  PARANOIA_ADMIN_KEY=... sh publish-mod-cosmetics.sh <dossier du repo ParanoiaMod>
set -eu
mod="${1:?dossier du repo ParanoiaMod}/src/main"
tex="$mod/resources/assets/aurora/textures"
: "${PARANOIA_ADMIN_KEY:?cle admin de l API}"
api="${PARANOIA_API:-https://api.paranoiastudio.fr}"

publish() { # id type rarete nom image
  curl -fsS --retry 5 -X PUT "$api/v1/cosmetics/admin/item?id=$1&type=$2&name=$4&rarity=$3&price=0" \
    -H "x-admin-key: $PARANOIA_ADMIN_KEY" -H "content-type: image/png" --data-binary "@$5" >/dev/null
  echo "$1"
}

while read -r id rarity name; do
  publish "mod_$id" cape "$rarity" "$name" "$tex/cape/$id.png"
done <<LIST
paranoia legendary Paranoia
nocturne epic Nocturne
aurore epic Aurora
toile rare Cobweb
braise rare Ember
glitch legendary Glitch
hypergamy legendary Hypergamy
johnpork legendary John%20Pork
LIST

# capes officielles Mojang proposées par le mod : la liste est dans Capes.java, les images chez Mojang
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sed -n 's/^ *{"\([^"]*\)", "\([0-9a-f]\{40,64\}\)"},.*/\2 \1/p' "$mod/java/gg/aurora/Capes.java" | while read -r hash name; do
  curl -fsS --retry 5 -o "$tmp/cape.png" "https://textures.minecraft.net/texture/$hash"
  publish "mod_mc_$(echo "$hash" | cut -c1-12)" cape epic "$(echo "$name" | sed 's/ /%20/g')" "$tmp/cape.png"
done

sed -n 's/.*new Item(Type\.\([A-Z]*\), "\([a-z0-9_]*\)", "\([^"]*\)", Capes\.Rarity\.\([A-Z]*\),.*/\1 \2 \4 \3/p' \
  "$mod/java/gg/aurora/cosmetic/Cosmetics.java" | while read -r slot id rarity name; do
  slot=$(echo "$slot" | tr A-Z a-z)
  type=$slot
  if [ "$slot" = aura ]; then type=particle; fi
  publish "mod_${slot}_$id" "$type" "$(echo "$rarity" | tr A-Z a-z)" "$(echo "$name" | sed 's/ /%20/g')" "$tex/cosmetic/${slot}_$id.png"
done
