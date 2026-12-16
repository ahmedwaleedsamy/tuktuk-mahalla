#!/usr/bin/env python3
"""Extract fresh corridor street + POI data from a Geofabrik Egypt .osm.pbf.

Phase 2 (map rebuild) — replaces the dead Overpass mirrors (all 6 failed,
2026-12-17, see research-phase0.md §1.2). Same OSM data, same ODbL licence,
fetched a different way: a Geofabrik country extract filtered locally with
osmium-tool. NO network to Overpass, NO Google Maps data.

Pipeline (needs osmium-tool on PATH; `sudo apt-get install osmium-tool`):
  1. osmium extract -b <corridor bbox> --strategy=complete_ways
     -> corridor slice (complete ways + ALL their nodes, so geometry survives)
  2. osmium export -f geojson                     -> GeoJSON (tags + geometry)
  3. filter in Python (highway ways / amenity+shop POIs) and convert to
     Overpass-shaped JSON the repo builders already read:
       tools/overpass-geofabrik.json  — {elements:[{type:'way', tags, geometry:[{lat,lon}]}]}
     (same shape as tools/overpass-corridor.json, so build_streets.py
     --source overpass-geofabrik.json works unchanged)
  4. same slice feeds the POI extract -> tools/overpass-pois.json
     (nodes + way centres; the first successful POI fetch for this project —
     Phase 0 could only list counts as "unknown").
  Filtering happens in Python, not in osmium tags-filter, on purpose:
  tags-filter drops the member nodes of kept ways, which would leave the
  exported ways geometry-less; the bbox extract keeps them.

Bbox: corridor lat 30.945-30.985, lon 31.140-31.180 (same as build_streets.py).
Usage: python3 geofabrik_extract.py [/path/to/egypt-latest.osm.pbf]
  (default /tmp/egypt-latest.osm.pbf; writes into tools/; needs ~1 GB tmp)
"""
import json, os, re, subprocess, sys

PBF = sys.argv[1] if len(sys.argv) > 1 else '/tmp/egypt-latest.osm.pbf'
HERE = os.path.dirname(os.path.abspath(__file__))
TMP = '/tmp/p2-geofabrik'
BBOX = '31.140,30.945,31.180,30.985'  # minlon,minlat,maxlon,maxlat


def run(cmd, what):
    print('+', ' '.join(cmd), flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-2000:])
        print(r.stderr[-2000:])
        raise SystemExit(f'FAILED: {what} (exit {r.returncode})')
    return r


def load_corridor():
    """One bbox slice of the whole PBF -> GeoJSON features (all tags kept)."""
    os.makedirs(TMP, exist_ok=True)
    f2 = f'{TMP}/corridor.osm.pbf'
    f3 = f'{TMP}/corridor.geojson'
    run(['osmium', 'extract', '-b', BBOX, '--strategy=complete_ways',
         PBF, '-o', f2, '--overwrite'], 'extract corridor')
    run(['osmium', 'export', f2, '-f', 'geojson', '-o', f3, '--overwrite'],
        'export corridor')
    with open(f3) as fh:
        gj = json.load(fh)
    feats = gj.get('features', [])
    print(f'corridor slice: {len(feats)} GeoJSON features')
    return feats


def to_element(feat):
    """GeoJSON feature -> Overpass-shaped element (or None if no geometry)."""
    props = feat.get('properties', {})
    tags = {k: v for k, v in props.items()
            if k not in ('id', '@id') and v is not None}
    geom = feat.get('geometry') or {}
    gtype, coords = geom.get('type'), geom.get('coordinates')
    if gtype == 'Point':
        lon, lat = coords
        return {'type': 'node', 'id': props.get('id'),
                'lat': lat, 'lon': lon, 'tags': tags}
    if gtype in ('LineString', 'Polygon'):
        line = coords[0] if gtype == 'Polygon' else coords
        if len(line) < 2:
            return None
        return {'type': 'way', 'id': props.get('id'), 'tags': tags,
                'geometry': [{'lat': la, 'lon': lo} for lo, la in line]}
    if gtype == 'MultiPolygon':
        polys = sorted(coords, key=len, reverse=True)
        line = polys[0][0] if polys and polys[0] else []
        if len(line) < 2:
            return None
        return {'type': 'way', 'id': props.get('id'), 'tags': tags,
                'geometry': [{'lat': la, 'lon': lo} for lo, la in line]}
    return None


def main():
    info = run(['osmium', 'fileinfo', '-e', PBF], 'fileinfo')
    m = re.search(r'20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ?', info.stdout)
    osm_base = m.group(0) if m else 'unknown'
    print('PBF OSM base:', osm_base)
    feats = load_corridor()
    elements = [e for f in feats for e in [to_element(f)] if e]

    streets = [e for e in elements
               if e['type'] == 'way' and 'highway' in e['tags']]
    with open(f'{HERE}/overpass-geofabrik.json', 'w') as fh:
        json.dump({'source': 'Geofabrik Egypt extract (download.geofabrik.de), '
                             'filtered locally with osmium-tool',
                   'osm_base': osm_base, 'elements': streets}, fh)
    named = sum(1 for e in streets
                if e['tags'].get('name') or e['tags'].get('name:ar'))
    print(f'streets: {len(streets)} ways, {named} named '
          f'-> {HERE}/overpass-geofabrik.json')

    pois = [e for e in elements
            if 'amenity' in e['tags'] or 'shop' in e['tags']]
    # way POIs need a centre for the JSON shape: use the first ring point
    # average (cheap centroid); node POIs already carry lat/lon.
    for e in pois:
        if e['type'] == 'way':
            pts = e['geometry']
            e['lat'] = sum(p['lat'] for p in pts) / len(pts)
            e['lon'] = sum(p['lon'] for p in pts) / len(pts)
    with open(f'{HERE}/overpass-pois.json', 'w') as fh:
        json.dump({'elements': pois}, fh)
    named_pois = sum(1 for e in pois
                     if e['tags'].get('name') or e['tags'].get('name:ar'))
    from collections import Counter
    cats = Counter()
    for e in pois:
        t = e['tags']
        cats[t.get('amenity') or t.get('shop') or '?'] += 1
    print(f'pois: {len(pois)} elements, {named_pois} named '
          f'-> {HERE}/overpass-pois.json')
    print('poi categories:', dict(cats.most_common(20)))
    print('NOTE: streets feed build_streets.py --source overpass-geofabrik.json;'
          ' POIs are raw OSM data for curation, NOT auto-merged into'
          ' destinations.js (see NOTES.md Phase 2).')


if __name__ == '__main__':
    main()
