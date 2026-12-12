FROM golang:1.25-alpine AS builder

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /mashelley-server ./cmd/server

FROM gcr.io/distroless/static-debian12:nonroot

COPY --from=builder /mashelley-server /mashelley-server

ENV PORT=8080
ENV DB_PATH=/data/mashelley.db

EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/mashelley-server"]
