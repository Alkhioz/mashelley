# Stage 1: Build React + Vite production bundle (dist/)
FROM --platform=$BUILDPLATFORM node:22-alpine AS ui-builder

WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY . .
RUN npm run build

# Stage 2: Build static file + /api reverse proxy Go binary
FROM golang:1.25-alpine AS server-builder

WORKDIR /src
COPY server/go.mod ./
COPY server/main.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /static-server .

# Stage 3: Minimal scratch image containing ONLY the static server and dist/
FROM scratch

COPY --from=server-builder /static-server /static-server
COPY --from=ui-builder /app/dist /dist

ENV PORT=8080
ENV DIST_DIR=/dist
ENV BACKEND_URL=http://backend:8080

EXPOSE 8080
ENTRYPOINT ["/static-server"]
