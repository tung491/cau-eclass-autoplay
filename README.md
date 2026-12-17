# CAU eClass lecture autoplay (2x)

Tampermonkey userscript for `eclass3.cau.ac.kr` (Canvas + LearningX). It plays every lecture video in the configured courses in order, muted at 2x speed. It skips lectures that are already complete and moves on to the next lecture when a video ends.

## Install
1. Install the [Tampermonkey](https://www.tampermonkey.net/) extension.
2. Allow user scripts: open `chrome://extensions`, click **Details** on Tampermonkey, and turn on **Allow User Scripts**. On Chrome versions before 138, turn on **Developer mode** (top right of `chrome://extensions`) instead. Without this, Tampermonkey scripts do not run.
3. Create a new script, paste `cau-eclass-autoplay.user.js`, save.
4. Open eclass3.cau.ac.kr and click **Start** in the panel at the bottom right.

## Configure
Edit `COURSES` (Canvas course IDs) and `SPEED` at the top of the script. The site only counts attendance at 2x speed or less.

## How it works
- The top page (eclass3) builds the queue from the Canvas modules API and saves its progress in localStorage. It opens each lecture page and sends a start signal to the player iframe.
- The player frame (ocs.cau.ac.kr) clicks play, mutes the video, keeps the speed at 2x and accepts resume prompts. When the video ends it reports back to the top page.
- If no end signal arrives, the top page moves on after the lecture's runtime at 2x plus 3 minutes.
