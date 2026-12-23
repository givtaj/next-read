# Working on Next Read

Start with the [README](README.md) for the scenario, model limits and [next milestone](README.md#next-milestone). Keep the README, source and checks in this repository current together.

- Run `npm test` and `npm start` from the repository root with Node.js 20+. There is no dependency installation or build step.
- Keep the probability fixture and deterministic comparison in `public/solver.mjs`, separate from the roster and geometry in `public/possession.mjs` and the UI in `public/app.mjs`. Serve new local assets explicitly in `server.mjs`.
- Preserve the controlled comparison. Changing Vale’s rim protection alone should flip the preferred action. Renaming the players should leave values unchanged. Show both reads when a range includes break-even.
- Compare unrounded expected values. Keep decision feedback independent of makes and misses. Mark demonstration probabilities clearly and document any changes in assumptions.
- Add regression cases to `test/solver.test.mjs` for model changes. For interface changes, exercise the actual page at desktop and mobile widths, including keyboard controls, reset and the math dialog. See [browser verification](README.md#verification).
- This repository is public. Keep personal paths, credentials, private code, raw tracking data and unlicensed media out of commits. Use original fictional examples.
