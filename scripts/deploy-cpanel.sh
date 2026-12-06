#!/usr/bin/env bash
set -euo pipefail

source_dir=$(cd -- "$(dirname -- "$0")/.." && pwd)
public_dir="$HOME/public_html"
backup_dir="$HOME/repositories/altar-backups"
pages=(casas-de-vida comparte cree libreria nuestro-legado pastores viajes-misioneros yoelijolapureza)

if [[ ! -d "$public_dir" || -L "$public_dir" || ! -f "$public_dir/index.html" ]] ||
   ! grep -qF 'ALTAR — Comunidad Cristiana' "$public_dir/index.html"; then
  echo 'El destino no contiene la portada de ALTAR.' >&2
  exit 1
fi

paths=(assets)
for page in "${pages[@]}"; do
  paths+=("$page/index.html" "$page.html")
done
paths+=(index.html)

existing=()
for path in "${paths[@]}"; do
  if [[ ! -e "$source_dir/$path" ]]; then
    echo "Falta en el repositorio: $path" >&2
    exit 1
  fi
  if [[ -e "$public_dir/$path" ]]; then
    existing+=("$path")
  fi
done

umask 077
mkdir -p -- "$backup_dir"
backup=$(mktemp "$backup_dir/landing-$(date -u +%Y%m%d-%H%M%S)-XXXXXX.tar.gz")
tar -czf "$backup" -C "$public_dir" -- "${existing[@]}"

umask 022
mkdir -p -- "$public_dir/assets"
cp -R -- "$source_dir/assets/." "$public_dir/assets/"
for path in "${paths[@]:1}"; do
  destination="$public_dir/$path"
  mkdir -p -- "$(dirname -- "$destination")"
  temporary=$(mktemp "${destination}.XXXXXX")
  install -m 0644 -- "$source_dir/$path" "$temporary"
  mv -f -- "$temporary" "$destination"
done

echo "ALTAR publicado. Respaldo: $(basename -- "$backup")"
