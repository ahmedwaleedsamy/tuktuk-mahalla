// Real OSM building footprints — (c) OpenStreetMap contributors, ODbL.
// Source: tools/overpass-buildings-core.json (+ tools/overpass-tile/*.json
// when present), fetched 2026-12-16 via Overpass query
//   [out:json][timeout:50];way["building"](S,W,N,E);out geom;
// over the Moheb / Shoukry El-Qawatli core (S=30.970,W=31.160,N=30.985,E=31.180
// and neighbouring tiles). Built by tools/build_footprints.py.
// Each entry is a minimum-area bounding rectangle of the real polygon:
// {x, z, w, d, ang, osm} in game metres, ang in radians (same convention
// as addBuilding). Heights are NOT in OSM here — the game picks them by
// district like the procedural buildings. Only 11 footprints: OSM building
// coverage in El Mahalla is very sparse, so this layer accents the core
// instead of replacing the procedural city.
const FOOTPRINTS = [{"x": 971.7, "z": 78.8, "w": 5.4, "d": 4.3, "ang": -1.799, "osm": 1158289135}, {"x": 966.0, "z": 79.7, "w": 4.1, "d": 3.5, "ang": 1.415, "osm": 1158019596}, {"x": 955.2, "z": 81.8, "w": 4.9, "d": 3.7, "ang": -0.156, "osm": 1158019597}, {"x": 948.2, "z": 83.0, "w": 7.5, "d": 4.0, "ang": -0.204, "osm": 1158017872}, {"x": 973.7, "z": 86.3, "w": 8.4, "d": 4.3, "ang": 1.564, "osm": 1158019595}, {"x": 936.6, "z": 86.6, "w": 8.1, "d": 13.1, "ang": 1.332, "osm": 1158020199}, {"x": 967.8, "z": 88.0, "w": 8.6, "d": 6.0, "ang": 1.532, "osm": 1158017870}, {"x": 958.4, "z": 90.2, "w": 10.2, "d": 8.3, "ang": -1.622, "osm": 1158017869}, {"x": 949.6, "z": 91.1, "w": 9.6, "d": 6.0, "ang": 1.497, "osm": 1158017868}, {"x": 961.3, "z": 91.8, "w": 3.5, "d": 3.0, "ang": 3.009, "osm": 1158017871}, {"x": 942.5, "z": 92.5, "w": 9.6, "d": 5.4, "ang": -1.679, "osm": 1158017867}];
