import { useState, useRef, useEffect, useCallback } from "react";
import Hls from "hls.js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Radio,
  AlertCircle,
  Loader2,
  Link,
  ChevronRight,
  Tv,
  Wifi,
  Clock,
  X,
  RotateCcw,
} from "lucide-react";

interface StreamHistory {
  url: string;
  label: string;
  addedAt: string;
}

const SAMPLE_STREAMS = [
  {
    label: "Big Buck Bunny (HLS Demo)",
    url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
  },
  {
    label: "Apple WWDC Keynote (Sample)",
    url: "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8",
  },
  {
    label: "Tears of Steel (Mux Test)",
    url: "https://stream.mux.com/v69RSHhFelSm4701snP22dYz2jICy4E4S.m3u8",
  },
];

function formatTime(seconds: number): string {
  if (!isFinite(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function Home() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [urlInput, setUrlInput] = useState("");
  const [activeUrl, setActiveUrl] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showControls, setShowControls] = useState(true);
  const [isLive, setIsLive] = useState(false);
  const [hlsLevel, setHlsLevel] = useState(-1);
  const [levels, setLevels] = useState<{ height: number; bitrate: number }[]>([]);
  const [streamHistory, setStreamHistory] = useState<StreamHistory[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("streamHistory") || "[]");
    } catch {
      return [];
    }
  });
  const [showHistory, setShowHistory] = useState(false);
  const [quality, setQuality] = useState<string>("Auto");
  const [buffered, setBuffered] = useState(0);

  const { toast } = useToast();

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.src = "";
      videoRef.current.load();
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setIsLive(false);
    setLevels([]);
    setBuffered(0);
  }, []);

  const loadStream = useCallback((url: string) => {
    if (!url.trim()) {
      toast({ title: "Please enter an M3U8 URL", variant: "destructive" });
      return;
    }
    if (!url.includes(".m3u8") && !url.includes("m3u8")) {
      toast({ title: "URL should be an M3U8 playlist link", variant: "destructive" });
      return;
    }

    destroyHls();
    setError(null);
    setIsLoading(true);
    setActiveUrl(url);

    const video = videoRef.current;
    if (!video) return;

    const proxyUrl = `/api/proxy?url=${encodeURIComponent(url)}`;

    const tryDirect = () => {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          xhrSetup: (xhr) => {
            xhr.withCredentials = false;
          },
        });
        hlsRef.current = hls;

        hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
          setIsLoading(false);
          setLevels(data.levels.map((l) => ({ height: l.height, bitrate: l.bitrate })));
          const live = hls.currentLevel !== -1 && !isFinite(video.duration);
          setIsLive(live);
          video.play().then(() => setIsPlaying(true)).catch(() => {});
        });

        hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
          setHlsLevel(data.level);
        });

        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            setIsLoading(false);
            setError(`Stream error: ${data.type} — ${data.details}`);
          }
        });

        hls.loadSource(url);
        hls.attachMedia(video);

        addToHistory(url);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url;
        video.play().then(() => { setIsLoading(false); setIsPlaying(true); }).catch((e) => {
          setIsLoading(false);
          setError(`Cannot play stream: ${e.message}`);
        });
        addToHistory(url);
      } else {
        setIsLoading(false);
        setError("HLS is not supported in this browser.");
      }
    };

    tryDirect();
  }, [destroyHls, toast]);

  const addToHistory = (url: string) => {
    setStreamHistory((prev) => {
      const exists = prev.find((h) => h.url === url);
      if (exists) return prev;
      const newEntry: StreamHistory = {
        url,
        label: url.length > 60 ? url.slice(0, 57) + "..." : url,
        addedAt: new Date().toLocaleTimeString(),
      };
      const updated = [newEntry, ...prev].slice(0, 10);
      localStorage.setItem("streamHistory", JSON.stringify(updated));
      return updated;
    });
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlers = {
      timeupdate: () => {
        setCurrentTime(video.currentTime);
        if (video.buffered.length > 0) {
          setBuffered(video.buffered.end(video.buffered.length - 1));
        }
      },
      durationchange: () => {
        const d = video.duration;
        setDuration(isFinite(d) ? d : 0);
        setIsLive(!isFinite(d));
      },
      play: () => setIsPlaying(true),
      pause: () => setIsPlaying(false),
      ended: () => setIsPlaying(false),
      volumechange: () => {
        setIsMuted(video.muted);
        setVolume(video.volume);
      },
    };

    Object.entries(handlers).forEach(([e, fn]) => video.addEventListener(e, fn));
    return () => Object.entries(handlers).forEach(([e, fn]) => video.removeEventListener(e, fn));
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) { video.play(); } else { video.pause(); }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const v = parseFloat(e.target.value);
    video.volume = v;
    video.muted = v === 0;
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video || isLive) return;
    video.currentTime = parseFloat(e.target.value);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    if (isPlaying) {
      controlsTimerRef.current = setTimeout(() => setShowControls(false), 3000);
    }
  };

  const removeFromHistory = (url: string) => {
    setStreamHistory((prev) => {
      const updated = prev.filter((h) => h.url !== url);
      localStorage.setItem("streamHistory", JSON.stringify(updated));
      return updated;
    });
  };

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedProgress = duration > 0 ? (buffered / duration) * 100 : 0;

  const currentQualityLabel = () => {
    if (hlsLevel === -1 || levels.length === 0) return "Auto";
    const l = levels[hlsLevel];
    return l ? `${l.height}p` : "Auto";
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-md bg-primary flex items-center justify-center">
              <Tv className="w-4 h-4 text-primary-foreground" />
            </div>
            <span className="font-semibold text-base tracking-tight">StreamPlay</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs gap-1">
              <Wifi className="w-3 h-3" />
              HLS Player
            </Badge>
            {activeUrl && isPlaying && (
              <Badge className="text-xs gap-1 bg-green-500/15 text-green-500 border-green-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 stream-pulse inline-block" />
                Live
              </Badge>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* URL Input Section */}
        <Card className="border-card-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Radio className="w-5 h-5 text-primary" />
              Stream M3U8 URL
            </CardTitle>
            <CardDescription>
              Paste any HLS (.m3u8) playlist URL to start streaming. Works with YouTube live streams, IPTV, and more.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              <div className="flex-1 min-w-0 relative">
                <Link className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  data-testid="input-stream-url"
                  type="url"
                  placeholder="https://example.com/stream/playlist.m3u8"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") loadStream(urlInput); }}
                  className="pl-9 font-mono text-sm"
                />
              </div>
              <Button
                data-testid="button-load-stream"
                onClick={() => loadStream(urlInput)}
                disabled={isLoading}
                className="gap-2"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {isLoading ? "Loading..." : "Play Stream"}
              </Button>
              {activeUrl && (
                <Button
                  data-testid="button-stop-stream"
                  variant="outline"
                  onClick={destroyHls}
                  className="gap-1"
                >
                  <X className="w-4 h-4" />
                  Stop
                </Button>
              )}
            </div>

            {/* Sample streams */}
            <div className="mt-4 space-y-2">
              <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Sample Streams</p>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_STREAMS.map((s) => (
                  <button
                    key={s.url}
                    data-testid={`button-sample-${s.label.replace(/\s+/g, '-').toLowerCase()}`}
                    onClick={() => { setUrlInput(s.url); loadStream(s.url); }}
                    className="text-xs px-3 py-1.5 rounded-md border border-border bg-muted text-muted-foreground hover-elevate cursor-pointer transition-colors hover:text-foreground"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Video Player */}
        <div
          ref={containerRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => isPlaying && setShowControls(false)}
          className={`relative rounded-xl overflow-hidden bg-black border border-border ${activeUrl ? "video-glow" : ""} ${isFullscreen ? "rounded-none border-0" : ""}`}
          style={{ aspectRatio: "16/9" }}
          data-testid="video-player-container"
        >
          {/* Video */}
          <video
            ref={videoRef}
            data-testid="video-element"
            className="w-full h-full object-contain"
            playsInline
            onClick={togglePlay}
            style={{ background: "#000" }}
          />

          {/* Loading overlay */}
          {isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 gap-3">
              <Loader2 className="w-10 h-10 text-primary animate-spin" />
              <p className="text-sm text-muted-foreground">Loading stream...</p>
            </div>
          )}

          {/* Error overlay */}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 gap-3 p-6">
              <AlertCircle className="w-10 h-10 text-destructive" />
              <p className="text-sm text-center text-muted-foreground max-w-md">{error}</p>
              <Button size="sm" variant="outline" onClick={() => { setError(null); if (activeUrl) loadStream(activeUrl); }} className="gap-2">
                <RotateCcw className="w-3.5 h-3.5" />
                Retry
              </Button>
            </div>
          )}

          {/* Empty state */}
          {!activeUrl && !isLoading && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center">
                <Tv className="w-8 h-8 text-muted-foreground" />
              </div>
              <div className="text-center">
                <p className="text-foreground font-medium">No stream loaded</p>
                <p className="text-sm text-muted-foreground mt-1">Paste an M3U8 URL above and click Play</p>
              </div>
            </div>
          )}

          {/* Controls overlay */}
          {activeUrl && !isLoading && !error && (
            <div
              className={`absolute inset-0 flex flex-col justify-end transition-opacity duration-300 ${showControls || !isPlaying ? "opacity-100" : "opacity-0"}`}
              style={{ background: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0) 40%)" }}
            >
              {/* Top bar */}
              <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 pt-3 pb-8"
                style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0) 100%)" }}>
                {isLive ? (
                  <Badge className="text-xs gap-1.5 bg-red-600 text-white border-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-white stream-pulse inline-block" />
                    LIVE
                  </Badge>
                ) : (
                  <span className="text-xs text-white/70">{formatTime(currentTime)} / {formatTime(duration)}</span>
                )}
                {levels.length > 0 && (
                  <Badge variant="outline" className="text-xs border-white/20 text-white/80 bg-black/30">
                    {currentQualityLabel()}
                  </Badge>
                )}
              </div>

              {/* Bottom controls */}
              <div className="px-4 pb-3 space-y-2">
                {/* Progress bar */}
                {!isLive && duration > 0 && (
                  <div className="relative h-1.5 rounded-full bg-white/20 cursor-pointer group">
                    {/* Buffered */}
                    <div
                      className="absolute inset-y-0 left-0 bg-white/30 rounded-full"
                      style={{ width: `${bufferedProgress}%` }}
                    />
                    {/* Progress */}
                    <div
                      className="absolute inset-y-0 left-0 bg-primary rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                    <input
                      data-testid="input-seek"
                      type="range"
                      min={0}
                      max={duration}
                      step={0.1}
                      value={currentTime}
                      onChange={handleSeek}
                      className="absolute inset-0 w-full opacity-0 cursor-pointer h-full"
                    />
                  </div>
                )}

                {/* Buttons row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    {/* Play/Pause */}
                    <button
                      data-testid="button-play-pause"
                      onClick={togglePlay}
                      className="w-9 h-9 flex items-center justify-center rounded-md text-white hover:bg-white/10 transition-colors"
                    >
                      {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    </button>

                    {/* Volume */}
                    <button
                      data-testid="button-mute"
                      onClick={toggleMute}
                      className="w-9 h-9 flex items-center justify-center rounded-md text-white hover:bg-white/10 transition-colors"
                    >
                      {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>

                    <input
                      data-testid="input-volume"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={handleVolumeChange}
                      className="w-20 accent-primary cursor-pointer"
                    />

                    {!isLive && (
                      <span className="text-xs text-white/70 ml-1 tabular-nums">
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </span>
                    )}
                  </div>

                  {/* Right controls */}
                  <button
                    data-testid="button-fullscreen"
                    onClick={toggleFullscreen}
                    className="w-9 h-9 flex items-center justify-center rounded-md text-white hover:bg-white/10 transition-colors"
                  >
                    {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Stream info + History row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Stream Info */}
          <Card className="border-card-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground font-medium flex items-center gap-2">
                <Wifi className="w-4 h-4" />
                Stream Info
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {activeUrl ? (
                <>
                  <div className="flex items-start gap-2">
                    <span className="text-xs text-muted-foreground w-20 shrink-0 pt-0.5">URL</span>
                    <span className="text-xs font-mono text-foreground break-all line-clamp-2">{activeUrl}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-20 shrink-0">Status</span>
                    <Badge className={`text-xs ${isPlaying ? "bg-green-500/15 text-green-500 border-green-500/30" : "bg-muted text-muted-foreground"}`} data-testid="status-stream">
                      {isPlaying ? "Playing" : "Stopped"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-20 shrink-0">Type</span>
                    <Badge variant="outline" className="text-xs" data-testid="status-type">
                      {isLive ? "Live Stream" : "VOD"}
                    </Badge>
                  </div>
                  {levels.length > 0 && (
                    <div className="flex items-start gap-2">
                      <span className="text-xs text-muted-foreground w-20 shrink-0 pt-0.5">Quality</span>
                      <div className="flex flex-wrap gap-1">
                        {levels.map((l, i) => (
                          <Badge
                            key={i}
                            variant={i === hlsLevel ? "default" : "outline"}
                            className="text-xs cursor-pointer"
                            data-testid={`badge-quality-${l.height}p`}
                            onClick={() => { if (hlsRef.current) hlsRef.current.currentLevel = i; }}
                          >
                            {l.height}p
                          </Badge>
                        ))}
                        <Badge
                          variant={hlsLevel === -1 ? "default" : "outline"}
                          className="text-xs cursor-pointer"
                          onClick={() => { if (hlsRef.current) hlsRef.current.currentLevel = -1; }}
                        >
                          Auto
                        </Badge>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">No active stream</p>
              )}
            </CardContent>
          </Card>

          {/* History */}
          <Card className="border-card-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground font-medium flex items-center gap-2">
                <Clock className="w-4 h-4" />
                Recent Streams
                {streamHistory.length > 0 && (
                  <Badge variant="secondary" className="text-xs ml-auto">{streamHistory.length}</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {streamHistory.length === 0 ? (
                <p className="text-xs text-muted-foreground">No recent streams</p>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {streamHistory.map((h, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-2 group rounded-md px-2 py-1.5 hover:bg-muted transition-colors"
                      data-testid={`item-history-${i}`}
                    >
                      <button
                        className="flex-1 text-left"
                        onClick={() => { setUrlInput(h.url); loadStream(h.url); }}
                      >
                        <p className="text-xs font-mono text-foreground truncate">{h.label}</p>
                        <p className="text-xs text-muted-foreground">{h.addedAt}</p>
                      </button>
                      <button
                        data-testid={`button-remove-history-${i}`}
                        onClick={() => removeFromHistory(h.url)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* How it works */}
        <Card className="border-card-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground font-medium">How to stream YouTube Live with M3U8</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  step: "1",
                  title: "Get the M3U8 URL",
                  desc: "Use yt-dlp or youtube-dl to extract the HLS stream URL from a YouTube live stream.",
                  code: "yt-dlp -g <youtube-url>",
                },
                {
                  step: "2",
                  title: "Copy the .m3u8 URL",
                  desc: "From the output, copy the URL ending in .m3u8 — this is the HLS playlist.",
                  code: "https://...googlevideo.com/.../index.m3u8",
                },
                {
                  step: "3",
                  title: "Paste & Play",
                  desc: "Paste the M3U8 URL into the input above and click Play Stream.",
                  code: "StreamPlay handles CORS via proxy",
                },
              ].map((item) => (
                <div key={item.step} className="flex gap-3">
                  <div className="w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {item.step}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                    <code className="text-xs mt-1.5 block bg-muted px-2 py-1 rounded-md font-mono text-muted-foreground break-all">{item.code}</code>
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
