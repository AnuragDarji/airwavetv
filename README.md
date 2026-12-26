# Airwave TV

Live TV in the browser that behaves like a TV. Built with Next.js 14, TypeScript, Tailwind CSS and Motion.

Made by Anurag.

## How it works
- One screen: categories on the left, channels on the right. Opening a channel grows its tile to fill the screen.
- Up / Down (or CH+ / CH-) changes channel, inside the category you opened it from.
- The info bar shows the channel number, name, category and Live for about 4 seconds, then clears.
- Going back shrinks the picture into a corner, still playing, while you browse.
- Favorites, recently watched, search, playlists by country or your own M3U address.

## Remote and keyboard
| Button | While watching | While browsing |
| --- | --- | --- |
| Up / Down, CH+ / CH-, Fast-forward / Rewind | Next / previous channel | Move (Up / Down) |
| Left | Channel list | Move |
| Right | Info bar | Move |
| OK / Enter | Controls | Open channel |
| 0-9 | Go to channel number | Go to channel number |
| Back / Esc | Close list or controls, then back to channels | Return to the picture (Esc) |
| Play/Pause / Space | Pause or resume | |
| M, F, S, G, I | Mute, full screen, favorite, channel list, info | |

Touch: tap for controls, swipe up or down on the picture to change channel.
Key mapping lives in `lib/remote.ts`.

**Fire TV:** the Silk browser uses the D-pad as a mouse pointer, so there you point and click the on-screen buttons.
For full D-pad control, wrap the site in a WebView app, which passes the remote's keys to the page.

## Run
```bash
npm install
npm run dev        # http://localhost:3000
# production
npm run build && npm start
```

## Where things are
- `components/Browse.tsx` categories and channel grid
- `components/Watch.tsx` picture, info bar, controls
- `components/Guide.tsx` channel list over the picture
- `lib/useStream.ts` playback, retries, stream relay fallback
- `lib/spatial.ts` D-pad focus movement
- `lib/sources.ts` default playlist (India, from iptv-org)
- `tailwind.config.ts` colours and fonts

## Notes
- The relay (`/api/stream`) takes over when a stream is blocked by CORS or http/https rules. It works best self-hosted;
  serverless hosts limit streaming bandwidth and duration.
- Some free streams are offline or restricted to their own country. Those show "No signal".
