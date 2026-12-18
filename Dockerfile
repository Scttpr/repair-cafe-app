FROM node:22-alpine AS base

# --- Dependencies (production uniquement) ---
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# --- Build ---
FROM base AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
RUN npm run build

# --- Tools : migrations, seed, import (tâches one-shot d'exploitation) ---
# Image complète (devDependencies incluses : drizzle-kit, tsx) utilisée par
# le service `migrate` de docker-compose et les commandes d'exploitation
# (db:seed, db:import). L'image de production, allégée, ne les contient pas.
FROM base AS tools
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
CMD ["npm", "run", "db:migrate"]

# --- Development (hot reload) ---
FROM base AS dev
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# --- Production ---
FROM base AS production
WORKDIR /app
ENV NODE_ENV=production

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/package.json ./package.json

# Exécution en utilisateur non privilégiée (uid 1000, fourni par l'image node).
USER node

EXPOSE 3000

CMD ["node", "build"]
