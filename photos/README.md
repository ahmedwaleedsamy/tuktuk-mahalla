# Photos — توك توك المحلة

Drop **your own** El Mahalla photos here and the game will use them.
Nothing is shipped in this folder by default — and deliberately so.

## Why this folder is empty

The landmark photos found during research (`landmarks-photos.md`) are all
© their publishers (press sites, listing sites, portfolios). No
CC-licensed photos of these landmarks were found, so none were downloaded
or shipped. Ahmed will shoot his own photos of El Mahalla streets and
landmarks and drop them here.

## File names the game looks for

| File | Used for | Notes |
|---|---|---|
| `photos/start-bg.jpg` | Start-screen background | Any landscape photo; the game dims it with a dark overlay so the menu text stays readable. Must be a `.jpg` with exactly this name. |
| `photos/billboard.jpg` | In-3D billboard beside the road at the spawn point | Landscape, roughly 16:9. Shows on a 6 × 3.5 m board facing the road. Reposition it by editing the `BILLBOARD_*` constants in `game3.js` (search for "optional photos"). |

If a file is missing, the game silently falls back to the default look —
no error, no broken image.

## Rules

- Only put photos here that Ahmed shot himself, or that he has explicit
  permission / a free licence to redistribute. The repo is public.
- Keep files small (resize to ~1600 px wide, quality ~80 JPG) so the
  GitHub Pages load stays fast.
- Don't commit other people's photos, screenshots from Google Maps, or
  press photos.
