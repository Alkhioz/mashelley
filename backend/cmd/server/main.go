package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"mashelley/backend/internal/api"
	"mashelley/backend/internal/auth"
	"mashelley/backend/internal/config"
	"mashelley/backend/internal/db"
	"mashelley/backend/internal/llm"
	"mashelley/backend/internal/store"
	"mashelley/backend/internal/usage"
)

func main() {
	cfg := config.Load()

	conn, err := db.Open(cfg.DBPath)
	if err != nil {
		log.Fatalf("open database: %v", err)
	}
	defer conn.Close()

	st := store.New(conn)
	if err := st.BootstrapAdmin(cfg); err != nil {
		log.Fatalf("bootstrap admin: %v", err)
	}

	sm := auth.NewSessionManager(conn, cfg.CookieSecure, cfg.SessionTTLHours)
	usageTracker, err := usage.NewTrackerWithFile(cfg.UsageStorePath)
	if err != nil {
		log.Printf("warning: failed to load usage keystore %q: %v (starting empty)", cfg.UsageStorePath, err)
		usageTracker = usage.NewTracker()
	}
	llmClient := llm.NewClient(cfg)
	pipeline := llm.NewPipeline(llmClient, st)
	srv := api.NewServer(cfg, st, sm, pipeline, usageTracker)

	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("Mashelley backend listening on :%s (db=%s)", cfg.Port, cfg.DBPath)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(ctx)
}
