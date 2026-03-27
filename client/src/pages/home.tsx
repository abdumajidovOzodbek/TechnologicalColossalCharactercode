import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  Play,
  Square,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Terminal,
  Key,
  Link2,
  Tv2,
  Settings2,
  ChevronDown,
  ChevronUp,
  Trash2,
  Copy,
  Youtube,
  Zap,
  Wifi,
} from "lucide-react";

type StreamStatus = "idle" | "connecting" | "live" | "error" | "stopped";

interface LogLine {
  id: number;
  level: "info" | "warn" | "error";
  message: string;
  time: string;
}

const YOUTUBE_RTMP = "rtmp://a.rtmp.youtube.com/live2";
const YOUTUBE_RTMPS = "rtmps://a.rtmps.youtube.com/live2";

let logCounter = 0;

export default function Home() {
  const [m3u8Url, setM3u8Url] = useState("");
  const [rtmpUrl, setRtmpUrl] = useState(YOUTUBE_RTMP);
  const [streamKey, setStreamKey] = useState("");
  const [videoBitrate, setVideoBitrate] = useState("3000k");
  const [audioBitrate, setAudioBitrate] = useState("128k");
  const [resolution, setResolution] = useState("source");
  const [status, setStatus] = useState<StreamStatus>("idle");
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [keyVisible, setKeyVisible] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isStopping, setIsStopping] = useState(false);

  const logsEndRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const { toast } = useToast();

  const addLog = useCallback((level: LogLine["level"], message: string) => {
    setLogs((prev) => [
      ...prev.slice(-500),
      { id: logCounter++, level, message, time: new Date().toLocaleTimeString() },
    ]);
  }, []);

  useEffect(() => {
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "status") {
          setStatus(data.status);
          if (data.status !== "connecting") setIsStarting(false);
          if (data.status === "stopped" || data.status === "error" || data.status === "idle") {
            setIsStopping(false);
          }
        }
        if (data.type === "log") {
          addLog(data.level || "info", data.message);
        }
      } catch {}
    };

    fetch("/api/stream/status")
      .then((r) => r.json())
      .then((d) => setStatus(d.status))
      .catch(() => {});

    return () => ws.close();
  }, [addLog]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleStart = async () => {
    if (!m3u8Url.trim()) {
      toast({ title: "M3U8 URL is required", variant: "destructive" });
      return;
    }
    if (!streamKey.trim()) {
      toast({ title: "YouTube stream key is required", variant: "destructive" });
      return;
    }
    setIsStarting(true);
    setLogs([]);
    try {
      await apiRequest("POST", "/api/stream/start", {
        m3u8Url: m3u8Url.trim(),
        rtmpUrl: rtmpUrl.trim(),
        streamKey: streamKey.trim(),
        videoBitrate,
        audioBitrate,
        resolution,
      });
      addLog("info", "Stream start request sent…");
    } catch (err: any) {
      addLog("error", `Failed to start: ${err.message}`);
      setIsStarting(false);
      toast({ title: "Failed to start stream", description: err.message, variant: "destructive" });
    }
  };

  const handleStop = async () => {
    setIsStopping(true);
    try {
      await apiRequest("POST", "/api/stream/stop", {});
      addLog("warn", "Stop signal sent to FFmpeg.");
    } catch (err: any) {
      addLog("error", `Failed to stop: ${err.message}`);
      setIsStopping(false);
      toast({ title: "Failed to stop stream", description: err.message, variant: "destructive" });
    }
  };

  const isRunning = status === "live" || status === "connecting";

  const statusColors: Record<StreamStatus, string> = {
    idle:       "bg-muted text-muted-foreground border-border",
    connecting: "bg-yellow-500/10 text-yellow-500 border-yellow-500/30",
    live:       "bg-green-500/10 text-green-500 border-green-500/30",
    error:      "bg-destructive/10 text-destructive border-destructive/30",
    stopped:    "bg-muted text-muted-foreground border-border",
  };

  const statusIcons: Record<StreamStatus, React.ReactNode> = {
    idle:       <Wifi className="w-3.5 h-3.5" />,
    connecting: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    live:       <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse inline-block" />,
    error:      <AlertCircle className="w-3.5 h-3.5" />,
    stopped:    <CheckCircle2 className="w-3.5 h-3.5" />,
  };

  const statusLabel: Record<StreamStatus, string> = {
    idle: "Idle", connecting: "Connecting…", live: "Live", error: "Error", stopped: "Stopped",
  };

  return (
    <div className="min-h-screen bg-background text-foreground">

      {/* ── Sticky header + control bar ─────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-md">
        {/* Title row */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-red-600 flex items-center justify-center">
              <Youtube className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-sm">M3U8 → YouTube Live</span>
          </div>
          <Badge
            data-testid="badge-status"
            className={`text-xs gap-1.5 border ${statusColors[status]}`}
          >
            {statusIcons[status]}
            {statusLabel[status]}
          </Badge>
        </div>

        {/* Control bar — always visible */}
        <div className="border-t border-border bg-card/50">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3">
            <Button
              data-testid="button-start-stream"
              onClick={handleStart}
              disabled={isRunning || isStarting || !m3u8Url.trim() || !streamKey.trim()}
              size="sm"
              className="gap-2 min-w-[120px]"
            >
              {isStarting
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Starting…</>
                : <><Play className="w-3.5 h-3.5" /> Start Stream</>
              }
            </Button>

            <Button
              data-testid="button-stop-stream"
              onClick={handleStop}
              disabled={!isRunning || isStopping}
              size="sm"
              variant="destructive"
              className="gap-2 min-w-[120px]"
            >
              {isStopping
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Stopping…</>
                : <><Square className="w-3.5 h-3.5" /> Stop Stream</>
              }
            </Button>

            {isRunning && (
              <span className="text-xs text-muted-foreground flex items-center gap-1.5 ml-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse inline-block" />
                Stream is active
              </span>
            )}

            <div className="ml-auto text-xs text-muted-foreground hidden sm:block">
              {m3u8Url ? (
                <span className="font-mono truncate max-w-[200px] inline-block align-middle">{m3u8Url.replace(/https?:\/\//, "")}</span>
              ) : (
                "No source configured"
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ── Main content ─────────────────────────────────────────── */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5">

        {/* Flow indicator */}
        <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Zap className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="font-medium text-foreground">How it works:</span>
          <span className="px-2 py-0.5 rounded bg-background border border-border font-mono">M3U8 URL</span>
          <span>→</span>
          <span className="px-2 py-0.5 rounded bg-background border border-border">FFmpeg</span>
          <span>→</span>
          <span className="px-2 py-0.5 rounded bg-red-600/10 border border-red-600/20 text-red-500">YouTube RTMP</span>
          <span>→</span>
          <span className="px-2 py-0.5 rounded bg-green-600/10 border border-green-600/20 text-green-500">YouTube Live</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">

          {/* ── Left column: config ──────────────────────────── */}
          <div className="lg:col-span-2 space-y-4">

            {/* Input source */}
            <Card className="border-card-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-primary" />
                  Input Source
                </CardTitle>
                <CardDescription className="text-xs">HLS/M3U8 stream URL to read from</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-1.5">
                  <Label htmlFor="m3u8" className="text-xs">M3U8 URL</Label>
                  <Input
                    id="m3u8"
                    data-testid="input-m3u8-url"
                    type="url"
                    placeholder="https://example.com/live/stream.m3u8"
                    value={m3u8Url}
                    onChange={(e) => setM3u8Url(e.target.value)}
                    className="font-mono text-xs"
                    disabled={isRunning}
                  />
                </div>
              </CardContent>
            </Card>

            {/* YouTube destination */}
            <Card className="border-card-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Youtube className="w-4 h-4 text-red-500" />
                  YouTube Destination
                </CardTitle>
                <CardDescription className="text-xs">RTMP endpoint and stream key from YouTube Studio</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">RTMP Server</Label>
                  <Select value={rtmpUrl} onValueChange={setRtmpUrl} disabled={isRunning}>
                    <SelectTrigger data-testid="select-rtmp-url" className="text-xs font-mono">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={YOUTUBE_RTMP}>
                        <span className="font-mono text-xs">rtmp://a.rtmp.youtube.com/live2</span>
                      </SelectItem>
                      <SelectItem value={YOUTUBE_RTMPS}>
                        <span className="font-mono text-xs">rtmps://a.rtmps.youtube.com/live2</span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="streamkey" className="text-xs">Stream Key</Label>
                  <div className="relative">
                    <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                    <Input
                      id="streamkey"
                      data-testid="input-stream-key"
                      type={keyVisible ? "text" : "password"}
                      placeholder="xxxx-xxxx-xxxx-xxxx-xxxx"
                      value={streamKey}
                      onChange={(e) => setStreamKey(e.target.value)}
                      className="pl-9 pr-9 font-mono text-xs"
                      disabled={isRunning}
                    />
                    <button
                      type="button"
                      onClick={() => setKeyVisible(!keyVisible)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      tabIndex={-1}
                      data-testid="button-toggle-key-visibility"
                    >
                      <Tv2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">YouTube Studio → Go Live → Stream tab</p>
                </div>

                {streamKey && (
                  <div className="rounded-md bg-muted px-3 py-2 space-y-0.5">
                    <p className="text-xs text-muted-foreground">Destination:</p>
                    <p className="text-xs font-mono text-foreground break-all">
                      {rtmpUrl}/{keyVisible ? streamKey : "••••••••••••"}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Advanced / FFmpeg settings */}
            <Card className="border-card-border">
              <button
                type="button"
                className="w-full text-left"
                onClick={() => setShowAdvanced(!showAdvanced)}
                data-testid="button-toggle-advanced"
              >
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Settings2 className="w-4 h-4 text-muted-foreground" />
                    FFmpeg Settings
                    <span className="ml-auto text-muted-foreground">
                      {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </CardTitle>
                </CardHeader>
              </button>

              {showAdvanced && (
                <CardContent className="space-y-3 pt-0">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Video Bitrate</Label>
                    <Select value={videoBitrate} onValueChange={setVideoBitrate} disabled={isRunning}>
                      <SelectTrigger data-testid="select-video-bitrate" className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1500k">1500 kbps (480p)</SelectItem>
                        <SelectItem value="3000k">3000 kbps (720p) — Default</SelectItem>
                        <SelectItem value="4500k">4500 kbps (1080p)</SelectItem>
                        <SelectItem value="6000k">6000 kbps (1080p High)</SelectItem>
                        <SelectItem value="8000k">8000 kbps (4K)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Audio Bitrate</Label>
                    <Select value={audioBitrate} onValueChange={setAudioBitrate} disabled={isRunning}>
                      <SelectTrigger data-testid="select-audio-bitrate" className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="96k">96 kbps</SelectItem>
                        <SelectItem value="128k">128 kbps — Default</SelectItem>
                        <SelectItem value="192k">192 kbps</SelectItem>
                        <SelectItem value="320k">320 kbps</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Output Resolution</Label>
                    <Select value={resolution} onValueChange={setResolution} disabled={isRunning}>
                      <SelectTrigger data-testid="select-resolution" className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="source">Source (no rescale)</SelectItem>
                        <SelectItem value="1920x1080">1920×1080 (1080p)</SelectItem>
                        <SelectItem value="1280x720">1280×720 (720p)</SelectItem>
                        <SelectItem value="854x480">854×480 (480p)</SelectItem>
                        <SelectItem value="640x360">640×360 (360p)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Separator />

                  <div className="rounded-md bg-muted px-3 py-2">
                    <p className="text-xs text-muted-foreground font-medium mb-1">FFmpeg command:</p>
                    <code className="text-xs font-mono text-foreground break-all leading-relaxed">
                      ffmpeg -re -i &lt;m3u8&gt;{resolution !== "source" ? ` -vf scale=${resolution.replace("x", ":")}` : ""} -c:v libx264 -preset veryfast -maxrate {videoBitrate} -c:a aac -b:a {audioBitrate} -f flv &lt;rtmp&gt;
                    </code>
                  </div>
                </CardContent>
              )}
            </Card>
          </div>

          {/* ── Right column: logs ───────────────────────────── */}
          <div className="lg:col-span-3">
            <Card className="border-card-border flex flex-col" style={{ minHeight: "500px" }}>
              <CardHeader className="pb-2 flex-none">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-muted-foreground" />
                    FFmpeg Output
                    {logs.length > 0 && (
                      <Badge variant="secondary" className="text-xs">{logs.length}</Badge>
                    )}
                  </CardTitle>
                  <div className="flex items-center gap-1">
                    <Button
                      data-testid="button-copy-logs"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={() => {
                        navigator.clipboard.writeText(logs.map((l) => `[${l.time}] ${l.message}`).join("\n"));
                        toast({ title: "Logs copied" });
                      }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      data-testid="button-clear-logs"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={() => setLogs([])}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="flex-1 flex flex-col p-0 overflow-hidden">
                <div
                  data-testid="log-output"
                  className="flex-1 overflow-y-auto rounded-b-lg p-4 font-mono text-xs leading-relaxed"
                  style={{
                    background: "hsl(222 28% 5%)",
                    minHeight: "420px",
                  }}
                >
                  {logs.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center gap-3 text-muted-foreground py-16">
                      <Terminal className="w-8 h-8 opacity-25" />
                      <div className="text-center">
                        <p className="text-sm">FFmpeg output will appear here</p>
                        <p className="text-xs opacity-50 mt-1">Press Start Stream to begin</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      {logs.map((log) => (
                        <div
                          key={log.id}
                          data-testid={`log-line-${log.level}`}
                          className={`flex gap-2 py-0.5 ${
                            log.level === "error" ? "text-red-400"
                            : log.level === "warn" ? "text-yellow-400"
                            : "text-slate-300"
                          }`}
                        >
                          <span className="text-slate-600 shrink-0 tabular-nums select-none">{log.time}</span>
                          <span className="break-all">{log.message}</span>
                        </div>
                      ))}
                      <div ref={logsEndRef} />
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Quick guide */}
        <Card className="border-card-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Quick Setup Guide</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              {[
                {
                  step: "1",
                  title: "Get your stream key",
                  desc: "YouTube Studio → Go Live → Stream tab. Copy the stream key.",
                },
                {
                  step: "2",
                  title: "Provide M3U8 source",
                  desc: "Any HLS stream URL. Use yt-dlp -g <url> to extract from an existing stream.",
                },
                {
                  step: "3",
                  title: "Start & Stop",
                  desc: "Use the Start / Stop buttons at the top of the page — always visible no matter where you scroll.",
                },
              ].map((item) => (
                <div key={item.step} className="flex gap-3">
                  <div className="w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {item.step}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground mt-1">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
