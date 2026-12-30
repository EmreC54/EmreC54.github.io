#!/usr/bin/env bash
# Garage — bekçi raporunu PR'a yazar (Kontrol iş akışı çalıştırır).
#   bash scripts/bekci-yorum.sh <rapor klasörü>      ortam: GH_TOKEN, PR, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT
# 1) Değişen bölgelerin resimlerini "gorsel-fark" dalına koyar: yorumda görünsünler diye bir yerde durmaları gerekir.
#    Dal her seferinde tek bir commit olarak yeniden yazılır ve yalnızca açık PR'ların klasörlerini tutar: geçmiş büyümez.
# 2) PR'daki bekçi yorumunu günceller; yoksa yenisini yazar (PR başına tek yorum, her çalıştırmada tazelenir).
set -euo pipefail
D="${1:?rapor klasörü}"
REPO="${GITHUB_REPOSITORY:?}"; PR="${PR:?}"
RUN="${GITHUB_RUN_ID:-0}-${GITHUB_RUN_ATTEMPT:-1}"
BODY="$D/yorum.md"
cp "$D/rapor.md" "$BODY"

if compgen -G "$D/img/*.jpg" > /dev/null; then
  W="$(mktemp -d)"
  git -C "$W" init -q
  git -C "$W" remote add origin "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git"
  if git -C "$W" fetch -q --depth=1 origin gorsel-fark 2> /dev/null; then git -C "$W" checkout -q FETCH_HEAD; fi
  OPEN="$(gh api "repos/${REPO}/pulls?state=open&per_page=100" --jq '.[].number')"
  for d in "$W"/pr-*; do
    [ -d "$d" ] || continue
    n="${d##*/pr-}"
    grep -qx "$n" <<< "$OPEN" || rm -rf "$d"
  done
  rm -rf "$W/pr-$PR"; mkdir -p "$W/pr-$PR/$RUN"
  cp "$D"/img/*.jpg "$W/pr-$PR/$RUN/"
  printf '# Görsel fark\n\nBekçinin PR yorumlarındaki resimler (scripts/bekci-yorum.sh). Kendiliğinden yönetilir: yalnızca açık PRların resimleri tutulur, dal her seferinde yeniden yazılır. Elle değiştirme.\n' > "$W/README.md"
  git -C "$W" checkout -q --orphan yeni
  git -C "$W" add -A
  git -C "$W" -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -q -m "Görsel fark: PR #${PR}"
  # GitHub arada bir geçici hata verip gönderimi reddediyor: üç kez dene
  for i in 1 2 3; do git -C "$W" push -q -f origin HEAD:refs/heads/gorsel-fark && break; [ "$i" = 3 ] && exit 1; sleep $((i * 5)); done
  sed -i "s#{{IMG}}#https://raw.githubusercontent.com/${REPO}/gorsel-fark/pr-${PR}/${RUN}#g" "$BODY"
  rm -rf "$W"
fi

CID="$(gh api "repos/${REPO}/issues/${PR}/comments?per_page=100" --jq '[.[] | select(.body | startswith("<!-- garage-bekci -->"))][0].id // empty')"
if [ -n "$CID" ]; then
  gh api -X PATCH "repos/${REPO}/issues/comments/${CID}" -F body=@"$BODY" > /dev/null
  echo "✓ bekçi yorumu güncellendi"
else
  gh api "repos/${REPO}/issues/${PR}/comments" -F body=@"$BODY" > /dev/null
  echo "✓ bekçi yorumu yazıldı"
fi
