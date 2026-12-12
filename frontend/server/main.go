package main

import (
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func main() {
	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	distDir := strings.TrimSpace(os.Getenv("DIST_DIR"))
	if distDir == "" {
		distDir = "/dist"
	}
	backendURL := strings.TrimSpace(os.Getenv("BACKEND_URL"))
	if backendURL == "" {
		backendURL = "http://backend:8080"
	}

	target, err := url.Parse(backendURL)
	if err != nil {
		log.Fatalf("invalid BACKEND_URL %q: %v", backendURL, err)
	}
	proxyTimeout := 600 * time.Second
	if v := strings.TrimSpace(os.Getenv("PROXY_TIMEOUT_SECONDS")); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed > 0 {
			proxyTimeout = time.Duration(parsed) * time.Second
		}
	}
	proxy := httputil.NewSingleHostReverseProxy(target)
	if baseTransport, ok := http.DefaultTransport.(*http.Transport); ok {
		tr := baseTransport.Clone()
		tr.ResponseHeaderTimeout = proxyTimeout
		tr.IdleConnTimeout = 90 * time.Second
		proxy.Transport = tr
	} else {
		proxy.Transport = &http.Transport{
			ResponseHeaderTimeout: proxyTimeout,
			IdleConnTimeout:       90 * time.Second,
		}
	}

	fileServer := http.FileServer(http.Dir(distDir))
	indexPath := filepath.Join(distDir, "index.html")

	mux := http.NewServeMux()
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		proxy.ServeHTTP(w, r)
	})

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		cleanPath := path.Clean("/" + r.URL.Path)
		fullPath := filepath.Join(distDir, strings.TrimPrefix(cleanPath, "/"))

		if info, err := os.Stat(fullPath); err == nil && !info.IsDir() {
			if strings.HasPrefix(cleanPath, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			fileServer.ServeHTTP(w, r)
			return
		}
		http.ServeFile(w, r, indexPath)
	})

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("Mashelley UI server listening on :%s (dist=%s, backend=%s)", port, distDir, backendURL)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server error: %v", err)
	}
}
