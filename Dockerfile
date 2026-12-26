# =============================================================================
# Asistente Base — imagen de ejecución (ADR-0004)
#
# Etapa 1 (cliente): dependencias COMPLETAS — `tsc -b` necesita los
#   devDependencies — y build de dist/ con Vite.
# Etapa 2 (runtime): solo dependencias de producción + dist + src +
#   server.ts. El servidor NO se compila: Node >= 22.18 ejecuta el
#   TypeScript nativamente (type stripping).
#
# Uso:  docker compose up --build     →  http://localhost:8080
# =============================================================================

FROM node:24-alpine AS cliente
RUN npm install -g pnpm@12
WORKDIR /app
# pnpm-workspace.yaml lleva allowBuilds: sin él, el install falla con
# ERR_PNPM_IGNORED_BUILDS (strictDepBuilds activo por defecto).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN npm install -g pnpm@12
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod
COPY --from=cliente /app/dist ./dist
COPY src ./src
COPY server.ts ./
EXPOSE 8080
USER node
CMD ["node", "server.ts"]
