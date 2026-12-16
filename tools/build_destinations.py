#!/usr/bin/env python3
"""Build destinations.js — a SEPARATE layer of fare destinations.

Phase 3 — destinations. NO network, NO Google Maps data. Every entry
comes from an already-verified source in the repo:
  * map-pins.md (2026-12-15) — New Station (Meta Places), Shoukry
    El-Qawatli geometry, نادي بلدية المحلة pin.
  * landmarks-research.md (2026-12-15) — the 10 modelled landmarks.
  * streets.js POIS — the same two confirmed pins (New Station, El-Shami).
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
import json

LAT0, LON0 = 30.9724, 31.1683
KX, KZ = 95430.0, 110540.0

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
    '// (map-pins.md, landmarks-research.md, streets.js POIS). No Google Maps\n'
    '// data, no invented coordinates. Entries with verified:false have only\n'
    '// approximate (~) coordinates in the research files.\n'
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
