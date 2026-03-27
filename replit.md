# StreamPlay — HLS M3U8 Streaming Player

A full-stack Node.js web application for streaming HLS/M3U8 video content directly in the browser, with a CORS-bypassing proxy backend.

## Architecture

- **Frontend**: React + TypeScript + Vite, using hls.js for HLS playback
- **Backend**: Express.js with an M3U8 proxy endpoint
- **Styling**: Tailwind CSS + shadcn/ui components

## Key Features

- Paste any `.m3u8` URL and stream it directly in browser
- Node.js backend proxy that rewrites M3U8 segment URLs to bypass CORS
- Adaptive bitrate (ABR) quality level switching (Auto / 1080p / 720p / etc.)
- Live stream detection (shows LIVE badge)
- Stream history saved in localStorage
- Sample streams for quick testing
- Fullscreen, mute, volume, and seek controls
- How-to guide for extracting YouTube M3U8 URLs via yt-dlp

## Project Structure

```
client/src/
  pages/home.tsx      # Main streaming player page
  App.tsx             # Route setup
  index.css           # Theme tokens (dark/light)

server/
  routes.ts           # /api/proxy endpoint — proxies M3U8 & TS segments
  storage.ts          # In-memory storage (not used heavily)
  index.ts            # Express server entry
```

## Proxy Endpoint

`GET /api/proxy?url=<encoded-m3u8-url>`

- Fetches the M3U8 playlist server-side (avoids browser CORS restrictions)
- Rewrites all relative segment/playlist URLs to route through `/api/proxy`
- Handles both playlist files and binary TS video segments

## Dependencies

- `hls.js` — HLS playback in browser
- `axios` — HTTP client for the proxy

## Running

```bash
npm run dev
```

Starts Express on port 5000 with Vite dev server attached.
