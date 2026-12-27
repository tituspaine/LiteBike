# Biker Lite

[Biker Lite](https://bikerlite.com/) · [Cloudflare direct link](https://lightbike.tituspainework.workers.dev/)

Choose **Ride** for bikes, **Space War** for first-person combat or **Relay** to switch between the two. Play in landscape. Use **Space War → Range** for a local moving target, breakable cover, accuracy, headshots and replenishing equipment. Range practice earns no XP or credits.

## Relay

Choose **Practice** or **Host Relay**. A room can play 1v1, 2v2 or 3v3. Ride over the core in the middle and follow the gold arrow. While mounted, hold the steering side to boost as you turn. Pull back on the stick to brake at an enemy dock. Tap Dismount, charge the core inside their station, return to the parked bike and ride into either home dock. On a keyboard, use A/D to steer, S to brake, Shift to boost and E at a dock or beside your bike.

Three deliveries win. At three minutes the trailing team gets 15 seconds of overtime only if it holds the core. A breach assist, interception or delivery earns 20 XP and counts equally in the Relay MVP ranking. Friendly trails can be cleared. Enemy trails kill on contact. The mode is limited to private rooms and practice during playtesting.

## Starting difficulty

Easy has only novice bots. Your first six-seat solo game with five bots has four novices and one regular. In a new player's 3v3 with five bots, expect three novices and two regulars. More advanced lobbies encounter the original ace pilots. Check the pause menu to see the live mix. Bots steer through bends at the same maximum turn rate as a rider using the stick. Beginner bots take longer to react and fire, stagger their pursuit and let the spawn shield wear off before engaging. New pilots also get safer respawn choices when cover is available.

A local difficulty estimate changes with completed matches and duel performance. Only a four-level preference goes to the room. Automatic selection uses the lower median of player preferences, with current duel rating as a minimum for ranked bot difficulty. Hosts can set the target rank for a private room. This adjusts the AI and never changes human damage or equipment.

## Space War

Select a playlist under **Mode**, pick a weapon and magazine in **Loadout**, then choose **Deploy** or **Practice**. In Rooms, the host can choose a sector or leave it random. Up to six players share a match. Open seats go to bots.

| Playlist | Win condition |
| --- | --- |
| Hardpoint | Control the beacon for 75 seconds. It moves every 30 seconds. Contested time scores nothing. |
| Team Clash | First team to 35 eliminations |
| Free-for-all | First to 20 eliminations |
| Snipers Only | First team to 25 eliminations, stock Atlas rifles only |

The first team or player to reach the goal wins. At three minutes the higher score wins. In free-for-all, fewer deaths break a tie. Equal results are draws. The finish panel shows the three best performers and starts a rematch after nine seconds.

- **Move and shoot.** Walk with the left thumb and drag on the right to look. Tap a visible enemy anywhere outside the controls or tap the environment to fire at that point. Hold and drag the trigger for sustained fire. The reticle toggles zoom, the circular arrow reloads and the paired arrows switch to a Talon sidearm. Choose look sensitivity in Settings.
- **Desktop.** WASD moves. Click to aim at a point or press L for mouse look and fire at the crosshair. Use right-click or C to zoom, R to reload and X to switch weapons. Escape releases the mouse. Press it again for the menu.
- **One-tap ADS.** By default the trigger aims down the sight while firing. The scope icon toggles manual aiming. Settings lets you disable automatic ADS, mirror the movement hand, or drag Fire and Scope into new positions.
- **Movement.** Push the stick fully forward to sprint, run through glass, hit the up arrow to jump or use the low arrow to slide while moving. Desktop uses Shift, Space and Z or Ctrl. Follow the chevrons to the Skybridge on Meridian Dock, Overwatch on Frost Relay, or the Spine and the covered Burrow on Solar Forge. These raised routes apply to Space War playlists. Relay and Range use their own ground-level routes.
- **Equipment.** On foot, aim down to place a mine or throw it against a surface with Mine (V). A shot can disarm it. Smoke (B) blocks sight and tap assistance while bullets can still pass through. Frag (G) can shatter fragile cover. Neither explosive damages the thrower or allies. Each item has one charge per life. Snipers carry only smoke.
- **Build a loadout.** Vektor favors medium range, Kestrel fires fastest, Monsoon rewards close shots and the Atlas rail rifle penetrates light cover. Fast reload and extended magazines trade capacity for reload time. Each primary remembers its own choice on this device.
- **Read the materials.** Shoot blue glass and striped panels to open routes. Heavy walls stop shots. The Atlas retains 81% of its damage through glass and 59% through a panel. Ordinary rounds stop at the first barrier even when they break it. Meridian Dock has glazed corridors, Frost Relay has long lanes and Solar Forge has narrow approaches to a central reactor.
- **Stay alive.** Health starts regenerating after four seconds without damage. Return after ten seconds with a 1.5-second shield that drops on firing. Watch alive teammates using the arrows and change the next primary weapon or magazine during that countdown. Solo has no teammate camera. Snipers keep the stock Atlas. Red diamonds identify enemies and white dots identify teammates. The amber arrow points toward the Hardpoint.
- **Progress.** Earn 10 XP per ten uncontested seconds on the point, plus normal KO and match rewards. Each weapon earns 50 bonus credits at 10, 30, 75 and 150 eliminations.

The Space War simulation in `src/ground.js` runs at 30 Hz in practice and on Cloudflare. The server validates movement, traces shots and owns health, obstacles and results. It allows up to 100 ms of target history on the initial trigger press. Rewind excludes prior lives and targets that have reached cover. The browser predicts movement and first-shot feedback. WebGL uses the current rendering context. The 2D fallback uses a top-down view.

## Ride

Ride in landscape. Each rider has a unique trail color. Riding across your own trail clears it and starts a fresh one. You can also safely clear a teammate’s trail by crossing it, shooting it or hitting that rider with a shot. An enemy trail, shot, solid obstacle, arena boundary or hostile barrier can take a life. A three-second countdown and short shield protect each return.

## Ride match flow

- **Vote.** Choose between two randomly drawn arenas in six seconds. Bots vote too. Ties resolve randomly. A private host can select the arena directly. Riders entering a match in progress join its current phase.
- **Walkout.** The opposing riders enter first, followed by your side. Tunnel cameras show the equipped bikes, weapons and previous match stats. The countdown starts after both entrances. In 2D, the same lineups appear as stills.
- **Race.** The total clock runs for three minutes, including five-second intermissions. A solo round goes to the first rider with five KOs or the last one standing. Teams win rounds by scoring eight KOs or exhausting the opposition’s twelve lives. The round standings show the leader and each rider’s results. Lives and trails reset for the next round.
- **Finish.** Hardpoint, Capture the Flag and Frontline compare total objective points, then rounds, then KOs. Clan War and solo prioritize round wins. Ride keeps its three-second respawn. Solo ties use total KOs, then fewer deaths. The individual podium uses KOs, then fewer deaths, then rounds won. It shows the top three, or both riders in a duel. The MVP replay reconstructs a real knockout from movement and impact data, favoring streaks, speed and close passes. No knockout means no replay. The next match starts after twelve seconds.

## Showroom

Swipe across the lobby bike to rotate it. Drag up or down to adjust elevation. Tap the bike or select **360°** to inspect the full model. Pinch or use the wheel to zoom. Use Pause spin for a fixed angle. Arrow keys adjust the angle and Escape returns to the lobby. The 2D fallback shows a still bike.

## Ride controls

| Action | Phone or tablet | Desktop |
| --- | --- | --- |
| Free steering | Ease left or right for a gentle turn, push farther for a tight one and release to go straight | Hold A or D |
| Turn 90° | Swipe left or right on the steering half in Swipes mode | Arrow keys |
| Boost | Hold the steering stick or tap the lightning bolt | Space or left Shift |
| Aim and shoot | Tap a rider or name tag on either side, or drag the right stick to fire continuously | Point and hold the mouse button |
| Forward fire | Hold the center of the right stick | Hold E |
| Barrier | Tap the wall | R |
| Camera | Camera button | C |
| Chat, friends and voice | Chat button | F |
| Quick chat | Speech bolt | Q |
| Mute | Speaker | M |
| Menu | Three bars | Esc |

In Smooth, Heading and mounted Relay, keep a thumb on the stick or an empty spot on the steering half for 0.3 seconds. When charged, the bike boosts through turns. Lift to end it early. The normal recharge applies. Each press gives at most one burst. Tap the bolt for a full burst without holding. Swipes mode keeps its upward swipe.

Both sticks work at the same time. The bike keeps moving. Smooth steering adjusts the turn rate with horizontal thumb travel. For an absolute direction, select Heading in Settings. Tactical view uses north as its fixed axis. Drag the right stick up to shoot ahead in chase view, down to fire behind you or sideways to fire across the track. In tactical view, up aims north. The minimap shows your firing direction. Switch to **Controls · Swipes** in Settings to swipe on the left while keeping free aim on the right.

White circles and a white glow identify teammates. Red diamonds and a red glow mark opponents. The paint and trail colors still identify individual riders. In solo matches every other rider is an opponent.

## Audio

Music starts after the first interaction. **Settings** and the in-game menu have separate sliders for the lobby and battle themes. The levels are saved with the local rider profile. Set either to zero to silence that track while keeping sound effects. Music gets quieter with the microphone or incoming voice enabled and returns to its usual level when voice is off. The speaker button mutes the game and releases the mic. Turning game audio back on leaves the mic off until you enable it again.

## Graphics and performance

**Graphics** starts in Auto, which adjusts resolution as you ride. Try Performance for a lower graphics load or Detail for a sharper picture. The in-game menu shows the measured frame rate, frame interval at the 95th percentile, render size, connection details and build number.

For a device check, use [the local performance overlay](https://bikerlite.com/?perf=1). During play, FPS measures rendered frames per second, P95 measures the time between frames below which 95% of samples fall, and RTT is the connection round trip in milliseconds. These readings stay on the device. To compare graphics settings, try the same map in Practice and online. The Home Screen version requests a standalone landscape window. Your profile is local, so switching browser contexts may start a separate profile.

The arena continues while the menu is open. Practice runs the simulation locally with bots after the page loads. The 3D renderer uses WebGL with adaptive resolution. A 2D view takes over if WebGL is unavailable.

## Loadout

All guns are available free. You can fire in any direction while moving. Rear shots pass through your own trail. Enemy trails and solid cover block fire. Friendly hits clear a trail without scoring. Spawn shields prevent firing and protect the rider. Barriers deploy behind the bike, last five seconds, and recharge in ten. Your own barrier can knock you out. Your teammates can ride through it.

| Gun | Reach | Recharge | Fire |
| --- | ---: | ---: | --- |
| Pulse | 52 m | 0.16 s | Rapid beam with a one-metre margin |
| Lance | 90 m | 0.52 s | Precise long shot |
| Scatter | 34 m | 0.34 s | Three rays |

Overclock reduces range and recharge time by 20%. Focus Lens increases both by 20%. Each upgrade costs 50 earned credits for all weapons. Ranked uses stock tuning and equal bike stats.

## Ways to play

The three districts have the same playable width at a given player count. Duels span 160 m, 2v2 spans 190 m and full matches span 220 m. The base boost lasts about 2 s in Easy, 1.67 s in standard modes, 1.4 s in Fast and 1.16 s in Hyper. Boost and weapon timings round to whole simulation ticks.

| Mode | Goal |
| --- | --- |
| Easy, Multiplayer, Fast, Hyper Mode | Free-for-all at 72, 108, 155 or 205 km/h. Boost doubles speed. Each rider has four lives. Eliminating the other riders wins the round. |
| Ranked | Automatic rival pairing every 30 seconds. A rival KO scores 3 points and other KOs score 2. Fewer deaths break ties. All chassis use equal stats. Ratings start at 1000 each session. |
| Hardpoint | Hold the center for two seconds to capture it. Contested zones stop scoring. |
| Capture the Flag | Bring their flag home while your own flag is there. Crashes return carried flags. |
| Frontline | Hold at least two of three posts to move the front. Push it through the other side for a bonus. |
| Clan War | Score team KOs for Dawn or Dusk. Choose a preferred side with friends. Teams balance automatically. |

Public team matches are 3v3. Private hosts can pick 1v1, 2v2 or 3v3, or choose two, four or six solo riders. Bots fill open seats. Nova City has eight solid towers, Polar Rift has long channels, and Ember Core has a reactor maze. All riders share the same collision layout. Changing the lobby backdrop in Loadout only affects your preview.

## Rooms and chat

- Open **Rooms** to host a private match or a clan scrim. Select a mode and target rank, then share the link or post a room invitation in World or Clan chat. Anyone with the link can join before launch. Clan team rooms use a best-of-three series with alternating map picks. Two wins end it early, with a draw possible after game three. Captains are the first connected players on each side. Clan membership is not verified.
- Guests ready up. Mode or rank changes reset readiness. The host can launch with AI in open seats. The server issues temporary seat tickets at launch and closes the lobby to new arrivals.
- In public matches the game holds a disconnected seat for 20 seconds. A novice bot drives while you reconnect. The key stays in the tab and is excluded from shared URLs. Leave match releases the seat immediately.
- A private seat stays tied to its ticket while the room exists. A bot takes over on disconnect, keeping the same player ID, resources, team and points. It can gain or lose ground. A returning socket takes back that seat. If everyone drops, the private simulation pauses for up to 30 seconds. A Worker restart or closing the tab can end recovery.
- **Rematch** shortens the wait when all humans agree. Repeated Ride matches skip the full entrances. **Stay together** holds a public group for the next game when everyone agrees. **Switch sides** needs a willing opponent or an available bot. Active clan series keep sides locked.
- World messages are public to riders currently viewing World. Tap a rider ID to mute them. Quick phrases reach the current match only. Use the speaker to silence active audio and the microphone. Private voice requires permission.
- Clan messages are encrypted in the browser with a shared group key distributed via verified direct links. Members should reconnect to the founder after roster changes to sync keys. A removed member may still read traffic sent under an old key by devices that have not synced. Group keys do not verify individual authorship.

## Garage and progression

Choose a trail color and a chassis. R-07 is the baseline. Kestrel extends boost, Bastion extends the spawn shield, and Specter shortens recharge. Apex combines the strongest tuning and includes all cosmetic kits. The declared future one-time price is $19.99. All five presets are free to equip during this preview. There is no payment integration or charge.

- Claim 25 credits with the gift button once per UTC day, checked against the Worker clock. Device time, time zone and location do not set the day.
- Earn 10 XP per KO and 50 XP per match win. A KO earns 10 credits online or 5 in practice. Match wins award 100 credits and unlock Pulse rims. Ranked duel wins add 25 credits and 20 XP.
- Spend credits on Pulse rims, Ion fins and Twin jets. These kits change appearance. Each 100 XP gives a level. At level 3 (200 XP), use the shield button to found a clan.
- In a live arena, open chat and invite the other rider by their session alias. After connecting, both riders add each other as friends. The founder can invite friends of any level. Rosters support up to 24 members and update on direct reconnect with the founder.

## Career and highlights

Open the lobby trophy. Track one of four challenges at a time. Changing challenges preserves your progress. Precision earns a weapon engraving, Support earns the Solar suit, Control earns a salute, and Pursuit earns a bike fairing. Completing two unlocks local clan accents. These are cosmetic.

Recap and Highlights show a silent tactical replay built from recent positions and confirmed events. The last highlight lives in the open tab. Choose Prepare clip, then Save or Share. Devices without compatible video capture get a still image. No identity, microphone or chat is included.

Local reports are opt-in and keep the most recent twelve results on this device. Input measures event handling to frame submission, not display latency. JS heap is shown only where available. See the [playtest checklist](ROADMAP.md).

## Privacy and fair play

The browser stores the profile, callsign, settings, contact keys, friend list, clan roster, recent direct messages, credits and progression. The rider menu offers optional passphrase encryption. There is no cloud recovery. Clearing site data loses the local profile. Storage is specific to the browser and site address.

The Worker assigns a temporary alias. In-memory Cloudflare Durable Objects handle live movement, cosmetics, input limits, boosts, collisions, team scores, ratings, temporary room seats, connection signaling and live World and Clan message delivery. There is no server-side chat history. Empty simulations stop ticking while any remaining reconnect window expires. The game makes no database writes. Worker invocation logs and traces are disabled in the deployment configuration. Infrastructure providers still process connection metadata.

Direct text and opt-in microphone audio use one-to-one WebRTC. Cloudflare STUN helps peers discover routes. Accepting a connection can reveal your network address to the other rider. After both riders agree to connect, Cloudflare TURN can relay encrypted traffic when a direct path is blocked. The panel shows the active route where the browser supports it. The call tries to recover from network changes. If the game socket disconnects, capture stops and you must tap the mic to speak again. Restrictive networks can still block WebRTC. The local mic display responds to real signal levels and returns to a flat line when silent or muted. Muting releases capture. The game does not record voice. Engine, weapon and impact sounds are synthesized locally.

The server accepts turn, fire, barrier and boost commands and calculates movement and results itself. It ignores client-supplied speed, points and rank. A local-only wallet and clan membership can still be edited or reset. Avoid using them for paid ownership, cash prizes or a permanent competitive ladder.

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

The simulation in `src/sim.js` resolves simultaneous moves before committing positions, checks both cells of a boosted move, and tracks owned cells so it can erase a wall without scanning the map. `src/arena.js` sends a shared journal of changes. `src/net.js` predicts curved travel and reconciles independently acknowledged steering, aiming and quick turns. The renderer builds the bikes, light walls and scenery procedurally. Ground opponents use a small buffer of time-stamped poses between network packets. Local movement and aiming respond to input on each paint.

Use `?perf=1` to see live frame rate and 95th percentile frame intervals in Ride, Space War and Relay. Measure on a physical device for performance comparisons. Software-rendered browser captures are useful for checking visuals and geometry budgets. Run `node test/bot-pressure.mjs 120` to compare deaths across a reproducible sample of movement-only players.

The showroom, walkout and race share a single WebGL context. The renderer switches geometry budgets when the camera moves from a close-up to a race and batches the shot, crash and exhaust effects. In Auto, seven consecutive frame gaps above 27 ms trigger an early resolution drop. Raising it again requires seven healthy sample windows. The chase camera predicts one frame of motion, damps small corrections and resets on respawn. Local shot feedback starts on input. The arena determines actual impacts, trail erasure and knockouts.

## Cloudflare

`npm run build` creates a single `dist/worker.mjs` with compressed local assets and third-party notices at `/licenses.txt`. The checked-in Wrangler configuration names the Worker `lightbike`, binds `GAME` to the exported `Arena` class and declares the initial v1 migration. Both bikerlite.com routes use the same Worker. WWW redirects to the apex to keep the browser profile on one origin. The workers.dev address remains available for earlier riders with device-local progress. Use an authenticated Wrangler installation and confirm the target account before deploying with `wrangler deploy`. Do not commit API credentials or the generated bundle.

Verify the title on the home page and check [arena status](https://lightbike.tituspainework.workers.dev/status?mode=multiplayer). Open two independent browser sessions, create a room in one and join by link in the other. Confirm the ready indicator, shared launch, unique colors and turns in both sessions.

Voice discovery works without a relay key in local development. Production keeps a dedicated Realtime TURN key in the `BIKERLITE_TURN` Worker secret as a JSON object containing `uid` and `secret`. Preserve secret bindings during deployments. The server sends the provider only a 900-second lifetime request. Each approved seat receives temporary credentials through its existing socket, with room and seat rate limits. Keeping credential issuance bounded does not impose a billing cap. Monitor usage in Cloudflare Realtime. See [TURN credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/) and [shared usage pricing](https://developers.cloudflare.com/realtime/sfu/platform/pricing/).
