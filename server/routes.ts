import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import axios from "axios";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  /**
   * GET /api/proxy?url=<encoded-m3u8-url>
   *
   * Proxies M3U8 playlists and TS segments to work around CORS restrictions.
   * The client sends the stream URL; this endpoint fetches it server-side
   * and rewrites relative .m3u8 segment URLs to go through the same proxy.
   */
  app.get("/api/proxy", async (req: Request, res: Response) => {
    const targetUrl = req.query.url as string;

    if (!targetUrl) {
      res.status(400).json({ error: "Missing ?url= parameter" });
      return;
    }

    let decodedUrl: string;
    try {
      decodedUrl = decodeURIComponent(targetUrl);
    } catch {
      res.status(400).json({ error: "Invalid URL encoding" });
      return;
    }

    try {
      const upstream = await axios.get(decodedUrl, {
        responseType: "arraybuffer",
        timeout: 15000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
          Accept: "*/*",
          "Accept-Language": "en-US,en;q=0.9",
          Referer: new URL(decodedUrl).origin,
          Origin: new URL(decodedUrl).origin,
        },
        validateStatus: () => true,
      });

      const contentType =
        upstream.headers["content-type"] || "application/octet-stream";

      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,OPTIONS");
      res.setHeader("Cache-Control", "no-cache");

      const isM3u8 =
        contentType.includes("mpegurl") ||
        contentType.includes("x-mpegurl") ||
        decodedUrl.endsWith(".m3u8") ||
        decodedUrl.includes(".m3u8");

      if (isM3u8) {
        res.setHeader("Content-Type", "application/vnd.apple.mpegurl");

        const text = Buffer.from(upstream.data).toString("utf-8");
        const baseUrl = decodedUrl.substring(0, decodedUrl.lastIndexOf("/") + 1);

        const rewritten = text
          .split("\n")
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith("#")) return line;

            let absoluteUrl: string;
            if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
              absoluteUrl = trimmed;
            } else if (trimmed.startsWith("/")) {
              const parsed = new URL(decodedUrl);
              absoluteUrl = `${parsed.protocol}//${parsed.host}${trimmed}`;
            } else {
              absoluteUrl = baseUrl + trimmed;
            }

            return `/api/proxy?url=${encodeURIComponent(absoluteUrl)}`;
          })
          .join("\n");

        res.status(upstream.status).send(rewritten);
      } else {
        res.setHeader("Content-Type", contentType);
        if (upstream.headers["content-length"]) {
          res.setHeader("Content-Length", upstream.headers["content-length"]);
        }
        res.status(upstream.status).send(Buffer.from(upstream.data));
      }
    } catch (err: any) {
      console.error("[proxy] Error fetching:", decodedUrl, err.message);
      res.status(502).json({
        error: "Failed to fetch stream",
        details: err.message,
      });
    }
  });

  /**
   * OPTIONS /api/proxy  — preflight for CORS
   */
  app.options("/api/proxy", (_req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.sendStatus(204);
  });

  return httpServer;
}
