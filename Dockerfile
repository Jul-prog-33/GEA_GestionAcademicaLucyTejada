FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci
COPY api/ api/
COPY web/ web/
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV TZ=America/Bogota
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
CMD ["node", "api/src/server.js"]
