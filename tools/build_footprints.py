#!/usr/bin/env python3
"""Build footprints.js from raw OSM building footprints (Overpass `out geom;`).

Input : tools/overpass-buildings-core.json — raw Overpass JSON, fetched
        2026-12-16 from https://overpass.private.coffee/api/interpreter
        with query: [out:json][timeout:50];way["building"](30.970,31.160,30.985,31.180);out geom;
        (the Moheb / Shoukry El-Qawatli core). ODbL, (c) OpenStreetMap contributors.
        NOTE: only 13 ways came back for the whole core bbox — OSM building
        coverage in El Mahalla is almost non-existent, so this layer is tiny
        by design; the procedural city still does the heavy lifting. See NOTES.md.
        Extra tiles may land in tools/overpass-tile/tile-*.json (same query,
        tiled); they are merged in if present and valid.
Output: footprints.js — const FOOTPRINTS = [{x,z,w,d,ang,osm}] in game coords,
        same projection as streets.js: x=(lon-31.1683)*95430, z=(30.9724-lat)*110540.
        Each way is reduced to its minimum-area bounding rectangle (rotating
        calipers over the edge angles). Concave (L-shaped) polygons keep the
        rect of their convex hull outline — a slight overestimate; the game
        composes its own L-shapes procedurally for variety (see game3.js).
        Ways smaller than 3 m on a side are dropped (sheds / mapping noise).

Usage: python3 tools/build_footprints.py
"""
import json, math, os, glob

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

def proj(lat, lon):
    return (lon - 31.1683) * 95430.0, (30.9724 - lat) * 110540.0

def min_area_rect(pts):
    """pts: list of (x, z). Returns (cx, cz, w, d, ang) or None."""
    # rotating calipers over every edge angle
    best = None
    n = len(pts)
    for i in range(n):
        ax, az = pts[i]
        bx, bz = pts[(i + 1) % n]
        ex, ez = bx - ax, bz - az
        L = math.hypot(ex, ez)
        if L < 1e-9:
            continue
        ux, uz = ex / L, ez / L          # edge direction
        vx, vz = -uz, ux                 # perpendicular
        us = [x * ux + z * uz for x, z in pts]
        vs = [x * vx + z * vz for x, z in pts]
        umin, umax = min(us), max(us)
        vmin, vmax = min(vs), max(vs)
        w, d = umax - umin, vmax - vmin
        area = w * d
        if best is None or area < best[0]:
            best = (area, (umin + umax) / 2, (vmin + vmax) / 2, w, d, ux, uz)
    if best is None:
        return None
    _, cu, cv, w, d, ux, uz = best
    cx = cu * ux + cv * (-uz)
    cz = cu * uz + cv * ux
    # game angle: addBox/addBuilding rotate local (lx,lz) by ang with
    # x' = lx*cos - lz*sin, z' = lx*sin + lz*cos ; local +x axis (ux,uz)
    # maps to angle atan2(uz, ux).
    ang = math.atan2(uz, ux)
    return (round(cx, 1), round(cz, 1), round(w, 1), round(d, 1), round(ang, 3))

def load_ways(path):
    with open(path) as f:
        d = json.load(f)
    return [e for e in d.get('elements', []) if e.get('type') == 'way'
            and e.get('geometry')]

def main():
    srcs = [os.path.join(HERE, 'overpass-buildings-core.json')]
    srcs += sorted(glob.glob(os.path.join(HERE, 'overpass-tile', 'tile-*.json')))
    seen, out = set(), []
    for src in srcs:
        if not os.path.exists(src):
            continue
        for w in load_ways(src):
            if w['id'] in seen:
                continue
            seen.add(w['id'])
            g = w['geometry']
            if len(g) < 4:
                continue
            pts = [proj(p['lat'], p['lon']) for p in g]
            if pts[0] == pts[-1]:
                pts = pts[:-1]
            if len(pts) < 4:
                continue
            r = min_area_rect(pts)
            if not r:
                continue
            cx, cz, bw, bd, ang = r
            if min(bw, bd) < 3 or max(bw, bd) > 120:
                continue
            out.append({'x': cx, 'z': cz, 'w': bw, 'd': bd, 'ang': ang,
                        'osm': w['id']})
    out.sort(key=lambda f: (f['z'], f['x']))
    header = (
        '// Real OSM building footprints — (c) OpenStreetMap contributors, ODbL.\n'
        '// Source: tools/overpass-buildings-core.json (+ tools/overpass-tile/*.json\n'
        '// when present), fetched 2026-12-16 via Overpass query\n'
        '//   [out:json][timeout:50];way["building"](S,W,N,E);out geom;\n'
        '// over the Moheb / Shoukry El-Qawatli core (S=30.970,W=31.160,N=30.985,E=31.180\n'
        '// and neighbouring tiles). Built by tools/build_footprints.py.\n'
        '// Each entry is a minimum-area bounding rectangle of the real polygon:\n'
        '// {x, z, w, d, ang, osm} in game metres, ang in radians (same convention\n'
        '// as addBuilding). Heights are NOT in OSM here — the game picks them by\n'
        '// district like the procedural buildings. Only %d footprints: OSM building\n'
        '// coverage in El Mahalla is very sparse, so this layer accents the core\n'
        '// instead of replacing the procedural city.\n'
        % len(out)
    )
    body = 'const FOOTPRINTS = ' + json.dumps(out) + ';\n'
    with open(os.path.join(ROOT, 'footprints.js'), 'w') as f:
        f.write(header + body)
    print(f'{len(out)} footprints -> footprints.js ({len(seen)} ways read)')

if __name__ == '__main__':
    main()
