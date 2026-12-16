#!/usr/bin/env python3
"""Opportunistic background fetch of OSM building footprints, tiled.
Endpoint overpass.private.coffee is flaky (DB socket error most attempts,
~1 success in 15) — retry each tile a few times and keep any success.
Query: way["building"](S,W,N,E); out geom;  ODbL, (c) OpenStreetMap contributors.
Tiles: 0.015 lat x 0.020 lon over lat 30.945-31.005, lon 31.140-31.220.
Saves tools/overpass-tile/tile-N.json; logs to tools/tile-fetch.log.
"""
import json, os, subprocess, time

HERE = os.path.dirname(os.path.abspath(__file__))
EP = "https://overpass.private.coffee/api/interpreter"
LOG = os.path.join(HERE, "tile-fetch.log")
OUT = os.path.join(HERE, "overpass-tile")
os.makedirs(OUT, exist_ok=True)

def log(msg):
    with open(LOG, "a") as f:
        f.write(msg + "\n")

def valid(fn):
    try:
        d = json.load(open(fn))
        return any(e["type"] == "way" for e in d.get("elements", []))
    except Exception:
        return False

def main():
    i = 0
    lat = 30.945
    while lat < 31.005 - 1e-9:
        nlat = round(lat + 0.015, 6)
        lon = 31.140
        while lon < 31.220 - 1e-9:
            nlon = round(lon + 0.020, 6)
            fn = os.path.join(OUT, f"tile-{i}.json")
            if not (os.path.exists(fn) and valid(fn)):
                ok = False
                for attempt in (1, 2, 3):
                    q = f'[out:json][timeout:50];way["building"]({lat},{lon},{nlat},{nlon});out geom;'
                    tmp = fn + ".tmp"
                    subprocess.run(["curl", "-sS", "--max-time", "60", "-G",
                                    "--data-urlencode", f"data={q}", EP,
                                    "-o", tmp],
                                   capture_output=True)
                    if os.path.exists(tmp) and valid(tmp):
                        os.replace(tmp, fn)
                        log(f"OK tile {i} ({lat},{lon}) attempt {attempt}")
                        ok = True
                        break
                    if os.path.exists(tmp):
                        os.remove(tmp)
                    time.sleep(5)
                if not ok:
                    log(f"FAIL tile {i} ({lat},{lon})")
            lon = nlon
            i += 1
        lat = nlat
    log(f"DONE tiles={i}")

if __name__ == "__main__":
    main()
