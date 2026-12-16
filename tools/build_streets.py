#!/usr/bin/env python3
"""Build streets.js (meters) for the Toktok El Mahalla game from OSM/Overpass data.

Pipeline (Phase 3 — map data):
  1. Overpass extract, corridor bbox lat 30.945-30.985, lon 31.140-31.180
     (tools/overpass-corridor.json, fetched 2026-12-15 from overpass-api.de
     with: [out:json][timeout:90];(way["highway"](30.945,31.140,30.985,31.180););out geom;)
     A wider extract (lat 30.94-31.00, lon 31.13-31.19) was attempted for old
     streets outside the corridor but the endpoint was at capacity (502) and
     both public mirrors were broken; on retry (after ~5 min) overpass-api.de
     succeeded — tools/overpass-wide.json, 4532 ways, OSM base 2026-12-15T17:26:36Z.
     It contributed exactly one old street: "طريق طنطا, المنصوره" (ways
     162113968/741042138, lon 31.1833-31.1854, just east of the corridor) —
     the same physical road as "طريق المحله, طنطا", named by direction.
     The southern continuation of طريق المحله, طنطا (lat 30.90-30.94, towards
     Tanta) exists in OSM but is outside the corridor by design and excluded:
     including it would push the world ~7.9 km south.
  2. Clip every way to the corridor bbox (Overpass returns full way geometry,
     which can extend far outside the bbox, e.g. شارع البحر runs to lat 30.85).
  3. Project lon/lat -> game meters, equirectangular, ref El Mahalla centre
     lat0=30.9724, lon0=31.1683:
       x = (lon - lon0) * 95430        (east)
       z = (lat0 - lat) * 110540       (south; matches the game's convention)
  4. Drop footway/path/pedestrian/cycleway/steps/track/service.
     Keep trunk/primary/secondary/tertiary/unclassified/residential/
     living_street and *_link (links collapse to their base class).
  5. Group ways by (normalized) name for display; unnamed ways are grouped
     by class under n:"" (the game skips blank names for labels/HUD).
  6. Douglas-Peucker simplification, 4 m tolerance.
  7. شارع شكري القوتلي: the real OSM ways (name "شارع شكرى القواتلى",
     ways 737598001, 737631510, 737631511, 765434491, 765434492) ARE in the
     corridor extract and are ingested by the generic pipeline above — the
     earlier "synthesized" stand-in line (centred on Ahmed's pin
     30.9780025, 31.1713437) was a duplicate and is NOT added. The entry is
     relabelled with the in-game display name
     "شارع شكري القوتلي (شارع مدرسة التجارة)" and the OSM spelling is kept
     in its "osm" field.
  8. Add POIS (new concept for the game; game3.js must render them):
     الموقف الجديد (New Station) at canonical 30.956668, 31.147079 (Meta
     Places — supersedes Ahmed's Google pin 30.9559923, 31.1479381, ~111 m
     away, same terminal) and El-Shami Mosque at 30.9828125, 31.1806875
     (just east of the corridor).

Output format (unchanged, what game3.js reads):
  const STREETS = [{n, c, p}]  — p = array of polylines, each [[x,z],...] in meters
  const POIS    = [{n, x, z, kind, note}]

Usage: python3 build_streets.py [source.json]   (run from tools/; writes ../streets.js)
  Default source: overpass-corridor.json (Overpass, OSM base 2026-12-15).
  Phase 2: pass overpass-geofabrik.json for a fresh Geofabrik extract
  (tools/geofabrik_extract.py) — same format, newer OSM base.
"""
import json, math, re, sys, unicodedata
from collections import Counter, defaultdict

LAT0, LON0 = 30.9724, 31.1683
KX, KZ = 95430.0, 110540.0
BBOX = (30.945, 31.140, 30.985, 31.180)  # minlat, minlon, maxlat, maxlon
WIDE_BBOX = (30.94, 31.13, 31.00, 31.19)
# Phase 2 — source file: the Overpass corridor extract by default, or a
# Geofabrik extract produced by tools/geofabrik_extract.py:
#   python3 build_streets.py [overpass-corridor.json|overpass-geofabrik.json]
SRC = sys.argv[1] if len(sys.argv) > 1 else 'overpass-corridor.json'
# the 33 street names of the old pixel-space streets.js (for the wide-extract
# recovery step: any of these absent from the corridor data is looked up in
# the wide extract instead of being dropped)
OLD33 = ['الطريق الدائري', 'شارع الجلاء', 'كوبرى الفريق رضا حافظ',
         'شارع نعمان الاعصر', 'شارع على الشيشينى', 'شارع الجيش',
         'شارع الحريه', 'شارع محطة الدلتا', 'شارع الانتاج',
         'شارع المستشفى العام الرئيسى', 'شارع الرجبي', 'طريق طنطا, المنصوره',
         'شارع 23 يوليو', 'شارع الجمهورية', 'شارع خلف السكه الحديد',
         'شارع عبد المنعم رياض', 'شارع داير الناحيه', 'شارع الترعه',
         'شارع وابور النور', 'شارع نادى الشرطة', 'شارع طلعت حرب',
         'طريق كفر الشيخ', 'طريق الجابرية', 'شارع سكة زفتي',
         'شارع كوبرى الدلتا', 'شارع عبد الحي شاهين', 'شارع سكه دمرو',
         'شارع ترعه البلقنية', 'شارع محي سعد', 'شارع سعد زغلول',
         'شارع جمال عبد الناصر', 'طريق المحله, طنطا', 'شارع عمار بن ياسر']
DP_TOL = 4.0  # metres

KEEP = {'trunk', 'primary', 'secondary', 'tertiary', 'unclassified',
        'residential', 'living_street',
        'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
CLASS_PRIO = {'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3,
              'unclassified': 4, 'residential': 5}
CLASS_W = {'trunk': 26, 'primary': 20, 'secondary': 15, 'tertiary': 12,
           'residential': 9, 'unclassified': 9}  # mirrors game3.js CLS_W

def norm(s):
    s = s or ''
    s = re.sub(r'[أإآٱ]', 'ا', s)
    s = s.replace('ى', 'ي').replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي')
    s = re.sub(r'[\u0640\u064B-\u0652\u0670]', '', s)
    return re.sub(r'\s+', ' ', s).strip()

def base_class(hw):
    if hw == 'living_street':
        return 'residential'
    return hw[:-5] if hw.endswith('_link') else hw

def proj(lat, lon):
    return ((lon - LON0) * KX, (LAT0 - lat) * KZ)

def clip_segment(p1, p2, bbox):
    """Liang-Barsky clip of a lon/lat segment to bbox. Returns list of 0/1 segments."""
    minlat, minlon, maxlat, maxlon = bbox
    x1, y1 = p1[1], p1[0]  # lon, lat
    x2, y2 = p2[1], p2[0]
    dx, dy = x2 - x1, y2 - y1
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x1 - minlon), (dx, maxlon - x1),
                 (-dy, y1 - minlat), (dy, maxlat - y1)):
        if p == 0:
            if q < 0:
                return []
        else:
            t = q / p
            if p < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
            if t0 > t1:
                return []
    a = (y1 + t0 * dy, x1 + t0 * dx)
    b = (y1 + t1 * dy, x1 + t1 * dx)
    return [(a, b)]

def clip_polyline(pts, bbox=BBOX):
    """Clip a lon/lat polyline to bbox; returns list of clipped polylines."""
    out, cur = [], []
    for a, b in zip(pts, pts[1:]):
        segs = clip_segment(a, b, bbox)
        if not segs:
            if cur:
                out.append(cur); cur = []
            continue
        (ca, cb), = segs
        if cur and cur[-1] == ca:
            cur.append(cb)
        else:
            if cur:
                out.append(cur)
            cur = [ca, cb]
    if cur:
        out.append(cur)
    return [p for p in out if len(p) >= 2]

def dp(points, tol):
    """Douglas-Peucker on projected (x, z) metre points."""
    if len(points) <= 2:
        return points
    def perp(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L2 = dx * dx + dy * dy
        if L2 == 0:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2))
        return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
    def rec(pts):
        if len(pts) <= 2:
            return pts
        a, b = pts[0], pts[-1]
        m = max(range(1, len(pts) - 1), key=lambda i: perp(pts[i], a, b))
        if perp(pts[m], a, b) > tol:
            return rec(pts[:m + 1])[:-1] + rec(pts[m:])
        return [a, b]
    return rec(points)

def main():
    with open(SRC) as f:
        data = json.load(f)
    elements = data['elements']
    osm_base = (data.get('osm3s', {}) or {}).get('timestamp_osm_base') \
        or data.get('osm_base') or 'unknown'
    print(f"Source: {SRC} — {len(elements)} ways (OSM base {osm_base})")

    named = defaultdict(list)          # norm name -> list of (display, class, polyline_m)
    unnamed = defaultdict(list)        # class -> list of polylines (metres)
    stats = {'pts_before': 0, 'pts_after': 0, 'ways_used': 0,
             'ways_dropped': 0, 'total_len': 0.0}

    def ingest(elements, bbox):
        for e in elements:
            t = e.get('tags', {})
            hw = t.get('highway')
            if hw not in KEEP:
                stats['ways_dropped'] += 1
                continue
            geom = e.get('geometry', [])
            if len(geom) < 2:
                stats['ways_dropped'] += 1
                continue
            raw = [(p['lat'], p['lon']) for p in geom]
            cls = base_class(hw)
            name = t.get('name') or t.get('name:ar') or ''
            for clipped in clip_polyline(raw, bbox):
                pts = [proj(lat, lon) for lat, lon in clipped]
                stats['pts_before'] += len(pts)
                simp = dp(pts, DP_TOL)
                stats['pts_after'] += len(simp)
                for a, b in zip(simp, simp[1:]):
                    stats['total_len'] += math.hypot(b[0] - a[0], b[1] - a[1])
                rounded = [[round(x, 1), round(z, 1)] for x, z in simp]
                if len(rounded) < 2:
                    continue
                if name:
                    named[norm(name)].append((name, cls, rounded))
                else:
                    unnamed[cls].append(rounded)
                stats['ways_used'] += 1

    ingest(elements, BBOX)
    print(f"ways used: {stats['ways_used']}, dropped (class/other): {stats['ways_dropped']}")
    print(f"points before DP: {stats['pts_before']}, after DP(4m): {stats['pts_after']}")
    print(f"total street length: {stats['total_len']/1000:.1f} km")

    # --- recovery: old-33 names missing from the corridor, from the wide extract
    missing = [o for o in OLD33 if norm(o) not in named]
    if missing:
        try:
            with open('overpass-wide.json') as f:
                wide = json.load(f)
            print(f"wide extract: {len(wide['elements'])} ways; "
                  f"recovering {len(missing)} missing old name(s): {missing}")
            before = stats['ways_used']
            ingest([e for e in wide['elements']
                    if norm((e.get('tags') or {}).get('name') or '') in
                    {norm(m) for m in missing}], WIDE_BBOX)
            print(f"recovered {stats['ways_used'] - before} way segment(s) from wide extract")
        except (FileNotFoundError, json.JSONDecodeError) as exc:
            print(f"WARNING: wide extract unavailable ({exc}); "
                  f"these old streets are dropped: {missing}")

    streets = []
    for key, items in sorted(named.items()):
        display = Counter(n for n, _, _ in items).most_common(1)[0][0]
        cls = min((c for _, c, _ in items), key=lambda c: CLASS_PRIO[c])
        polys = [p for _, _, p in items]
        streets.append({'n': display, 'c': cls, 'p': polys})
    for cls, polys in sorted(unnamed.items()):
        streets.append({'n': '', 'c': cls, 'p': polys})

    # --- شارع شكري القوتلي: real OSM geometry (ways 737598001, 737631510,
    # 737631511, 765434491, 765434492, OSM name "شارع شكرى القواتلى") is
    # already ingested above by the generic pipeline. Relabel it with the
    # in-game display name and keep the OSM spelling in "osm". The old
    # synthesized stand-in line is gone — do not re-add it. ---
    for s in streets:
        if norm(s['n']) == norm('شارع شكرى القواتلى'):
            s['osm'] = s['n']
            s['n'] = 'شارع شكري القوتلي (شارع مدرسة التجارة)'

    # --- POIs (confirmed pins from Ahmed, 2026-12-15) ---
    def poi(name, lat, lon, kind, note=''):
        x, z = proj(lat, lon)
        return {'n': name, 'x': round(x, 1), 'z': round(z, 1),
                'kind': kind, 'lat': lat, 'lon': lon, 'note': note}
    pois = [
        poi('الموقف الجديد', 30.956668, 31.147079, 'bus_station',
            'Main Bus Station - El Mahalla Al-Kobra; opened 20 Sep 2016; '
            'canonical coord: Meta Places "موقف سيارات المحلة الكبرى"; '
            'near Chest Hospital / Liver Centre / Fever Hospital / مسجد الموقف الجديد.'),
        poi('مسجد الشامي', 30.9828125, 31.1806875, 'mosque',
            'Plus code X5MJ+47; ~70 m east of the corridor bbox edge — outside the '
            'drivable street network, landmark only.'),
    ]

    # bounds over street geometry only (POIs excluded; El-Shami sits outside)
    xs = [p[0] for s in streets for poly in s['p'] for p in poly]
    zs = [p[1] for s in streets for poly in s['p'] for p in poly]
    bounds = {'min_x': min(xs), 'max_x': max(xs),
              'min_z': min(zs), 'max_z': max(zs)}
    print(f"bounds x: {bounds['min_x']:.1f} .. {bounds['max_x']:.1f} "
          f"(span {bounds['max_x']-bounds['min_x']:.1f} m)")
    print(f"bounds z: {bounds['min_z']:.1f} .. {bounds['max_z']:.1f} "
          f"(span {bounds['max_z']-bounds['min_z']:.1f} m)")
    print(f"streets out: {len(streets)} entries "
          f"({len([s for s in streets if s['n']])} named, "
          f"{len([s for s in streets if not s['n']])} unnamed-by-class)")

    # verification: north -> south list from map-research.md
    required = ['شارع محب', 'شارع شكري القوتلي', 'شارع الجلاء', 'شارع البحر',
                'شارع طلعت حرب', 'شارع سعد زغلول', 'شارع 23 يوليو',
                'شارع الجمهورية', 'شارع الجيش', 'طريق كفر الشيخ',
                'شارع الترعة', 'شارع 55', 'سكة زفتي', 'الموقف الجديد',
                'الطريق الدائري']
    # Qawatli is stored under its display label (with "(شارع مدرسة التجارة)"
    # suffix) plus its OSM name in "osm", so count both — and the label
    # without its parenthetical — as present for the required-names check.
    present = {norm(s['n']) for s in streets} \
        | {norm(s.get('osm', '')) for s in streets} \
        | {norm(s['n'].split(' (')[0]) for s in streets} \
        | {norm(p['n']) for p in pois}
    def loose(n):
        n = norm(n)
        return n[len('شارع '):] if n.startswith('شارع ') else n
    present_loose = {loose(p) for p in present}
    for r in required:
        print(f"  {'OK ' if loose(r) in present_loose else 'MISSING'} {r}")

    if SRC.endswith('overpass-geofabrik.json'):
        src_line = ('// Source: OpenStreetMap via Geofabrik Egypt extract '
                    '(download.geofabrik.de), filtered locally with osmium '
                    f'(tools/geofabrik_extract.py), corridor bbox '
                    'lat 30.945-30.985, lon 31.140-31.180, OSM base '
                    + str(osm_base)
                    + '. Data (c) OpenStreetMap contributors, ODbL.\n')
    else:
        src_line = ('// Source: OpenStreetMap via Overpass API, corridor bbox '
                    'lat 30.945-30.985, lon 31.140-31.180, OSM base '
                    + str(osm_base)
                    + '. Data (c) OpenStreetMap contributors, ODbL.\n')
    header = (
        '// streets.js — El Mahalla street network for Toktok El Mahalla.\n'
        '// Units: METRES, x east / z south, origin = El Mahalla centre '
        '(lat 30.9724, lon 31.1683).\n'
        + src_line
        + '// Built by tools/build_streets.py — re-run it to rebuild from a fresh extract.\n'
        '// Polylines clipped to the corridor bbox and Douglas-Peucker simplified (4 m).\n'
        '// Format: STREETS = [{n: name, c: class, p: [[[x,z],...], ...]}]; '
        'POIS = [{n, x, z, kind, lat, lon, note}].\n'
        '// (An entry may also carry "osm": the OSM name, when the display label differs from it.)\n'
        '// شارع شكري القوتلي uses real OSM geometry (ways 737598001, 737631510,\n'
        '// 737631511, 765434491, 765434492, OSM name "شارع شكرى القواتلى"); its\n'
        '// in-game label is "شارع شكري القوتلي (شارع مدرسة التجارة)" and the OSM\n'
        '// name is kept in the entry\'s "osm" field. No synthesized streets remain.\n'
        '// Bounds (streets only): x %.1f..%.1f, z %.1f..%.1f.\n'
        % (bounds['min_x'], bounds['max_x'], bounds['min_z'], bounds['max_z'])
    )
    out = header + 'const STREETS = ' + json.dumps(streets, ensure_ascii=False) + ';\n'
    out += 'const POIS = ' + json.dumps(pois, ensure_ascii=False) + ';\n'
    with open('../streets.js', 'w') as f:
        f.write(out)
    print(f"wrote ../streets.js ({len(out)} bytes)")

if __name__ == '__main__':
    main()
