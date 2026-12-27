# LIGHT BIKE

[Play LIGHT BIKE](https://lightbike.tituspainework.workers.dev/) · Orendrix Arcade

Ride in landscape. Every match has six bikes, each with a different color. Each trail stays solid until its rider crosses it, crashes or leaves. Cross your own trail to erase it safely and start a new one exactly at the crossing. Hit another rider’s trail or the boundary and you lose a life. Friendly walls are dangerous too.

With lives left, a three-second countdown fades the arena back into view. A short shield allows a safe re-entry and leaves no trail. When a round ends, the next starts automatically after four seconds. Each round lasts up to three minutes.

## Controls

| Action | Phone or tablet | Desktop |
| --- | --- | --- |
| Turn 90° | Tap either side or swipe | A / D, arrow keys or click either side |
| Boost | Swipe up or tap the boost meter | Space or left Shift |
| Camera | Camera button | C |
| Chat, friends and voice | Chat button | F |
| Quick chat | Speech bolt | Q |
| Mute | Speaker | M |
| Menu | Three bars | Esc |

The arena continues while the menu is open. Practice runs the simulation locally with bots after the page loads. The 3D renderer uses WebGL with adaptive resolution. A 2D view takes over if WebGL is unavailable.

## Ways to play

| Mode | Goal |
| --- | --- |
| Easy, Multiplayer, Fast, Hyper Mode | Free-for-all at 72, 108, 155 or 205 km/h. Boost doubles speed. Each rider has four lives. Last rider standing wins. At timeout, remaining lives decide, then KOs. |
| Ranked | Automatic rival pairing every 30 seconds. A rival KO scores 3 points and other KOs score 2. Fewer deaths break ties. All chassis use equal stats. Ratings start at 1000 each session. |
| Hardpoint | Hold the center for two seconds to capture it. Contested zones stop scoring. |
| Capture the Flag | Bring their flag home while your own flag is there. Crashes return carried flags. |
| Frontline | Hold at least two of three posts to move the front. Push it through the other side for a bonus. |
| Clan War | Score team KOs for Dawn or Dusk. Choose a preferred side with friends. Teams balance automatically. |

The four team modes are 3v3 with twelve shared lives per side. Exhausting the other team’s lives wins immediately. At timeout, team points decide. Public matchmaking fills separate six-seat arenas. Bots fill open seats. Nova City, Polar Rift and Ember Core change the scenery on your device. If your favorite paint is unavailable, the match assigns another color and the garage keeps your preference.

## Rooms and chat

- Open **Rooms** to host a private match or a clan scrim. Select a mode and target rank, then share the link or post a room invitation in World or Clan chat. Anyone with the link can join before launch. A clan scrim describes the match and does not verify membership. Rank is a preference.
- Guests ready up. Mode or rank changes reset readiness. The host can launch with AI in open seats. The server issues temporary seat tickets at launch and closes the lobby to new arrivals.
- World messages are public to riders currently viewing World. Tap a rider ID to mute them. Quick phrases reach the current match only. Use the speaker to silence active audio and the microphone. Private voice requires permission.
- Clan messages are encrypted in the browser with a shared group key distributed via verified direct links. Members should reconnect to the founder after roster changes to sync keys. A removed member may still read traffic sent under an old key by devices that have not synced. Group keys do not verify individual authorship.

## Garage and progression

Choose a trail color and a chassis. R-07 is the baseline. Kestrel extends boost, Bastion extends the spawn shield, and Specter shortens recharge. Apex combines the strongest tuning and includes all cosmetic kits. The declared future one-time price is $19.99. All five presets are free to equip during this preview. There is no payment integration or charge.

- Claim 25 credits with the gift button once per UTC day, checked against the Worker clock. Device time, time zone and location do not set the day.
- Earn 10 XP per KO and 50 XP per heat win. A KO earns 10 credits online or 5 in practice. Heat wins award 100 credits and unlock Pulse rims. Ranked duel wins add 25 credits and 20 XP.
- Spend credits on Pulse rims, Ion fins and Twin jets. These kits change appearance. Each 100 XP gives a level. At level 3 (200 XP), use the shield button to found a clan.
- In a live arena, open chat and invite the other rider by their session alias. After connecting, both riders add each other as friends. The founder can invite friends of any level. Rosters support up to 24 members and update on direct reconnect with the founder.

## Privacy and fair play

The browser stores the profile, callsign, settings, contact keys, friend list, clan roster, recent direct messages, credits and progression. The rider menu offers optional passphrase encryption. There is no cloud recovery. Clearing site data loses the local profile. Storage is specific to the browser and site address.

The Worker assigns a temporary alias. In-memory Cloudflare Durable Objects handle live movement, cosmetics, input limits, boosts, collisions, team scores, ratings, temporary room seats, connection signaling and live World and Clan message delivery. There is no server-side chat history. When the last rider leaves a match its simulation is discarded. The game makes no database writes. Worker invocation logs and traces are disabled in the deployment configuration. Infrastructure providers still process connection metadata.

Direct text and opt-in microphone audio use one-to-one WebRTC. Cloudflare STUN helps peers discover routes. Accepting a connection can reveal your network address to the other rider. No TURN fallback is provided, so some networks may prevent direct chat. The game does not record voice. Engine sounds are synthesized locally.

The server accepts turn and boost commands and calculates movement and results itself. It ignores client-supplied speed, points and rank. A local-only wallet and clan membership can still be edited or reset. Avoid using them for paid ownership, cash prizes or a permanent competitive ladder.

## Development

Use Node.js 22.16+ and npm. The development server binds to loopback on port 8787 by default.

```sh
npm ci
npm test
npm run dev
```

Run a local load test with real WebSockets against isolated Miniflare. The arguments select connection count, test duration in seconds and mode. Performance depends on host resources. Passing the local test does not establish production capacity.

```sh
npm run load -- 36 15 multiplayer
npm run load -- 24 12 hardpoint
```

The simulation in `src/sim.js` resolves simultaneous moves before committing positions, checks both cells of a boosted move, and tracks owned cells so it can erase a wall without scanning the map. `src/arena.js` sends a shared journal of changes. `src/net.js` projects straight-line motion and reconciles predicted turns. The renderer builds the bikes, light walls and scenery procedurally.

## Cloudflare

`npm run build` creates a single `dist/worker.mjs` with compressed local assets and third-party notices at `/licenses.txt`. The checked-in Wrangler configuration names the Worker `lightbike`, binds `GAME` to the exported `Arena` class and declares the initial v1 migration. Use an authenticated Wrangler installation and confirm the target account before deploying with `wrangler deploy`. Do not commit API credentials or the generated bundle.

Verify the title on the home page and check [arena status](https://lightbike.tituspainework.workers.dev/status?mode=multiplayer). Open two independent browser sessions, create a room in one and join by link in the other. Confirm the ready indicator, shared launch, unique colors and turns in both sessions.
