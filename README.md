# Trapbook

**[Open the live app](https://sashun8.github.io/trapbook/)**

![Trapbook showing a finished Légal's Mate](docs/desktop.jpg)

A browser app that teaches ten famous opening traps. To run it, download this repo (**Code**, then **Download ZIP**), unzip it and open `app/index.html` in a browser. No install, no account, no network.

You play the side that sets the trap. The first time, arrows show each move with the reason for it. After that you play it from memory. A wrong move goes on the board, gets a one-line reason, is taken back, and is crossed out on the score sheet. A trap you miss, or use a hint on, comes back in 10 minutes. A clean one comes back after 1, 3, 7, 16, then 35 days.

**Traps:** Légal's Mate, Petrov queen trap, Caro-Kann smothered mate, Tennison Gambit, Englund Gambit, Blackburne Shilling, Elephant, Lasker, Noah's Ark, Fishing Pole.

## How the chess is checked

`node --test tests/*.test.js` (Node 20 or newer, nothing to install)

- Every move of every line is replayed by chess.js and must match its notation exactly.
- "Checkmate on move N" must be mate on that move. "Wins the queen" is counted from the final position after the opponent's best capture.
- Where the app says there is no escape, every legal reply is tried.
- Moves named in the wrong-move notes are replayed too, and all legal wrong moves must get a short reason.

`tests/engine-check.js` compares the lines with Stockfish (not included). It corrected one trap: in the Blackburne Shilling the losing move is 5.Nxf7, not 4.Nxe5.

`tests/play-all.browser.js` plays all ten traps through the real board.

## Files

`app/traps.js` lines and explanations, `app/trainer.js` judging and scheduling (no page code), `app/ui.js` board and input, `app/vendor/chess.js` rules.

## Credits

- Rules: [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 by Jeff Hlywa, BSD-2-Clause. Notice kept at the top of the file.
- Pieces: Cburnett and Rfc1394 on Wikimedia Commons, adapted by shaack for cm-chessboard, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Split into single files here, under the same licence.

## Limits

The app only knows these lines; it is not a chess engine. Several of these traps are risky against good play, and each one shows the better reply at the end. Progress stays in this browser.

App code is MIT licensed. The pieces and chess.js keep their own licences above. Built with AI coding tools.
