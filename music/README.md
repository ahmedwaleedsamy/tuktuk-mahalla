# Music — توك توك المحلة

Built-in playlist tracks, shipped in this folder. All are **CC BY 4.0**
(attribution only, commercial use allowed). The game credits each track on
the start screen, in the settings panel, and in the main README.

| File | Track | Artist | Length | Size |
|---|---|---|---|---|
| `desert-city.mp3` | Desert City | Kevin MacLeod | 1:29 | 3.5 MB |
| `ibn-al-noor.mp3` | Ibn Al-Noor | Kevin MacLeod | 3:38 | 3.3 MB |
| `return-of-the-mummy.mp3` | Return of the Mummy | Kevin MacLeod | 2:50 | 2.6 MB |
| `wandering-desert-caravan.mp3` | Wandering Desert Caravan | BudgetPixel | 0:55 | 0.9 MB |

Sources: Kevin MacLeod tracks from
[incompetech.com](https://incompetech.com/music/royalty-free/) (ISRC
USUAN1100564 for Desert City); Wandering Desert Caravan from
[budgetpixel.com](https://budgetpixel.com/background-music/wandering-desert-caravan-692b2a74)
(converted from the shipped 44.1 kHz WAV to 128 kbps MP3).

## Attribution (copy this if you reuse the tracks)

- "Desert City" by Kevin MacLeod (incompetech.com) — CC BY 4.0
- "Ibn Al-Noor" by Kevin MacLeod (incompetech.com) — CC BY 4.0
- "Return of the Mummy" by Kevin MacLeod (incompetech.com) — CC BY 4.0
- "Wandering Desert Caravan" by BudgetPixel (budgetpixel.com) — CC BY 4.0

## What is NOT here, and why

- **No Hamo El-Marshdy, no Hamo El-Geld.** Both are copyrighted commercial
  artists; shipping their recordings in a public repo would be
  redistribution without a licence (DMCA risk). See `music-research.md`.
- **No "African Desert" by Sascha Ende** (CC BY 4.0, ende.app song 12885):
  ende.app requires a free account to download and blocks automated
  downloads (Cloudflare). Ahmed can download it himself from
  https://ende.app/en/song/12885-african-desert and drop it here as
  `african-desert.mp3` — then add one line to the `PLAYLIST` array in
  `game3.js` and one credit line (African Desert — Sascha Ende, ende.app,
  CC BY 4.0).

## Adding a track

Only add tracks you have the right to redistribute (CC BY / CC0 / your own
work). Keep MP3s small (128 kbps is plenty for game music, ideally <5 MB),
then add an entry to `PLAYLIST` in `game3.js` and a credit line here, in
the start-screen credits in `index.html`, and in the main README.
