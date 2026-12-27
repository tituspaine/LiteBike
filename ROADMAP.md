# Biker Lite playtest checklist

The [play guide](README.md) covers the current release. Relay is available in private rooms and practice. Public quick play still uses separate compatible playlists for Ride and Space War. Permanent accounts, paid entitlements and verified public ladders remain outside this local-profile release.

## Release checks

Automated tests cover all 16 ramp approaches, upper and lower firing lanes, human and bot movement, blind shots through smoke, destructible cover, ten-second kit changes, reconnects, clan series, bot difficulty and silent replay data. The remaining checks require physical phones and volunteers. Local browser runs and simulated microphones cannot establish mobile frame rates or cross-carrier call reliability.

- In **Career → Reports**, opt in before starting. On the same iPhone, play three games in Safari and three after installing to the Home Screen. Repeat a busy game in Low Power Mode. Record the map, side, frame gaps, input estimate and thermal conditions. For actual end-to-end latency use an external high-frame-rate recording of the tap and first changed pixel.
- With six volunteers, compare the first purposeful hit, early deaths, first successful route to the objective, end-of-match comprehension and voluntary rematches. Compare both spawn sides and beginner versus advanced bot mixes.
- During a voice call, toggle mute, background the browser briefly and change networks. Verify microphone release, the call state, room recovery and the ability to start a new call. Include two different carrier networks.
- Keep Relay out of public quick play until new players can explain the winning delivery and the group wants to play again.

## Original design rationale

## Give both halves of the game one signature play

Prototype a three-on-three mode called **Relay** in private rooms. A rider takes the core from the center. The team has to get it inside a station, then escape with it. A teammate can open a shortcut by shattering a window from inside, while another draws a trail across the pursuit lane. The defending team can read the trail, cut the route off at the gate or flank through the new breach.

Use two docks per side for dismounts. Mark a dock from a distance, show a short transfer animation and switch controls only after the player chooses to dismount. A parked bike stays visible. Its trail still follows the normal rules. Show a brief warning before that trail disappears when the owner dies. A rider can clear a teammate’s trail to open an escape.

Start with one core, a three-minute clock, three deliveries to win and 15 seconds of overtime only if the trailing team holds the core. Award equal recognition for a delivery, the breach that enabled it and the interception that saved it. Test with six people who have never played before. Keep the mode only if they can explain how the winning play happened and choose a rematch without prompting.

## Fix friction before expanding the world

1. **Measure the phone.** Play three consecutive games on a physical iPhone in Safari and from the Home Screen. Include low power mode, a busy six-player fight, a voice call and a reconnect. Record the 95th percentile frame interval, input-to-first-visible-response time and memory after each match. Aim for 60 FPS, at least 95% of frames under 20 ms and a local response within 50 ms. Treat these as targets until measured.
2. **Protect aiming.** Cut distant simulation detail and reflection resolution first if frame times rise. Preserve silhouette size, control sampling, text, sight visibility and hit confirmation. Add a training range with a moving target, a solid wall and a breakable panel. Offer left-handed controls and let people reposition the fire and scope buttons.
3. **Make outcomes legible.** Give glass, thin metal and reinforced hulls distinct impact sounds. Show a one-second recap on death with the shot direction, weapon and any penetrated material. Build highlights from server events and a rolling local pose buffer. Save or share only on request. Exclude voice and chat.
4. **Make rounds earn their time.** Test shorter rematch intros after the first full walkout. In objective playlists, compare scoring by objective points against the current bike round rules. Ask the losing team what they would do differently. If the players who played the objective feel the scoreboard contradicted them, fix that first.

## Give places and players a history

- **Maps.** Give each site one recognizable landmark, a dangerous fast route, a protected longer route and a breach with a meaningful cost. Test both spawn sides. Measure time to first contact, deaths within five seconds of spawn and win rate by side. Rework spawn exits before adding another sector.
- **Bots.** Assign a carrier, an escort and an interceptor. Let bots react to footsteps and breaking panels with uncertainty, search the last seen position and abandon a bad flank. Increase difficulty through coordination and reaction time. Keep human and bot movement, ammo and visibility rules consistent.
- **Progression.** Add mastery paths for precision, support, control and pursuit. Award suit finishes, bike fairings, engraved weapons, victory poses and clan colors. Keep ranked equipment equal and show what unlocked after each match. Let players pick the challenge. A missed day should never erase progress.
- **Social play.** Put Rematch, Stay Together and Switch Sides on the result screen. Let a clan challenge another clan to a best-of-three private series with alternating map picks. Keep one public quick-play queue per core style while concurrency is low. Report humans and bots separately.
- **Fair play.** Keep results and hit tests authoritative during a match. Local progression can be reset or edited. A permanent verified leaderboard, paid entitlements or prize competition needs a separate trust model and an explicit decision about retention. Leave those off until that decision is made.

## Decide what to ship

Start with supervised, opt-in playtests and local performance reports. Track whether a new player gets a purposeful hit within their first minute, recognizes the objective, understands their first death and voluntarily starts a second game. Ask which moment they would want to show a friend. Use those answers to choose the next change.
