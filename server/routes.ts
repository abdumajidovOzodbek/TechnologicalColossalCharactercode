import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { spawn, ChildProcess } from "child_process";

let ffmpegProcess: ChildProcess | null = null;
let wsClients: Set<WebSocket> = new Set();

function broadcast(data: object) {
  const msg = JSON.stringify(data);
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

function getStreamStatus(): "idle" | "connecting" | "live" | "error" | "stopped" {
  if (!ffmpegProcess) return "idle";
  if (ffmpegProcess.exitCode !== null) return "stopped";
  return "live";
}

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {

  // ── WebSocket server ──────────────────────────────────────────────────────
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  wss.on("connection", (ws) => {
    wsClients.add(ws);
    ws.send(JSON.stringify({ type: "status", status: getStreamStatus() }));
    ws.on("close", () => wsClients.delete(ws));
  });

  // ── POST /api/stream/start ────────────────────────────────────────────────
  app.post("/api/stream/start", (req: Request, res: Response) => {
    const { m3u8Url, rtmpUrl, streamKey, videoCodec, audioBitrate, videoBitrate, resolution } = req.body as {
      m3u8Url: string;
      rtmpUrl: string;
      streamKey: string;
      videoCodec?: string;
      audioBitrate?: string;
      videoBitrate?: string;
      resolution?: string;
    };

    if (!m3u8Url || !rtmpUrl || !streamKey) {
      res.status(400).json({ error: "m3u8Url, rtmpUrl, and streamKey are required" });
      return;
    }

    if (ffmpegProcess) {
      res.status(409).json({ error: "A stream is already running. Stop it first." });
      return;
    }

    const destination = rtmpUrl.endsWith("/")
      ? `${rtmpUrl}${streamKey}`
      : `${rtmpUrl}/${streamKey}`;

    const vcodec = videoCodec || "libx264";
    const vbitrate = videoBitrate || "3000k";
    const abitrate = audioBitrate || "128k";

    // Build FFmpeg args
    const args: string[] = [
      "-re",                          // read at native frame rate (important for live streams)
      "-i", m3u8Url,                  // input M3U8 source
      "-c:v", vcodec,                 // video codec
      "-preset", "veryfast",          // encoding speed
      "-maxrate", vbitrate,
      "-bufsize", `${parseInt(vbitrate) * 2}k`,
      "-pix_fmt", "yuv420p",          // YouTube requires yuv420p
      "-g", "60",                     // keyframe interval (2s at 30fps)
      "-c:a", "aac",                  // audio codec
      "-b:a", abitrate,
      "-ar", "44100",                 // audio sample rate
      "-f", "flv",                    // output format for RTMP
      destination,
    ];

    if (resolution && resolution !== "source") {
      // FFmpeg scale filter uses "width:height" with colons, not "WxH"
      // e.g. "1920x1080" → "scale=1920:1080"
      const scaleStr = resolution.replace("x", ":");
      args.splice(args.indexOf("-c:v"), 0, "-vf", `scale=${scaleStr}`);
    }

    console.log("[ffmpeg] Starting:", "ffmpeg", args.join(" "));

    broadcast({ type: "log", level: "info", message: `Starting FFmpeg stream to: ${destination}` });
    broadcast({ type: "log", level: "info", message: `Command: ffmpeg ${args.join(" ")}` });
    broadcast({ type: "status", status: "connecting" });

    ffmpegProcess = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });

    ffmpegProcess.stdout?.on("data", (data: Buffer) => {
      const text = data.toString().trim();
      if (text) broadcast({ type: "log", level: "info", message: text });
    });

    ffmpegProcess.stderr?.on("data", (data: Buffer) => {
      const text = data.toString().trim();
      if (text) {
        // FFmpeg writes progress to stderr — detect key events
        const level = text.toLowerCase().includes("error") ? "error" :
                      text.toLowerCase().includes("warning") ? "warn" : "info";
        broadcast({ type: "log", level, message: text });

        // Detect when encoding starts
        if (text.includes("frame=") || text.includes("fps=")) {
          broadcast({ type: "status", status: "live" });
        }
      }
    });

    ffmpegProcess.on("exit", (code, signal) => {
      console.log(`[ffmpeg] Exited with code=${code} signal=${signal}`);
      broadcast({ type: "log", level: code === 0 ? "info" : "error", message: `FFmpeg exited (code=${code}, signal=${signal})` });
      broadcast({ type: "status", status: code === 0 ? "stopped" : "error" });
      ffmpegProcess = null;
    });

    ffmpegProcess.on("error", (err) => {
      broadcast({ type: "log", level: "error", message: `FFmpeg error: ${err.message}` });
      broadcast({ type: "status", status: "error" });
      ffmpegProcess = null;
    });

    res.json({ ok: true, pid: ffmpegProcess?.pid, destination });
  });

  // ── POST /api/stream/stop ─────────────────────────────────────────────────
  app.post("/api/stream/stop", (_req: Request, res: Response) => {
    if (!ffmpegProcess) {
      res.status(404).json({ error: "No stream is running" });
      return;
    }

    broadcast({ type: "log", level: "warn", message: "Stream stopped by user." });
    ffmpegProcess.kill("SIGTERM");
    setTimeout(() => {
      if (ffmpegProcess) {
        ffmpegProcess.kill("SIGKILL");
        ffmpegProcess = null;
      }
    }, 3000);

    res.json({ ok: true });
  });

  // ── GET /api/stream/status ────────────────────────────────────────────────
  app.get("/api/stream/status", (_req: Request, res: Response) => {
    res.json({
      status: getStreamStatus(),
      pid: ffmpegProcess?.pid ?? null,
    });
  });

  return httpServer;
}
