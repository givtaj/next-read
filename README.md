# Next Read · Sunset Park

**[Play a friend](https://givtaj.github.io/next-read/?view=friends) · [Play 21 with a friend and two bots](https://givtaj.github.io/next-read/?view=friends&bots=2) · [Practice 3×3](https://givtaj.github.io/next-read/) · [Download v0.6.0](https://github.com/givtaj/next-read/releases/tag/v0.6.0)**

Play basketball from separate computers or phones in a browser. No install or sign-in. Use a keyboard or touch controls.

1. Open **[Play a friend](https://givtaj.github.io/next-read/?view=friends)**. Pick **1×1** for a duel to 11 or **21** with [one bot](https://givtaj.github.io/next-read/?view=friends&bots=1) or [two bots](https://givtaj.github.io/next-read/?view=friends&bots=2). In 21 everyone plays for their own score.
2. Select **Create invite** → **Copy link** and send that link privately. Keep your tab open. The first person to join claims the other seat.
3. Your friend opens the link and selects **Join game**. You're Cole in blue (#7). Your friend is Wynn in red (#4). Follow the mint ring under your player.

[![Bell in gold shoots over Cole, Wynn and Ellis during an online four-player game of 21](docs/friends.jpg)](https://givtaj.github.io/next-read/?view=friends&bots=2)

**Get a stop.** Hold **X** or **Guard** to track the ball handler. Hold **Space** or **Contest** as they gather. Chase the miss, dribble back outside the arc and attack. On offense, hold **Space** or **Shoot** and release on green. [All controls](#controls-for-live-play)

**Take a break.** Either player can press **P** or tap **Pause** for both screens. Choose **Leave game** to end the room. When you open **Play a friend** from a paused solo run, leaving brings you back to that possession in the same tab. After a game, both players can vote for a rematch.

**Connection tips.** Join within 15 minutes. A dropped connection pauses play and reserves the seat for 75 seconds. Keep the same tab open to reconnect, or reload it if needed. Rooms close after five minutes without input once both players have joined, or after two hours total. The [room service](rooms/README.md) runs the clock, bots, ball and score. Network delay can affect timing. There is no public lobby or permanent online record.

## Play solo

**[Free 3×3](https://givtaj.github.io/next-read/) · [Watch the moves](https://givtaj.github.io/next-read/?mode=3x3&view=moves) · [Pick a 1×1 matchup](https://givtaj.github.io/next-read/?mode=1x1&view=matchup) · [Game of 21](https://givtaj.github.io/next-read/?mode=21)**

Start in uninterrupted 3×3 and practice as long as you like. For a game against the computer, choose your player and opponent for a duel to 11, or beat two opponents to exactly 21. Solo play stays on your device.

[![Cole keeps the dribble outside as he drives past Bell after a double crossover](docs/drive.jpg)](https://givtaj.github.io/next-read/?mode=3x3&view=moves&chapter=double)

**[Drive past Bell](https://givtaj.github.io/next-read/?mode=3x3&view=moves&chapter=double).** Press **X** twice. Start right with **Shift + W + D**, then release **D** as the ball comes back. Watch the inside shoulder slip by Bell and the bounce stay on the outside. On a phone, tap **Cross** twice and push the stick from up-right to up.

**Try a combination.** Press **U** for a hesitation. As the ball comes up, press **Y** to go between the legs. Try **L** behind the back into **O** for a pull-up, or tap **X** twice and sprint past the defender. On a phone, use **Hesi**, **Legs**, **Wrap**, **Snatch** and **Cross**. [Watch Cole put the moves together](https://givtaj.github.io/next-read/?mode=3x3&view=moves) at half speed, then choose **Back to practice**.

**Win a rebound.** In [Cole vs Bell](https://givtaj.github.io/next-read/?mode=1x1&player=7&opponent=15), stay between Bell and the rim. Contest his shot. On a miss, hold **B** or **Box out** to get your hips in front of him. Release when you see **Sealed**. With both feet under you and a close miss coming down in front, your player [springs up for a two-hand rebound](https://givtaj.github.io/next-read/?mode=3x3&view=moves&chapter=box). Chase a longer bounce. Dribble past the arc after a defensive rebound.

**Try [Ellis against Vale](https://givtaj.github.io/next-read/?mode=1x1&player=22&opponent=32).** Tap **X** to cross over. Sprint diagonally left with **Shift + W + A**, release **A** to turn up the lane, then cut back toward the rim. Press **J** for a windmill when the lane opens. On defense, hold **X** to follow Vale and **Space** to contest his shot.

| [1×1 against Wynn](#one-on-one) | [Three-player Game of 21](#three-player-game-of-21) |
| --- | --- |
| ![Cole in blue guards Wynn in red after taking a 2–0 lead](docs/one-on-one.jpg) | ![Cole shoots a free throw as Bell and Wynn wait to rebound](docs/game-of-21.jpg) |

**[Dunk practice](https://givtaj.github.io/next-read/?mode=3x3&finisher=22)** starts at the rim. On the 3×3 court choose **Dunks** before you move. Pick Cole, Lin or Ellis. Press **K** or tap **Tomahawk**. When the ball comes back, cross over with **X** and hit **J** for a left-handed **Windmill**. [Release notes](docs/RELEASE.md)

![Ellis attacks the basket with a tomahawk in live practice](docs/dunks.png)

**Offline solo play.** Unzip `next-read-0.6.0.zip` and open **Next Read.html** in a current desktop browser. The standalone `next-read-0.6.0.html` works the same way. All game assets are inside the file. Use the [web version](https://givtaj.github.io/next-read/) for invitations or mobile play.

**Try a pick-and-roll in 3×3.** Press **Z** or tap **Screen**. When Ellis plants and **Set** appears, sprint right and turn toward the rim. Pass to Ellis as he rolls. Tap Shoot near the basket. The [quick guide](docs/PLAY.txt) covers the other moves.

![Cole sizes up Wynn above the arc with Lin and Ellis on the wings in untimed 3×3 practice](docs/next-read.png)

## Run locally

From a source checkout, use Node.js 20+ and npm. The game and unit tests run directly with no dependency installation or build step.

```sh
npm test
npm start
```

Open [Next Read](http://127.0.0.1:4173/) to start free practice. Use `PORT=4174 npm start` if that port is busy. Stop with Ctrl+C. To develop online play, also [run the local room service](rooms/README.md).

| Start here | What happens |
| --- | --- |
| [Move guide](http://127.0.0.1:4173/?mode=3x3&view=moves) | Watch a full exchange against Bell, then try the moves in practice. |
| [1×1](http://127.0.0.1:4173/?mode=1x1) | Cole vs Wynn. First to 11 wins. |
| [Choose a matchup](http://127.0.0.1:4173/?mode=1x1&view=matchup) | Pick any of nine pairings. Copy the address after starting to share the matchup. |
| [Game of 21](http://127.0.0.1:4173/?mode=21) | You, Wynn and Bell play for individual scores. Hit exactly 21 to win. |
| [3×3 practice](http://127.0.0.1:4173/?mode=3x3) | Move, pass or shoot to start. Play without a clock. |
| [Start at the rim](http://127.0.0.1:4173/?mode=3x3&finisher=22) | Start as Ellis. Use `finisher=7` for Cole or `finisher=11` for Lin. |
| [6.4s challenge](http://127.0.0.1:4173/?mode=play) | Break an 18–18 tie. Replay the possession or try again. |
| [Compare](http://127.0.0.1:4173/?mode=compare) | See how one change to the defender affects the decision. |
| [Practice on the board](http://127.0.0.1:4173/?mode=practice) | Pick an action before seeing the demonstration probabilities. |

### One-on-one

Choose **1×1** on the opening court or in Pause. You start as Remy Cole (#7 in blue) against Noa Wynn (#4 in red). The mint ring stays under you, even on defense. The underline on the scoreboard shows possession. There’s no clock.

**Pick your matchup.** Before moving, tap **Matchup** or press **M**. Choose one player from each side and press **Play 1×1**. On a keyboard use **1–3** for your player, **4–6** for the opponent and **Enter** to start. Try any combination.

| Your player | How to play | Opponent | What to watch for |
| --- | --- | --- | --- |
| 1 · Cole #7 | Explode off the first step. | 4 · Wynn #4 | He crowds you after a two and drops back after a finish. |
| 2 · Lin #11 | Look for a wider green zone beyond the arc. | 5 · Bell #15 | Close the gap before he pulls up. |
| 3 · Ellis #22 | Extend around a late contest. | 6 · Vale #32 | Draw him out with a jumper. Get in front early on defense. |

1. **Attack.** Move or take the opening shot. Hold Space or Shoot and release on green. Use X or Cross to switch hands. Tap near the basket for a layup. A defender who gets in front with a hand up can force a miss.
2. **Read the defense.** If the defender steps up, drive past his hip. If he stays between you and the rim, change direction or pull up.
3. **Defend.** After a make the other player starts at the top. Stay between the ball and the rim, or hold X or Guard to follow your opponent. Movement overrides tracking. Hold Space or Contest nearby as he gathers to get a hand up.
4. **Go after a miss.** Hold B or Box out if the other player is behind you, then release to chase. If the ball is in open space, run straight to it or hold X or Chase. The first player in reach can collect it. Put back your own miss immediately. After a defensive rebound, move beyond the arc before shooting. From the lane, hold Shift + S or pull the stick down until **Clear** changes to **Shoot**.

**Dunks in both pickup games.** Get within 2.45 metres in front of the rim with a clear path. Press J for a Windmill or K for a Tomahawk, or tap the matching button. One press starts the finish. A dunk is worth 1. Opponents can dunk too, so get between them and the rim before they plant.

Our house rules award **1 inside the arc and 2 beyond it**. First to 11 or more wins. Tap the score or press P for the box score, rules and controls. Visit 3×3 or the board and choose **Resume 1×1** to return in this tab. R starts over with the same players. After the result, choose **Rematch** or **Change matchup**. Your link keeps the players. Reloading clears the score.

### Three-player Game of 21

Choose **21** and play as Cole in blue against Wynn (#4 in red) and Drew Bell (#15 in gold). Everyone plays for themselves. You start at the top. Use the same movement, shot, guard and rebound controls as in 1×1. You can leave one game paused in each mode in the same tab.

- **Hit exactly 21.** Count 1 inside the arc and 2 beyond it. At 20, step inside for the last point. If you go over, your score drops to 15 and the next player in scoreboard order starts at the top.
- **Earn a trip to the line.** A basket below 21 gives you a free throw. Hold Shoot or Space and release on green. Each make is worth 1 and earns another attempt, up to three. Make all three and you keep the ball at the top. The game ends as soon as anyone reaches 21.
- **Chase every miss.** A missed free throw ends the trip. The first player to recover the ball gets possession. A new owner clears the arc before shooting. The original shooter can try a putback right away.

Tap the score or press P for the house rules and the box score. **Shots** counts baskets from the field, **FT** counts free throws, **Reb** counts rebounds and **Pts** shows the score after any reset to 15.

### Untimed 3×3 practice

Start as Remy Cole (#7) above the arc against three defenders. Dribble as long as you like. Size up a defender to invite a screen or call one with **Z**. Press **B** for a cut. Lin and Ellis react to your dribble and the space left by the defense. Pass to either teammate and take control on the catch. Defenders follow, help and contest, but never steal the ball.

**Choose a finisher.** Start at the arc or select **Dunks** at the start of practice. Choose a player by name or press **1**, **2** or **3**. You can also open **Players** before the first move and choose **Start at the rim** on a Tide portrait. **R** resets with the same starter. Choose **Arc** to return to the three-point line.

**Keep shooting.** On a miss, hold B or Box out to work on positioning. After a make or miss, a nearby player collects the ball and passes back to you. You can move to a new spot after landing. If you follow the shot and the ball drops within reach, you can catch your own rebound for a putback. To shoot on a pass or rebound, hold Shoot while the ball is on its way. The meter starts on the catch. For a layup, let go when the button says **Release**. Let go before the catch to cancel.

There is no shot clock, buzzer, grade, automatic restart or result screen. The counter shows makes / attempts for this run. Press **H** or choose **Hide HUD** in Pause to keep just the court and shot meter. Press H again or tap the court to restore the controls. Switching windows clears held inputs and leaves practice in place.

**Check your shooting.** Tap the counter or open **Pause → Shot chart**. Shooting percentage, threes and best streak cover the whole run. The chart keeps the last 40 attempts, rings your most recent release spot and shows its timing. **How to play** lists the controls for the current device.

**Come back to a run.** Visit **Reads** or **6.4s challenge**, then choose **Resume 3×3**. Each of Vale’s three matchups keeps its own position, ball, shot chart and camera in this tab. The simulation waits while you are away. **R** or **Restart** starts over for the current matchup. Reloading or closing the tab clears all runs.

### Controls for live play

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move and sprint | WASD or arrows, hold Shift to sprint | Drag the stick, push fully to sprint |
| Choose a 1×1 matchup before play | M, then 1–3 and 4–6, then Enter | Matchup, two players, Play 1×1 |
| Crossover or double crossover | X once or twice | Tap Cross once or twice |
| Between the legs | Y | Legs |
| Hesitation | U | Hesi |
| In-and-out | I | In-out |
| Snatch-back crossover | O | Snatch |
| Behind the back | L | Wrap |
| Box out after a miss in 3×3, 1×1 or 21 | Hold B, release to chase | Hold Box out, then let go |
| Pass in 3×3 or the challenge | Q or E, as marked above each teammate | Tap the name |
| Follow the ball handler or chase a rebound in pickup | Hold X | Hold Guard or Chase |
| Contest in pickup | Hold Space close to the shooter | Hold Contest |
| Call off-ball movement in 3×3 | Z to call a screen or clear the current play | Tap Screen or Clear |
| Send a teammate to the rim in 3×3 | B to cut, slip before a pick sets or roll after it sets | Tap Cut, Slip or Roll |
| Jump shot | Hold Space and release in the green zone | Hold Shoot and release on green |
| Layup | Tap Space within 1.65 m of the basket | Tap when Shoot changes to Layup |
| Windmill within 2.45 m in front of the basket | Press J | Tap Windmill |
| Tomahawk from the same area | Press K | Tap Tomahawk |
| Change camera | C | Camera button |
| Pause or resume | P | Pause, then Resume |
| Check shooting in 3×3 | P, then Shot chart | Tap the makes / attempts counter |
| Start over | R | Restart or Play again |
| View players | V | Players before tipoff or during pause |
| Hide or show controls in practice or pickup | H | Pause → Hide HUD, tap the court to restore |
| Freeze the action in practice or pickup | F | Pause → Photo mode |

### Play off your teammates

- **Use a pick.** From the opening spot, tap Z. Watch for **Set** over Ellis. Take a quick step to the right with Shift + D, then drive with Shift + W. Wynn tries to get around the pick and Bell steps up. Throw to Ellis with E as he raises his hand on the roll. If you catch outside layup range, keep driving or time a jumper.
- **Change the read.** Press B as the screen approaches and the screener slips out early. Press B after **Set** for a roll. Drive to the other side to reject the screen. If you keep the ball, Lin can pop out for a three. Z clears the current route at any time during a live dribble.
- **Cut behind the defense.** Dribble toward a wing or press B from the top. Look for a jab toward the ball and a sprint behind the marker. Pass ahead of the cut or wait for **Seal** when the cutter holds his spot at the rim. A pass from the top to a stationary wing can also send the passer on a give-and-go.
- **Drive and kick.** Drive down the middle without calling a play. One teammate lifts behind the drive and the other drifts to the corner. A mint outline picks out an open outlet. Watch the Q and E labels as teammates trade sides.

A screen needs 3.9 m of space from the basket and a new cut needs 2.86 m. You can keep moving, shooting or passing during a play. Off-ball calls are available in untimed 3×3 only.

### Work on a move

**Watch it first.** Choose **Pause → Move guide**. Open the move name to select any of the ten chapters. The arrows skip between moves. Drag the timeline to see a single step. The speed button cycles through half, full and quarter speed. Press P to pause the guide and Escape to return. Your own game stays still until you leave the guide. Choose a chapter to bookmark it or share the link. Try [the split step](https://givtaj.github.io/next-read/?mode=3x3&view=moves&chapter=legs), [the seal and jump](https://givtaj.github.io/next-read/?mode=3x3&view=moves&chapter=box) or [a double crossover into a drive](https://givtaj.github.io/next-read/?mode=3x3&view=moves&chapter=double).

- **Change hands or sell a fake.** Go between the legs with Y. Plant one foot forward and send the bounce to the other hip. Use L to take the switch behind your back. I starts the ball toward the middle and brings it back to the same hand. Follow the fake by driving on that side.
- **Chain moves.** Tap X a second time during the first crossover to come straight back. For other combinations, wait for the upward bounce. You can call one different move ahead. The next move starts from the low catch. A pullback brakes the drive, while a second crossover loads the opposite leg. A pass, shot or dunk takes priority. If the ball is behind your back or between your legs, the meter starts when you press Shoot and the gather waits for the receiving hand.
- **Make room for a jumper.** When a defender crowds you, tap O to plant, cross and step back. Release a jumper in the green zone.
- **Seal and release.** Get between your opponent and the rebound. Hold B after a miss to turn, widen your stance and stay in the way. Use short lateral movements. The hold only works when you have position. Let go to break for the ball. In 3×3 you still get the ball back on every shot. While dribbling in 3×3, B still calls a cut, slip or roll.

- **Change pace.** Size up the guard, then hold Shift as you drive. Each player has a different rhythm. A sprint pushes the bounce farther ahead. Under pressure your player brings the ball closer to the hip and shields it with the free arm.
- **Beat the first defender.** From the top, hold Shift + W. Watch the guard drop a foot and turn to chase. Get a shoulder past his hip and keep going. If a second defender steps up, use Q or E to find the open wing.
- **Sell the crossover.** Take a step to the right with W + D. Release D, tap X and cut left with Shift + W + A. When Wynn plants toward the old hand, release A and turn up the lane. A crossover on a low bounce starts as the ball comes up. A defender with space to recover, or one who has just seen the same move, gives up less ground.
- **Read the help.** If the opposite defender leaves the corner, pass to the teammate he left. Watch the defender turn, sprint back, shorten his last steps and raise a hand. Take the catch-and-shoot jumper or use X to attack his lead foot. A defender under the rim can stay grounded with both hands high while a trailing guard jumps from the side.
- **Pull up.** Hold Space while moving. The shooter gathers on two steps, raises the ball past the brow, releases the guide hand and snaps the shooting wrist. Release in the green zone. Start a shot or pass during a crossover, even if the last dribble still has to hit the floor. The shot meter starts immediately.
- **Try the baseline.** Pass left to Lin with Q. Hold Shift + W + D to approach the end line, then release W and keep moving right. Lin shortens his step and rounds the pad. Tap Space as soon as the label changes to **Layup**. Starting outside that range still requires timing, even if your momentum carries you inside it.
- **Dunk on the move.** Use a drive or catch a pass on the roll. When the two dunk buttons appear, press **J** to plant both feet and swing the ball out wide, or **K** to drive off one foot, lift a knee and cock the ball behind the head. Press **X** or tap **Cross** to change hands before the gather. The two dunk buttons replace Screen and Cut near the rim. Shoot still gives you a choice of layup or jumper.
- **Finish inside.** Tap Space within 1.65 m. A running finish has a long last step, a push off the opposite foot and a high finger roll. A slower approach gives you a shorter scoop. Press X before the gather for a finish with the other hand. Watch the trailing defender reach late and the help defender stay down under the glass. Follow the shot for a putback.

WebGL 2 enables 3D play. Reduced motion starts with the high camera and a still setup. If the download is taking a while, **Play overhead now** opens a numbered [overhead court](public/map.mjs). This view also takes over if 3D is unavailable. You keep the same movement, passes and shots. The sound button toggles synthesized court sounds.

The [live game](public/game.mjs) uses arcade timing. A shot released in the green zone scores and a mistimed jumper hits the rim. Distance and defensive pressure narrow the timing window. Defenders plant before contesting a jumper. In 3×3 and the timed challenge, quick layups and dunks score two points and passes arrive if time permits. Rebound position affects who reaches a miss first. In 3×3 the ball always returns to you. Vale has more influence near the hoop with **Strong** selected and an intermediate setting with **Uncertain**.

In the challenge, release the ball before the horn, including on a dunk.

The [pickup rules](public/pickup.mjs) add live rebounds and contested layups. [Computer opponents](public/pickup-ai.mjs) use movement and shot inputs with reproducible variation in timing. Nobody steals the ball or draws fouls. All live modes use illustrative rules and procedural animation. No shot, rebound or score changes the solver’s demonstration probabilities.

### Play possession

The score is tied at 18. You start as Remy Cole (#7) with a guard trailing on your right. The clock waits for your first move, pass or shot. Try driving a step toward Vale, then passing to Lin in the left corner before Vale can recover. You take control on the catch. The clock runs through the gather and stops on release. The possession ends after the shot or a clock violation.

With WebGL 2, choose **Replay** on the result screen for a half-speed courtside view. Scrub to a frame, press Play to continue, or Done to return to the result. Each new timed attempt replaces the replay in memory. Untimed practice keeps no replay history. Choose **3×3 practice** or **Resume 3×3** before tipoff, in Pause or after the buzzer.

Select rim protection in Practice or Compare, then choose **Play possession** to use that matchup. Exit returns to the original board. Live makes and misses have no effect on the [expected points comparison](#one-possession-two-actions).

### Player view

Open [Players](http://127.0.0.1:4173/?mode=3x3&view=players) to inspect the six fictional players under the court lights. Drag to turn a player and tilt the camera. Use the scroll wheel, plus and minus buttons or up and down arrows to zoom. Left and right switch players. V or Escape returns to the game. Opening Players during a possession pauses play and keeps the clock, ball and matchups intact. This view requires WebGL 2.

In 3×3 practice, press **F** to freeze a move or choose **Photo mode** from Pause. Drag around any of the six players and use the same zoom controls. The camera moves in to clear the padded post and stays below the backboard and net on high angles near the basket. **Save photo** downloads a PNG without the controls. Press F again or choose **Back to game** to return to the same play or pause menu. Changing the photo subject leaves the ball with the original player.

### Practice on the solver board

Read Vale’s rim protection, then choose a finish or a pass. Your first choice locks in the route and reveals the probabilities, expected points and feedback for that matchup. **How it works** keeps the numbers hidden until you pick. Afterward, **See the math** explains the comparison. With **Uncertain**, either read can lead.

**Try again** keeps the matchup and hides the answers. Changing rim protection also starts a fresh attempt. **Reset** returns to **Strong** in the current mode. Switch to **Compare** to explore alternatives, then return to **Practice** for a fresh attempt with the same defender setting.

Use Tab to move between controls, the arrow keys to change mode or rim protection, Enter or Space to choose a play and Escape to close the dialog.

### Explore Sunset Park

In Practice and Compare the original Blender scene shows the same frozen possession in 3D. Start with **Wide** to see all six players. Switch to **Drive** for the view behind #7, **Corner** to see the passing lane from Lin’s side, or **Overhead** to check spacing.

- Drag the court or focus it and use the arrow keys to orbit. Home restores **Wide**. Camera transitions respect reduced motion.
- **Expand court** lets you make a read in the larger view. **Review** returns to the breakdown. Escape exits without changing your decision.
- **Diagram** switches to the original overhead board and keeps the selected route. Browsers without WebGL 2 or unable to load the 3D scene use this board automatically.

The camera and route illustrations are visual aids. They never affect the solver, move a player or resolve a shot.

### Compare

Choose **Reads** to open the board. **Compare** shows both values immediately and lets you change your pick at any time.

1. With **Strong** selected, choose **Finish at the rim**. Your route lights up and you give up 0.08 expected points.
2. Change Jules Vale’s rim protection to **Weak**. The finish stays selected and now leads by 0.12. All six positions, the 18–18 score and the 6.4-second shot clock stay fixed.
3. Switch to **Uncertain** and try **Kick out**. Either choice can lead. Open **See the math** to find the tipping point. **Reset** returns to the first matchup.

## One possession, two actions

Remy Cole (#7) has beaten the trailing guard. Jules Vale (#32) helps at the rim, leaving Ari Lin (#11) open in the corner. The other wing holds the weak side. These players are fictional.

| Vale’s rim protection | Finish probability | Finish, expected pts | Kick out, expected pts | Read |
| --- | ---: | ---: | ---: | --- |
| Strong | 50% | 1.00 | 1.08 | Kick out |
| Weak | 60% | 1.20 | 1.08 | Finish |
| Uncertain | 50%–60% | 1.00–1.20 | 1.08 | Depends |

- A finish is worth `2 × P(make at the rim)`.
- A pass reaches Lin 90% of the time. Given a catch, Lin makes 40% of threes. That gives `0.90 × 0.40 × 3 = 1.08` points, including a 10% turnover risk.
- A finish breaks even at `1.08 ÷ 2 = 54%`. An exact match is a tie. A range that includes the threshold leaves both reads in play. The range is a sensitivity check, with no assumed distribution.

The [fixture and solver](public/solver.mjs) use hand-picked probabilities for this example. The score, positions and clock in the [possession](public/possession.mjs) provide context. Only the help defender’s trait changes a probability. The solver ranks decisions before the outcome and never samples a make or miss.

### Limits of the comparison

This is a one-step comparison using conventional 2- and 3-point shots. Three players per side describes the lineup. FIBA 3x3 scoring does not apply. Misses and failed passes end the play with zero. There are no fouls, free throws, rebounds, clock violations, defensive responses, or continuations. The objective is expected points. Win probability may favor a different decision.

No real player estimates, trained or calibrated models, or Nash equilibrium claims are involved. A higher number only means a better read **under these assumptions**.

## Package a release

Only distribution needs this step. From the project root, run `npm run release`. The [packager](scripts/release.mjs) uses the [server’s allowlist](server.mjs) for both the static site and the download.

- Upload the **contents** of `output/v0.6.0/site/` to a static host. Keep all filenames and serve `.mjs` as JavaScript. Subdirectories work. Online play also needs a [room service configured for the site origin](rooms/README.md). The loader accepts the compressed mesh as a plain file or with HTTP gzip encoding.
- Share `next-read-0.6.0.zip` for the HTML game plus [guide and credits](docs/PLAY.txt), or send `next-read-0.6.0.html` on its own. The HTML bytes match the file inside the ZIP.
- In `output/v0.6.0/`, run `shasum -a 256 -c SHA256SUMS` to verify the two downloads and `unzip -t next-read-0.6.0.zip` to check the archive.

The site and standalone HTML include the same `next-read-build` meta tag. Its SHA-256 identifies the public input files. The ZIP also includes the guide, so use the download checksums for exact file identity. The packager writes local files only.

## Verification

The [room tests](test/rooms.test.mjs) cover the invite, independent gamepads, scoring, prediction, reconnects, expired links, third-player rejection, traffic limits and rematches. Run `node checks/room-run.mjs 2 20261228` to simulate two full games in each online mode, or `node checks/clearance.mjs rooms` to check the animated players and the ball during shared possessions. [Browser verification for online games](rooms/README.md#verify-in-a-browser) covers two separate profiles, touch, reconnecting and returning to practice.

`npm test` exercises the fixture and deterministic engine, including name invariance, the matchup flip, ties, uncertainty and invalid probabilities. Separate tests cover the live modes, catch-and-shoot timing, automatic rebounds, shot clock, camera framing, the exported Blender mesh, planted feet, finger contact, jumps and replay. Movement checks follow the ball through a turn, a low pickup, a crossover past a defender, a bank and a direct finish. The [defense checks](test/defense.test.mjs) cover the delayed first step on both hands, a planted recovery, help rotation, a closeout after a pass and a timed rebound. The [team checks](test/team.test.mjs) cover set screens, slips, rolls, pops, backdoor cuts, give-and-go passes, spacing on drives, instant passes off a slip, low pickups and catches in stride. They also take the first open pass on 66 drives from either side, with and without a crossover, to verify that the moving receiver can still shoot a three at the catch. The [motion checks](test/motion.test.mjs) check the screener’s shoes, folded arms and receiving hand. They also track the wrist as a defender closes out, check that the hand comes down over the first stride if the receiver drives and verify that the helper’s shoes stay planted during a vertical contest.

The [release tests](test/release.test.mjs) cover links under HTTP and file URLs, the server allowlist, mesh decompression, embedded modules and ZIP integrity. The [practice tests](test/practice.test.mjs) check the shot location before a rebound, whole-run stats, a 40-shot window and resuming a pass in flight.

Run `node checks/continuous.mjs 10000 62024` for an optional [practice endurance check](checks/continuous.mjs). The arguments are the shot count and a repeatable input seed. It mixes passes, sprints, crossovers, early and late shots, layups and shots on the catch. It checks that possession returns, the counter remains accurate and the same six players and ball stay in the session. Use `node checks/continuous.mjs 10000 20261228 dunks` for both dunks mixed with cuts, screens, shots and return passes. Use `node checks/continuous.mjs 10000 20261225 team` to mix in screen calls, cuts, slips, rejected picks and passes out of those plays.

The [ball-handling tests](test/handles.test.mjs) cover both hands, a planted split step, combo input, interrupted moves, contests, box outs that change possession and automatic returns. Run `node checks/continuous.mjs 10000 20261228 handles` for repeated 3×3 shooting and passing with every dribble and box outs. Run `node checks/pickup-run.mjs 25 20261228 handles` to mix them into 1,000 full pickup games. Run `node checks/clearance.mjs handles` for contact checks across all nine duels, the move guide and passes, pull-ups and dunks called during a protected switch.

Run `node checks/clearance.mjs chains` to play all 37 ordered pairs of moves from seven starts, including diagonal sprints, both hands and 3×3 traffic. The check follows the ball through 560 catches, checks the receiving palm and support shoe and tests the skinned players for overlaps on the drive. The [motion tests](test/motion.test.mjs) compare a counter to the same drive without one, follow both players through shoulder contact and queue another shot directly off a jumping rebound with each practice shooter.

Run `node checks/clearance.mjs` to check the [footwork](art/footwork.mjs), [finishing](art/finishing.mjs), [defense](art/defense.mjs) and [teamwork](art/teamwork.mjs) sequences, four timed plays, a corner pass past a recovering defender, a baseline drive and tight changes of direction under the rim. It covers both shoulders of a set screen, passes off a slip, a pop, a dribble toward a wing and a crossover, plus a rebound in traffic. It also runs the same three-shot keyboard sequence at steady and uneven frame intervals and checks every partial physics step. The [check](checks/clearance.mjs) deforms the shipped meshes at every simulation step. It checks each player pair for overlapping triangle bounds, soles against the ground, and players against the ball and basket. It also checks for intersections between selected parts of the same player, including the forearm and jersey, fingers and thighs, and left and right shoes. The dunk checks exercise all three players with each hand on each finish, a full-speed baseline plant and a continuous three-dunk run. At release, the nearest vertex must be on the shooting hand. The ball check allows 1 mm of fingertip compression. The results cover the sampled plays.

The [pickup tests](test/pickup.test.mjs) cover both sides of 1×1, body contact, contested shots, putbacks, clearing a defensive rebound and camera framing. They also cover all three players taking shots, free throws, possession after three makes, going over 21 and winning on a field goal or free throw. Run `node checks/clearance.mjs pickup` to check the animated players and ball through drives, crossovers, dunks by all three players, contests, set shots and changes of possession.

The [lineup tests](test/lineup.test.mjs) cover the nine duels, player differences, URL handling and wins by either side. Run `node checks/clearance.mjs duels` to check both dunk styles with each hand in every pairing. For a longer [game simulation](checks/pickup-run.mjs), run `node checks/pickup-run.mjs 25 20261228`. Each round plays 36 duels and four games of 21 to completion with different guarding, release and contest inputs. Each miss must have exactly one rebound.

For an optional browser check, keep `npm start` running on the default port. In a second terminal with WebGL 2 enabled in Chrome and Playwright CLI available, run the following from the project root. The [check](checks/browser.js) exercises both modes, both reads, all three matchups, keyboard navigation, camera controls, expanded play, reset and the math dialog at 1366, 390 and 320 pixels wide. It checks that Practice hides the answer before a pick, locks the first choice and clears feedback on retry. It also simulates an incomplete mesh download to verify the diagram fallback.

```sh
playwright-cli -s=nextread open http://127.0.0.1:4173/ --browser=chrome
playwright-cli -s=nextread run-code --filename=checks/release.js
playwright-cli -s=nextread run-code --filename=checks/startup.js
playwright-cli -s=nextread run-code --filename=checks/browser.js
playwright-cli -s=nextread run-code --filename=checks/play.js
playwright-cli -s=nextread run-code --filename=checks/touch.js
playwright-cli -s=nextread run-code --filename=checks/team.js
playwright-cli -s=nextread run-code --filename=checks/pickup.js
playwright-cli -s=nextread run-code --filename=checks/lineup.js
playwright-cli -s=nextread run-code --filename=checks/dunk.js
playwright-cli -s=nextread run-code --filename=checks/handles.js
playwright-cli -s=nextread run-code --filename=checks/moves.js
playwright-cli -s=nextread close
```

The [release check](checks/release.js) uses the current page’s address. Run it at a static site's root or open the extracted HTML and run it there to check the same flow offline. It checks a make, a miss, the chart, switching to the challenge during a pass, separate matchups, reset, a fast return and reload. The [startup check](checks/startup.js) needs HTTP. It stalls the mesh transfer on desktop and phone, then exercises graphics loss and recovery when the test browser supports it.

The [live check](checks/play.js) exercises keyboard and pointer movement, player rotation and zoom, changing hands, passing, shooting, matching paused clocks, replay, restart and return to the solver at the same widths. It opens untimed practice directly and from the board, drives past the guard, takes a layup and a left-handed putback, crosses back and kicks out through help, tests consecutive catches and shots, checks photo mode, HUD visibility and focus loss, and waits for automatic return passes. It also checks the overhead fallback at 320 pixels. Both checks deliberately trigger a warning for their fallback cases.

The [dunk check](checks/dunk.js) also runs at a site root or on the standalone game. It changes players from the court and the roster, freezes and resumes a dunk, switches modes mid-gather, crosses to the other hand, takes two dunks in a row and checks the chart, controls and saved start link. It covers keyboard and emulated touch.

The [teammate check](checks/team.js) uses keyboard and emulated touch at desktop, phone and landscape widths. It exercises a pick-and-roll into a layup, a wave-off, a backdoor catch, a pass to an open corner and the calls with the HUD hidden. It checks control spacing and confirms that a timed possession ignores these calls.

The [pickup check](checks/pickup.js) uses the current site or offline file. It exercises keyboard and touch, the 3D and overhead courts, switching sides, pausing during a shot, resuming after visiting the board, the math dialog and reset. It checks a dunk and the next possession in each game, plays both to a win and rematch, keeps them separate in one tab and tests a visit to the board between free throws.

The [matchup check](checks/lineup.js) uses the site or offline game to pick players, cancel, open bookmarked matchups, dunk, defend and resume with the right players and score. It checks the portraits in 3D and jersey numbers in the overhead fallback.

The [handles check](checks/handles.js) exercises desktop and two-thumb combinations, shooting on a wrap, sealing a defender and clearing the arc. The [guide check](checks/moves.js) checks every chapter, playback controls, keyboard shortcuts, the direct link and returning to a live dribble or a game in progress. Both work on the site and offline.

The [touch check](checks/touch.js) uses Chrome’s mobile emulation to drive with one thumb and finish with the other on a layup and a dunk, pass while dribbling, switch hands, take consecutive shots, try photo mode, hide and restore controls and rotate the phone. The checks use `@playwright/cli` 0.1.26. To run without a global CLI, replace `playwright-cli` in each command with `npx --package @playwright/cli@0.1.26 playwright-cli`.

### Editing the 3D scene

Running the app only needs Node. The browser uses a prebuilt [mesh](public/sunset.bin.gz) and a small [WebGL 2 renderer](public/renderer.mjs). To regenerate the asset after changing coordinates or artwork, use Blender with Node on your path. From the repository root, run the following command, tested with Blender 5.2.1.

```sh
blender -b --factory-startup --python-exit-code 1 --python art/build.py -- --blend --still
```

The [generator](art/build.py) reads the roster and timed starting position from [possession.mjs](public/possession.mjs). The [art guide](art/README.md) covers editing the six rigs, regenerating assets, checking the animated Blender take and sourcing the CC0 character data. The optional `--blend` flag saves `output/sunset.blend` with editable animation. The **Ellis vs Vale** and **Game of 21** markers take you to the two pickup sequences. The **Moves · Hesitation** marker starts the [ten-chapter move guide](public/moves.mjs). Add `--still` to render `output/drive.png` with Cycles. Local working files stay in the ignored output directory.

The [game](public/game.mjs) advances in steps no larger than 1/120 second. [Ball movement](public/ball.mjs) models the push, free bounce, catch and spin. It limits how far a bounce can get from the hand during a sharp turn. [Footwork](public/motion.mjs) keeps contacts in court coordinates. [Animation](public/animation.mjs) places the joints and fingers relative to the moving ball, and [camera tracking](public/camera.mjs) follows the player and rim. The WebGL renderer deforms the same skinned geometry in the shadow, reflection and main rendering passes.

[Teammate movement](public/offense.mjs) reads the dribbler’s movement and the available passing lanes. One teammate can use the lane at a time. A screener turns, lowers his hips and plants both feet before the pick holds. After a cut, the receiver briefly seals or clears out. Passes lead moving targets, even when the pass and the call to slip arrive together. A crowded passing lane can prompt an overhead release. These are authored reactions for the fictional roster.

[Defensive movement](public/defense.mjs) uses each player’s position, facing, momentum and recent reaction to a fake. The on-ball defender reads the exposed ball and the loaded leg. A beaten guard opens his hips to recover alongside the drive. In 3×3 the nearest available weak-side helper gets priority on a drive, with a bias toward Vale. The third defender shades both passing lanes. A kick-out gives the defense a short reaction delay before the closeout. If the receiver drives, the defender turns his feet first and lowers the high hand through the stride. These are authored tendencies for the fictional roster.

[Contact](public/contact.mjs) lets a dribbler keep moving along a defender’s side. When the ball handler lowers the inside shoulder, the guard shortens the near arm swing to leave room for the shielding forearm. Players shorten a step before it lands on another shoe and leave room for the next bounce. Under the backboard a defender checks for space before jumping. A grounded helper braces through the shot before chasing the rebound. A box out needs a planted foot and inside position. On release the rebounder projects where the ball will drop. An uncontested miss in front can lead to a jump, with the player’s reach and elevation determining when the hands close. A rebounder can also gather a low carom on the move and shorten a return pass to a handoff. In timed play the rebounder can hold the ball until the replay ends. Only untimed practice feeds it back for the next shot.

[Dunks](public/dunk.mjs) use a two-step gather from the current velocity, a jump under gravity adjusted for standing reach and an open path past the rim on landing. [The two hand paths](public/animation.mjs) meet the ball over the basket. The rim flex, net swing and impact sound follow the release and the downward flight. The [Blender take](art/dunks.mjs) uses the same controls to finish with all three players in succession.

The follow camera moves closer in the lane, rises over a trailing defender and widens for a screen, cut or long bounce. The high camera stays fixed. Switching views keeps the same movement directions.

Movement and contact are approximations. The dribble stays under player control, and the timing rules determine the shot result before the game selects an arc. These rules and the paths through the defense have no effect on the solver’s demonstration probabilities.

## Next milestone

**Two-device playtest.** Have two people on different networks share a link and play through a rematch. Check both scoreboards after a rebound and a reconnect. Try the same invite flow with two bots on a phone. Record any delay between releasing a shot and seeing the result.

**Solo playtest.** Watch new players try two linked moves, make room for a jumper and win a rebound without coaching. Check whether the guide helps them time a box out and clear the arc. Try the same sequence on a phone and a keyboard. In practice, check whether players can find the rolling teammate, take a second shot and return after the challenge. Review the available reads with coaches before showing outcomes.

## Research path

1. Ask coaches to independently label plausible actions and explain when they disagree. Keep the shot outcome hidden during review.
2. With licensed tracking and event data, align ball position, assignments, help timing, pass lanes, shots and outcomes. Confirm usage and redistribution rights before ingestion. Keep raw records outside this public repository.
3. Estimate pass completion, make given catch and contested finishing separately. Hold out entire games and compare calibration and error against constant and simple context-only baselines. Report sample sizes and uncertainty. Outcomes for actions a player never took remain unobserved, so validate alternative reads with coaches before offering advice.

## References

[HoopRead](https://hoopread.com/) demonstrates timed reads with feedback. [VReps](https://vreps.tech/en) connects play diagrams to 3D practice. The [databallr Iso changelog](https://databallr.com/iso/changelog) is a reference for basketball game mechanics.

[Jutamulia and Hosoi’s Expected Action Value paper](https://journals.sagepub.com/doi/full/10.1177/22150218251325018) evaluates immediate shot and pass options using tracking data. The [databallr EPV prototype](https://github.com/databallr/epv-model#local-epv-model-and-play-viewer) reports that its possession value predictions failed to beat a constant baseline overall across ten held-out-game evaluations. That result motivates baseline checks. None of these references supplies this demo’s probabilities, code or assets.
