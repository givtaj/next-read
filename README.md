# Next Read

**Should you finish or kick out when help arrives?** Change one defender’s rim protection on the same 3-on-3 drive and see which decision has the higher expected point value.

![Next Read showing a frozen drive, two routes, and the expected value of each choice](docs/next-read.png)

## Run locally

Use Node.js 20+ and npm. The app and unit tests need no installation, build, account, or external data.

```sh
npm test
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173/). Use `PORT=4174 npm start` if that port is busy. Stop with Ctrl+C.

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

### Limits

This is a one-step comparison using conventional 2- and 3-point shots. Three players per side describes the lineup. FIBA 3x3 scoring does not apply. Misses and failed passes end the play with zero. There are no fouls, free throws, rebounds, clock violations, defensive responses, or continuations. The objective is expected points. Win probability may favor a different decision.

No real player estimates, trained or calibrated models, or Nash equilibrium claims are involved. A higher number only means a better read **under these assumptions**.

## Verification

`npm test` exercises the browser’s actual fixture and deterministic engine, including name invariance, the matchup flip, ties, uncertainty and invalid probabilities.

For an optional browser check, keep `npm start` running on the default port. In a second terminal with Chrome and Playwright CLI available, run the following from the project root. The [check](checks/browser.js) exercises both reads, the three settings, keyboard navigation, feedback, reset and the math dialog at 1366, 390 and 320 pixels wide.

```sh
playwright-cli -s=nextread open http://127.0.0.1:4173/ --browser=chrome
playwright-cli -s=nextread run-code --filename=checks/browser.js
playwright-cli -s=nextread close
```

The check was tested with `@playwright/cli` 0.1.26. To use it without a global CLI, replace `playwright-cli` in each command with `npx --package @playwright/cli@0.1.26 playwright-cli`.

## Next milestone

**02 · Practice mode** is proposed. Let the player commit to a read before revealing probabilities, values and feedback. Keep the current comparison view available. A matchup change should start a fresh attempt in practice mode. Reuse the same solver, preserve the ambiguous case and verify the reveal and reset at both desktop and phone widths.

## Research path

1. Ask coaches to independently label plausible actions and explain when they disagree. Keep the shot outcome hidden during review.
2. With licensed tracking and event data, align ball position, assignments, help timing, pass lanes, shots and outcomes. Confirm usage and redistribution rights before ingestion. Keep raw records outside this public repository.
3. Estimate pass completion, make given catch and contested finishing separately. Hold out entire games and compare calibration and error against constant and simple context-only baselines. Report sample sizes and uncertainty. Outcomes for actions a player never took remain unobserved, so validate alternative reads with coaches before offering advice.

## References

[HoopRead](https://hoopread.com/) demonstrates timed reads with feedback. [VReps](https://vreps.tech/en) connects play diagrams to 3D practice. The [databallr Iso changelog](https://databallr.com/iso/changelog) is a reference for basketball game mechanics.

[Jutamulia and Hosoi’s Expected Action Value paper](https://journals.sagepub.com/doi/full/10.1177/22150218251325018) evaluates immediate shot and pass options using tracking data. The [databallr EPV prototype](https://github.com/databallr/epv-model#local-epv-model-and-play-viewer) reports that its possession value predictions failed to beat a constant baseline overall across ten held-out-game evaluations. That result motivates baseline checks. None of these references supplies this demo’s probabilities, code or assets.
