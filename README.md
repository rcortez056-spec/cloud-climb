# Cloud Climb

A 60-second browser game for an event booth. Hop from cloud to cloud and climb as high as you can before the timer runs out.

Built for the **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026**.

## Play

Open `index.html` in a browser. There's no install and no build step.

- **Keyboard:** `←` / `→` (or `A` / `D`) to steer. `Space` or `Enter` starts a run.
- **Touch:** hold the left or right half of the screen.
- You bounce automatically when you land on a cloud. Steer through the sides of the screen to wrap around.
- Your score is the best height you reach, in metres. The run ends when the 60 seconds are up or when you fall off the bottom.
- Clouds get smaller, further apart and start drifting the higher you go.
- A top-10 score lets you enter a name. Press **Next player** to go back to the start screen for the next person.

**Booth staff:** press `Shift+C` on the start screen to clear the leaderboard (it asks you to confirm).

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page and screens |
| `style.css` | Layout and styling |
| `game.js` | Game logic: physics, clouds, timer, score, leaderboard. No DOM, so it can be tested. |
| `main.js` | Input, drawing on the canvas and screen changes |
| `test/game.test.js` | Tests for `game.js` |

## Tests

You need Node.js 18 or newer. There are no dependencies to install.

```sh
npm test
```

This runs `node --test`. You can also run `node --test test/` directly.

## Limits

- The leaderboard lives in this browser's `localStorage`. It isn't shared between devices or browsers, and clearing site data wipes it. In private windows or where storage is blocked, scores only last until the page is closed.
- Anyone at the device can clear the leaderboard with `Shift+C`, and scores can be edited through the browser's dev tools. It's meant for a friendly booth, not for prizes that need to be cheat-proof.
- Names are limited to 10 letters, digits and spaces. There's no profanity filter.
- No sound, no pause, and no gamepad support.
- Touch steering is left/right halves only. There's no tilt control.
- Only the logic in `game.js` is unit tested. Drawing and input in `main.js` were checked by hand in a browser.

## License

[MIT](LICENSE)
