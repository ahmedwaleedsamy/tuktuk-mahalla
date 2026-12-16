#!/usr/bin/env python3
"""Build destinations.js — a SEPARATE layer of fare destinations.

Phase 3 — destinations. NO network, NO Google Maps data. Every entry
comes from an already-verified source in the repo:
  * map-pins.md (2026-12-15) — New Station (Meta Places), Shoukry
    El-Qawatli geometry, نادي بلدية المحلة pin.
  * landmarks-research.md (2026-12-15) — the 10 modelled landmarks.
  * streets.js POIS — the same two confirmed pins (New Station, El-Shami).
  * Ahmed's own coordinates, given 2026-12-16 — مطعم الاسناوي and
    سوبر ماركت فتح الله (verified:true).
  * A Meta Places listing found by web search (2026-12-16) — ألبان مشعل
    (30.9772, 31.17158, Shokry El Quowwatly St). NOT in OSM/Nominatim and
    NOT confirmed by Ahmed, so verified:false and flagged in NOTES.md for
    him to correct. ديدوسيا is the workspace in the SAME building (above
    the dairy), so its coords are the Alban pin shifted to the building
    centre — also verified:false, same flag.
  * Ahmed's later shop/restaurant/cafe list — tools/ahmed-shops.json
    (Phase 2 merge path): entries there are appended automatically, no
    code changes. Places known by name but WITHOUT coordinates are listed
    in KNOWN_UNPLACED below and are NOT emitted (no invented coords).
Coordinates are lat/lon from those files; x/z are projected with the same
formula as the map: x=(lon-31.1683)*95430, z=(30.9724-lat)*110540.
Entries marked verified:false have only approximate (~) coordinates in the
research files — they are still the landmark's real location, but the pin
is approximate. Fewer verified entries is better than invented ones:
do NOT add a place here without a source in the repo.

Output: ../destinations.js — const DESTINATIONS = [{id, name, category,
lat, lon, x, z, source, verified}].
Usage: python3 build_destinations.py   (run from tools/; writes ../destinations.js)
"""
import json, os

LAT0, LON0 = 30.9724, 31.1683
KX, KZ = 95430.0, 110540.0
_HERE = os.path.dirname(os.path.abspath(__file__))

# (id, name, category, lat, lon, source, verified)
PINS = [
    ('shishiny-mall', 'مول الشيشيني', 'mall', 30.977857, 31.168528,
     'landmarks-research.md §1 (mall site + listings; Moheb St pin preferred over the Shaabiya-side geocoder conflict)', True),
    ('train-station', 'محطة القطار', 'train_station', 30.969, 31.169,
     'landmarks-research.md §2 (El Mahatta Sq., Tanta–Mansoura road)', False),
    ('new-station', 'الموقف الجديد', 'bus_station', 30.956668, 31.147079,
     'map-pins.md §1 — CONFIRMED (Meta Places "موقف سيارات المحلة الكبرى"); also POIS in streets.js', True),
    ('shami-mosque', 'مسجد الشامي', 'mosque', 30.9828125, 31.1806875,
     'map-pins.md §4 — CONFIRMED by Ahmed via plus code X5MJ+47; also POIS in streets.js', True),
    ('metwally-mosque', 'مسجد المتولي', 'mosque', 30.97306, 31.16261,
     'landmarks-research.md §5 (Mamluk, 1407–1410, registered antiquity No. 10357)', True),
    ('ghazl-stadium', 'ستاد غزل المحلة', 'stadium', 30.9606, 31.1725,
     'landmarks-research.md §6 (map-pins.md gives 30.960556, 31.172778 — same place, ~25 m away)', True),
    ('clock-tower', 'برج الساعة', 'clock_tower', 30.961, 31.172,
     'landmarks-research.md §8 (Misr Spinning & Weaving clock tower, beside the stadium)', False),
    ('talaat-harb-square', 'ميدان طلعت حرب', 'square', 30.9705, 31.1705,
     'landmarks-research.md §10 (in front of the factory gate; NO statue confirmed)', True),
    ('shoun-square', 'ميدان الشون', 'square', 30.9647, 31.1628,
     'landmarks-research.md §11 (Reza Hafez flyover square, southern gateway)', True),
    ('bakry-station', 'محطة منشية البكري', 'train_station', 30.9507, 31.1527,
     'landmarks-research.md §12 (small halt on the Tanta–Mansoura line)', False),
    ('baladeya-club', 'نادي بلدية المحلة', 'club', 30.98113, 31.17225,
     'map-pins.md §2 (north end of Shoukry El-Qawatli, ~40 m NW of the junction with El Galaa)', True),
    # Task 4 (2026-12-16) — four new destinations, all modelled in game3.js.
    # ألبان مشعل / ديدوسيا share ONE building (dairy on the ground floor,
    # workspace above it) on the roadside of شارع على الشيشينى, just off its
    # junction with Shoukry El-Qawatli. Two entries at two nearby points so
    # the fare-naming code (nearestDestination, strict <) can name either
    # one depending on which side the dropoff lands: the dairy entry sits
    # at the shop front (the Meta pin), the workspace entry at the building
    # centre ~6 m behind it. Both verified:false — Ahmed to correct.
    ('alban-mishaal', 'ألبان مشعل', 'dairy', 30.9772, 31.17158,
     'Meta Places listing "البان مشعل" (Shokry El Quowwatly St) — APPROXIMATE pin, roadside on شارع على الشيشينى off Qawatli; NOT in OSM/Nominatim; Ahmed to confirm exact spot', False),
    ('didousia', 'ديدوسيا', 'workspace', 30.977250, 31.171606,
     'Same building as ألبان مشعل (workspace above the dairy, Adel El-Rifai St off Shoukry El-Qawatli) — coords = Alban pin shifted ~6 m to the building centre; Ahmed to confirm', False),
    ('esnawy', 'مطعم الاسناوي', 'restaurant', 30.975578, 31.173449,
     "Ahmed's coords, 2026-12-16", True),
    ('fathallah', 'سوبر ماركت فتح الله', 'supermarket', 30.958246, 31.168156,
     "Ahmed's coords, 2026-12-16", True),
]

# --- Ahmed's own shop/restaurant/cafe list (Phase 2 merge path) ---
# tools/ahmed-shops.json: {"places": [{id, name, category, lat, lon,
#   source?, verified?}]}. Entries are APPENDED to PINS below (id must be
# unique, coords must be inside the corridor); anything missing or invalid
# is skipped with a warning, never guessed. No code changes needed when
# Ahmed sends his list — paste it in the JSON and re-run this builder.
try:
    with open(os.path.join(_HERE, 'ahmed-shops.json')) as f:
        _shops = json.load(f)
    _seen_ids = {p[0] for p in PINS}
    for p in _shops.get('places', []):
        pid, name, cat = p.get('id'), p.get('name'), p.get('category')
        lat, lon = p.get('lat'), p.get('lon')
        ok = (isinstance(pid, str) and pid and pid not in _seen_ids
              and isinstance(name, str) and name
              and isinstance(cat, str) and cat
              and isinstance(lat, (int, float))
              and isinstance(lon, (int, float))
              and 30.94 <= lat <= 30.99 and 31.13 <= lon <= 31.19)
        if not ok:
            print(f"WARNING: skipping invalid Ahmed-shops entry: {p}")
            continue
        _seen_ids.add(pid)
        PINS.append((pid, name, cat, lat, lon,
                     p.get('source') or "Ahmed's list (tools/ahmed-shops.json)",
                     p.get('verified', True)))
        print(f"  + Ahmed list: {name} ({cat}) {lat},{lon}")
    print(f"ahmed-shops.json: {len(_shops.get('places', []))} entr"
          f"{'y' if len(_shops.get('places', [])) == 1 else 'ies'} read")
except FileNotFoundError:
    print('ahmed-shops.json not found — skipping (0 Ahmed places)')

# --- Known places WITHOUT coordinates (Phase 0, research-phase0.md §1.4) ---
# Real places from listings/research, but no usable coords — so they are
# NOT emitted into destinations.js (a placed pin with invented coords would
# be worse than no pin). They stay listed here so the next step is obvious:
# get a lat/lon for one (Ahmed, OSM, or a fresh Geofabrik POI extract in
# tools/overpass-pois.json) and move it into PINS — or into ahmed-shops.json.
KNOWN_UNPLACED = [
    ('KFC', 'fast_food', 'listing mention, "شارع شكري القوتلي" — no coords'),
    ('البنك الأهلي', 'bank', 'listing mention, "شارع شكري القوتلي" — no coords'),
    ('كريستال عصفور', 'shop', 'listing mention, القوتلي — no coords'),
    ('مدرسة التجارة بنات', 'school', 'listing mention, القوتلي — no coords'),
    ('مستشفى أبو العزم', 'hospital', 'listing mention, القوتلي — no coords'),
    ('الكنيسة الإنجيلية', 'church', 'listing mention, القوتلي — no coords'),
    ('مستشفى الصدر', 'hospital', 'research, near New Station — no coords'),
    ('مستشفى الحميات', 'hospital', 'research, near New Station — no coords'),
    ('مركز الكبد', 'hospital', 'research, near New Station — no coords'),
    ('مسجد الموقف الجديد', 'mosque', 'research, at New Station — no coords'),
]

out = []
for (pid, name, cat, lat, lon, source, verified) in PINS:
    x = round((lon - LON0) * KX, 1)
    z = round((LAT0 - lat) * KZ, 1)
    out.append({'id': pid, 'name': name, 'category': cat, 'lat': lat,
                'lon': lon, 'x': x, 'z': z, 'source': source,
                'verified': verified})

header = (
    '// destinations.js — fare destinations for Toktok El Mahalla.\n'
    '// SEPARATE layer: place names live here, NOT in the street geometry.\n'
    '// Built by tools/build_destinations.py from verified repo sources only\n'
    '// (map-pins.md, landmarks-research.md, streets.js POIS) plus Ahmed\'s\n'
    '// own coords (2026-12-16) and one Meta Places listing for ألبان مشعل\n'
    '// (see the builder docstring). Ahmed\'s later shop list merges in from\n'
    '// tools/ahmed-shops.json automatically — see the format documented\n'
    '// there and in NOTES.md (Phase 2). No Google Maps data, no invented\n'
    '// coordinates. Entries with verified:false have only approximate (~)\n'
    '// coordinates in the research files.\n'
    '// Units: lat/lon as given; x/z in game metres (x east / z south,\n'
    '// origin lat 30.9724, lon 31.1683) — same projection as streets.js.\n'
    '// Format: DESTINATIONS = [{id, name, category, lat, lon, x, z, source, verified}].\n'
)
text = header + 'const DESTINATIONS = ' + json.dumps(out, ensure_ascii=False, indent=2) + ';\n'
with open('../destinations.js', 'w') as f:
    f.write(text)
print(f"wrote ../destinations.js: {len(out)} entries "
      f"({sum(1 for d in out if d['verified'])} verified, "
      f"{sum(1 for d in out if not d['verified'])} approximate)")
for d in out:
    print(f"  {'OK ' if d['verified'] else 'APPROX'} {d['name']} ({d['category']}) "
          f"x={d['x']} z={d['z']}")
print(f"known but UNPLACED (no coords — see KNOWN_UNPLACED in the builder): "
      f"{len(KNOWN_UNPLACED)}")
for (name, cat, src) in KNOWN_UNPLACED:
    print(f"  ?? {name} ({cat}) — {src}")
