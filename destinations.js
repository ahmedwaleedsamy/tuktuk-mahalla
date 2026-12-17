// destinations.js — fare destinations for Toktok El Mahalla.
// SEPARATE layer: place names live here, NOT in the street geometry.
// Built by tools/build_destinations.py from verified repo sources only
// (map-pins.md, landmarks-research.md, streets.js POIS) plus Ahmed's
// own coords (2026-12-16) and one Meta Places listing for ألبان مشعل
// (see the builder docstring). Ahmed's later shop list merges in from
// tools/ahmed-shops.json automatically — see the format documented
// there and in NOTES.md (Phase 2). No Google Maps data, no invented
// coordinates. Entries with verified:false have only approximate (~)
// coordinates in the research files.
// Units: lat/lon as given; x/z in game metres (x east / z south,
// origin lat 30.9724, lon 31.1683) — same projection as streets.js.
// Format: DESTINATIONS = [{id, name, category, lat, lon, x, z, source, verified}].
const DESTINATIONS = [
  {
    "id": "shishiny-mall",
    "name": "مول الشيشيني",
    "category": "mall",
    "lat": 30.977857,
    "lon": 31.168528,
    "x": 21.8,
    "z": -603.2,
    "source": "landmarks-research.md §1 (mall site + listings; Moheb St pin preferred over the Shaabiya-side geocoder conflict)",
    "verified": true
  },
  {
    "id": "train-station",
    "name": "محطة القطار",
    "category": "train_station",
    "lat": 30.969,
    "lon": 31.169,
    "x": 66.8,
    "z": 375.8,
    "source": "landmarks-research.md §2 (El Mahatta Sq., Tanta–Mansoura road)",
    "verified": false
  },
  {
    "id": "new-station",
    "name": "الموقف الجديد",
    "category": "bus_station",
    "lat": 30.956668,
    "lon": 31.147079,
    "x": -2025.1,
    "z": 1739.0,
    "source": "map-pins.md §1 — CONFIRMED (Meta Places \"موقف سيارات المحلة الكبرى\"); also POIS in streets.js",
    "verified": true
  },
  {
    "id": "shami-mosque",
    "name": "مسجد الشامي",
    "category": "mosque",
    "lat": 30.9828125,
    "lon": 31.1806875,
    "x": 1182.1,
    "z": -1151.0,
    "source": "map-pins.md §4 — CONFIRMED by Ahmed via plus code X5MJ+47; also POIS in streets.js",
    "verified": true
  },
  {
    "id": "metwally-mosque",
    "name": "مسجد المتولي",
    "category": "mosque",
    "lat": 30.97306,
    "lon": 31.16261,
    "x": -543.0,
    "z": -73.0,
    "source": "landmarks-research.md §5 (Mamluk, 1407–1410, registered antiquity No. 10357)",
    "verified": true
  },
  {
    "id": "ghazl-stadium",
    "name": "ستاد غزل المحلة",
    "category": "stadium",
    "lat": 30.9606,
    "lon": 31.1725,
    "x": 400.8,
    "z": 1304.4,
    "source": "landmarks-research.md §6 (map-pins.md gives 30.960556, 31.172778 — same place, ~25 m away)",
    "verified": true
  },
  {
    "id": "clock-tower",
    "name": "برج الساعة",
    "category": "clock_tower",
    "lat": 30.961,
    "lon": 31.172,
    "x": 353.1,
    "z": 1260.2,
    "source": "landmarks-research.md §8 (Misr Spinning & Weaving clock tower, beside the stadium)",
    "verified": false
  },
  {
    "id": "talaat-harb-square",
    "name": "ميدان طلعت حرب",
    "category": "square",
    "lat": 30.9705,
    "lon": 31.1705,
    "x": 209.9,
    "z": 210.0,
    "source": "landmarks-research.md §10 (in front of the factory gate; NO statue confirmed)",
    "verified": true
  },
  {
    "id": "shoun-square",
    "name": "ميدان الشون",
    "category": "square",
    "lat": 30.9647,
    "lon": 31.1628,
    "x": -524.9,
    "z": 851.2,
    "source": "landmarks-research.md §11 (Reza Hafez flyover square, southern gateway)",
    "verified": true
  },
  {
    "id": "bakry-station",
    "name": "محطة منشية البكري",
    "category": "train_station",
    "lat": 30.9507,
    "lon": 31.1527,
    "x": -1488.7,
    "z": 2398.7,
    "source": "landmarks-research.md §12 (small halt on the Tanta–Mansoura line)",
    "verified": false
  },
  {
    "id": "baladeya-club",
    "name": "نادي بلدية المحلة",
    "category": "club",
    "lat": 30.98113,
    "lon": 31.17225,
    "x": 376.9,
    "z": -965.0,
    "source": "map-pins.md §2 (north end of Shoukry El-Qawatli, ~40 m NW of the junction with El Galaa)",
    "verified": true
  },
  {
    "id": "alban-mishaal",
    "name": "ألبان مشعل",
    "category": "dairy",
    "lat": 30.9772,
    "lon": 31.17158,
    "x": 313.0,
    "z": -530.6,
    "source": "Meta Places listing \"البان مشعل\" (Shokry El Quowwatly St) — APPROXIMATE pin, roadside on شارع على الشيشينى off Qawatli; NOT in OSM/Nominatim; Ahmed to confirm exact spot",
    "verified": false
  },
  {
    "id": "didousia",
    "name": "ديدوسيا",
    "category": "workspace",
    "lat": 30.97725,
    "lon": 31.171606,
    "x": 315.5,
    "z": -536.1,
    "source": "Same building as ألبان مشعل (workspace above the dairy, Adel El-Rifai St off Shoukry El-Qawatli) — coords = Alban pin shifted ~6 m to the building centre; Ahmed to confirm",
    "verified": false
  },
  {
    "id": "esnawy",
    "name": "مطعم الاسناوي",
    "category": "restaurant",
    "lat": 30.975578,
    "lon": 31.173449,
    "x": 491.4,
    "z": -351.3,
    "source": "Ahmed's coords, 2026-12-16",
    "verified": true
  },
  {
    "id": "fathallah",
    "name": "سوبر ماركت فتح الله",
    "category": "supermarket",
    "lat": 30.958246,
    "lon": 31.168156,
    "x": -13.7,
    "z": 1564.6,
    "source": "Ahmed's coords, 2026-12-16",
    "verified": true
  },
  {
    "id": "baghl",
    "name": "مطاعم البغل الكبرى",
    "category": "fast_food",
    "lat": 30.9791778,
    "lon": 31.1755668,
    "x": 693.5,
    "z": -749.2,
    "source": "OSM POI exact name match 'مطاعم البغل الكبرى' (fast_food), tools/overpass-pois.json (Geofabrik extract) — Ahmed's list 2026-12-17",
    "verified": true
  },
  {
    "id": "zaeim-cafe",
    "name": "كافيتريا الزعيم",
    "category": "cafe",
    "lat": 30.9660012,
    "lon": 31.1689535,
    "x": 62.4,
    "z": 707.3,
    "source": "OSM POI exact name match 'كافيتريا الزعيم' (cafe), tools/overpass-pois.json (Geofabrik extract) — Ahmed's list 2026-12-17",
    "verified": true
  },
  {
    "id": "awlad-ragab",
    "name": "أولاد رجب",
    "category": "supermarket",
    "lat": 30.9788409,
    "lon": 31.1771092,
    "x": 840.7,
    "z": -712.0,
    "source": "OSM POI exact name match 'سوبر ماركت اولاد رجب' (supermarket), tools/overpass-pois.json (Geofabrik extract) — Ahmed's list 2026-12-17",
    "verified": true
  },
  {
    "id": "quds-market",
    "name": "ماركت القدس",
    "category": "supermarket",
    "lat": 30.9535477,
    "lon": 31.1626888,
    "x": -535.5,
    "z": 2083.9,
    "source": "Junction of شارع الجمهورية × شارع المصرف computed from OSM polylines in tools/overpass-geofabrik.json (single intersection) — approximate corner pin — Ahmed's list 2026-12-17",
    "verified": false
  },
  {
    "id": "mahalla-general-hospital",
    "name": "مستشفى المحلة الكبرى العام",
    "category": "hospital",
    "lat": 30.9766441,
    "lon": 31.1759901,
    "x": 733.9,
    "z": -469.1,
    "source": "OSM POI exact name match 'مستشفى المحلة الكبرى العام' (hospital), tools/overpass-pois.json — APPROXIMATE pin: conflicts with a Meta pin 30.9749,31.1678 recorded in landmarks-research.md; OSM agrees with the geocoder 30.9765,31.1759; Ahmed to confirm",
    "verified": true
  }
];
