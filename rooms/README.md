# Private games

**[Play online](https://givtaj.github.io/next-read/?view=friends)** to make an invite. Both people use the hosted game in a browser. The commands below are for local development.

## Run locally

Use Node.js 20+ and npm for the game. Use a separate Wrangler 4 CLI for the optional WebSocket service. From the repository root, run `npm start` in one terminal and the following in another.

```sh
wrangler dev --config rooms/wrangler.jsonc --local --ip 127.0.0.1 --port 28841 --inspector-port 28845 --var LOCAL:1
```

Open [Play a friend on localhost](http://127.0.0.1:4173/?view=friends), create a link, then open it in a different browser profile. These loopback links are for testing on one machine. Solo modes and `npm test` run without Wrangler or a network connection.

## Verify in a browser

With Chrome and Playwright CLI, run these from the repository root while both local servers are running.

```sh
mkdir -p output/playwright
playwright-cli -s=friends open 'http://127.0.0.1:4173/?bots=2' --browser=chrome
playwright-cli -s=friends run-code --filename=checks/friends.js
playwright-cli -s=friends close
```

Repeat with `?bots=1` and `?bots=0`. Use `?bots=0&full=1` for a complete duel through a rematch, or `?bots=2&full=1` to follow a bot's rebound and next shot. The [check](../checks/friends.js) uses separate browser contexts with desktop and touch controls. It creates an invite, follows the copied URL, reloads before and after joining, attempts a third seat, compares scores at pause and returns the host to the paused 3×3 game. Copy is captured in the test page to leave your clipboard alone. Keep invite URLs out of screenshots and logs.

For a manual check, start on two different networks. Miss a jumper, follow the rebound and compare the next ball handler on both screens. During a possession, disconnect one device briefly and return in the same tab. Check both players can vote for a rematch. Try losing focus during 3×3 separately. There should be no multiplayer connection, timer or interruption.

## How a room works

- The GitHub Pages game opens a secure WebSocket only when a player creates, joins or reconnects to a room. The invite puts the opaque room ID in the fragment. The first guest to join claims the second seat. Share the link privately.
- The room ID and a separate random per-tab seat ticket travel in WebSocket subprotocols. The ticket stays in session storage for reloads. A matching ticket replaces its old socket. A new ticket cannot take an occupied seat. Browsers blocking session storage can lose a seat on refresh.
- The [Worker](worker.mjs) checks the requesting origin and handshake before forwarding to a Durable Object. Each [session](session.mjs) owns a single temporary game. It accepts sequenced gamepad inputs, steps the same [simulation](../public/room-game.mjs) as both clients and sends ordered inputs between checkpoints. Each browser predicts its own input, then corrects against the shared state. Clients cannot post a score, position or elapsed time.
- The service keeps current gameplay in memory. It does not write match history to a database. Closing a room or restarting its server instance can discard the match. The service uses standard WebSockets and a running timer, so occupied courts consume service resources.
- Invitations expire after 15 minutes. A disconnected seat is held for 75 seconds. A joined game closes after five minutes without input, with a two-hour limit on the room. Production limits connection attempts per IP and new courts per location. Each player also has an input rate limit. See [configuration](wrangler.jsonc) and [session limits](session.mjs) for the values.

## Hosting

The static game is on GitHub Pages. The `next-read-rooms` Worker serves `/court` and `/health` on its workers.dev hostname. Its configuration includes the Court class migration and two rate-limit bindings. Only the local development command enables loopback origins. A fork needs its own Worker, allowed HTTPS origin in [worker.mjs](worker.mjs) and matching WSS endpoint in [room-link.mjs](../public/room-link.mjs).

Before releasing, run `npm test`, exercise the browser check and inspect `wrangler deploy --config rooms/wrangler.jsonc --dry-run`. Verify `/health` reports the client's protocol, then play using the public site. Publishing a Worker can incur usage charges. A static upload alone cannot run rooms.
