#!/usr/bin/env bash
# Run once on the server, before the first deployment. Creates the network, the volumes and new random
# secrets for docker-compose.dokploy.yml. It never prints them, and does nothing if they already exist.
set -euo pipefail
app=startup-template
docker network inspect "$app" >/dev/null 2>&1 || docker network create --driver overlay --attachable "$app" >/dev/null
docker volume create "$app-db" >/dev/null
docker volume create "$app-mongo-secrets" >/dev/null
docker volume create "$app-api-secrets" >/dev/null
docker volume create "$app-uploads" >/dev/null
chown 1000:1000 "$(docker volume inspect -f '{{.Mountpoint}}' "$app-uploads")"
mongo=$(docker volume inspect -f '{{.Mountpoint}}' "$app-mongo-secrets")
api=$(docker volume inspect -f '{{.Mountpoint}}' "$app-api-secrets")
if [[ -s $api/api.env ]]; then echo 'Secrets already exist'; exit 0; fi

umask 077
password=$(openssl rand -hex 32)
openssl rand -hex 32 | tr -d '\n' >"$mongo/root-password"
# Mongo runs this file once, when it creates an empty database. The API user only reaches its own database.
cat >"$mongo/app-user.js" <<JS
db.getSiblingDB('startup_template').createUser({ user: 'app', pwd: '$password', roles: [{ role: 'readWrite', db: 'startup_template' }] });
JS
cat >"$api/api.env" <<ENV
MONGODB_URI=mongodb://app:$password@mongo:27017/startup_template
JWT_SECRET=$(openssl rand -hex 32)
ENV
unset password
chown -R 999:999 "$mongo"
chown -R 1000:1000 "$api"
echo 'Network, volumes and secrets created'
