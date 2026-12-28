# Sunset Park artwork

The checkout includes the offline player data, the web assets and the Blender generator. Play the standalone HTML offline, or use Node.js to run the checkout. The six athletes and two teams are fictional.

## Rebuild or edit the scene

Run from the repository root with Node.js 20+ and Blender 5.2.1 on your path.

```sh
blender -b --factory-startup --python-exit-code 1 --python art/build.py -- --blend --still
blender -b output/sunset.blend --python-exit-code 1 --python art/check.py
```

- [build.py](build.py) writes the indexed, compressed mesh, [joint data](../public/rig.json) and jersey print sheet. Keep these together with [heads.jpg](../public/heads.jpg). Omit `-- --blend --still` for the web export alone.
- `--blend` saves `output/sunset.blend` with packed textures, armatures, vertex groups, editable animation curves, a basketball and animated cameras. `--still` adds a Cycles render at `output/drive.png`. Save any manual edits under another name before regenerating.
- Open the Blender file and press Space to play. The **Drive**, **Crossover** and **3x3 Practice** timeline markers switch cameras. Each `Athlete` armature has 50 bones, including 30 finger segments. Each skinned `Player` mesh also has **Blink** and **Breath** shape keys. The ball has its own rotation and flight curves.
- [take.mjs](take.mjs) samples the timed possession, wide practice view, five half-speed practice runs, two pickup sequences and the move guide at 30 fps. The camera, ball and six players share the same simulation timeline.
- [footwork.mjs](footwork.mjs) sets up the first run. Jump to **Handle** for a close view of the dribble, **Change hands** for the crossover, **Pull-up** for the shot or **Off the glass** for the layup.
- [finishing.mjs](finishing.mjs) follows all three teammates in one continuous run. **Attack the gap** starts Cole’s drive. **Switch hands** follows Lin’s catch and left-handed finish. **Right baseline** follows Ellis past his defender. Both wing cameras keep the closeout in view as the receiver attacks the lead foot. Each sequence uses the movement and shot inputs available in the game.
- [defense.mjs](defense.mjs) follows the other side of two consecutive attacks in 3×3 practice. Jump to **Square up** for the opening stance, **Jab and plant** for Wynn’s wrong-footed step, **Pursuit** to watch the recovery, **Low help** for the two different contests and **Close out** for Vale’s run back to Lin. **Secure the board** follows the rebound through the return pass.
- [teamwork.mjs](teamwork.mjs) follows one continuous three-shot run using the live game inputs. **Plant both feet** shows Ellis setting a screen. **Roll to the rim** follows him through the defense. **Backdoor cut** and **Catch in stride** show Cole’s cut and running finish. **Lift and drift** and **Find the corner** follow the drive that frees Lin for a three.
- [dunks.mjs](dunks.mjs) follows all three dunkers with the in-game camera. Start at **Free the roller** or jump to **Ellis · Tomahawk**, **Lin · Windmill** or **Cole · Tomahawk**. The first comes off a roll, the second off a left-hand crossover and the third from the baseline. The hoop and net have editable **Flex** keys. **Swing** follows impact and the six **Stretch** keys follow the ball through the net.
- [pickup.mjs](pickup.mjs) adds two half-speed sequences. **Ellis vs Vale** shows Ellis turning the corner into a left-handed windmill. At **Guard Vale** control stays with Ellis as Vale brings the ball back down the lane. **Game of 21** follows Cole from a two-pointer to the line. Jump to **Live miss** for the rebound, **Clear the arc** for the change of possession and **Hands up** for the contest. The other players are hidden in both the viewport and the render. Bell wears gold only in 21.
- [moves.mjs](../public/moves.mjs) drives both the in-game guide and the last ten markers in Blender. Start at **Moves · Hesitation** to see a full game sequence with Cole and Bell. Check **Moves · Between the legs** for the split step, **Moves · Behind the back** for the wrist roll, **Moves · Box out** for the reverse pivot, jump and landing, **Moves · Double crossover** for the low return bounce and the tracking shot as Cole slips past Bell, and **Moves · Windmill** for the finish. The guide uses the game’s controls and camera paths.
- [studio.py](studio.py) converts the sampled world transforms to Blender’s parent space. [check.py](check.py) checks every saved frame against fresh samples, including the ball, visibility of all six rigs, the active players’ bone transforms and facial shape keys, Bell’s colours, the spring response of the rim and net, and the close-up camera’s direction, lens and focus distance.
- Blender uses Cycles materials and lights. WebGL adds its own lighting, shadows, surface detail, facial hair, eye motion, wet court reflections and per-vertex net stretch. Blender averages the stretch around each row of knots. A frame from each renderer will differ in appearance.

[anatomy.py](anatomy.py) fits each sculpt to the game skeleton. [players.py](players.py) assembles the ball, uniforms and actors with [heads.py](heads.py), [jersey.py](jersey.py), [footwear.py](footwear.py) and [ink.py](ink.py). The court and surrounding block come from [court.py](court.py) and [neighborhood.py](neighborhood.py). The browser uses [offense.mjs](../public/offense.mjs) for teammate routes, [defense.mjs](../public/defense.mjs) for reactions and rotations, [motion.mjs](../public/motion.mjs) for contacts and attention and [animation.mjs](../public/animation.mjs) for joint placement. The animation is procedural.

## Character data and credits

The base topology, sculpt targets, expression offsets, joint locations and game rig weights are graphical assets from the MakeHuman community’s MPFB project. They are released under CC0 1.0. See the [upstream asset license](https://github.com/makehumancommunity/mpfb2/blob/30c159e4632ce72a6c0c6ec9650987cf432608cc/LICENSE.md) and [CC0 dedication](https://github.com/makehumancommunity/mpfb2/blob/30c159e4632ce72a6c0c6ec9650987cf432608cc/LICENSE.ASSETS.md). The base mesh credits Data Collection AB, Joel Palmius, Jonas Hauquier and the MakeHuman Team.

Four adult head maps come from the CC0 edition of the [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html). The source skin directories are `young_african_male`, `young_asian_male`, `young_caucasian_male` and `middleage_african_male`. The shipped atlas packs only the head regions. Limbs, accessories and kit use their own materials.

[prepare.py](prepare.py) reads selected data files directly. It blends six individual adult sculpts, retains the geometry needed under the uniforms, remaps the weights, and packs the facial data. The game uses no MPFB program code, real player scans, motion capture or licensed sports branding.

## Optional source preparation

Only repeat this step to change the sculpts or regenerate [anatomy.json.gz](anatomy.json.gz) and [heads.jpg](../public/heads.jpg) from the upstream archives. The script checks both SHA-256 digests before extraction. No Blender add-on installation is needed. The archives belong in the ignored `output` directory.

```sh
mkdir -p output/reference
curl -fL https://codeload.github.com/makehumancommunity/mpfb2/tar.gz/30c159e4632ce72a6c0c6ec9650987cf432608cc -o output/reference/basis.tgz
curl -fL https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip -o output/reference/system.zip
blender -b --factory-startup --python-exit-code 1 --python art/prepare.py -- output/reference/basis.tgz output/reference/system.zip
blender -b --factory-startup --python-exit-code 1 --python art/build.py
```
