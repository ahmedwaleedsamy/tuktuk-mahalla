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
  * Ahmed's own map screenshots + words (2026-12-17) — ألبان مشعل and
    ديدوسيا corrected: the big complex EAST of Shoukry El-Qawatli between
    Adel El-Refaey (south) and Omar Ibn El-Khattab (north). South face
    (fronting Adel El-Refaey): Locals → Didousia → MR.X → Alban Masha'al
    (SE corner). Didousia is ~27 m WEST of Alban along the south face —
    NOT above the dairy as previously modelled. C Square cafe is on the
    NORTH face (fronting Omar Ibn El-Khattab), Dota literally attached to
    it, and KFC ("El Mahala Dabas") is a separate block NE on Dabas
    street — NOT on Qawatli (its list address "17 Shoukry El-Qawatli"
    is misleading). All verified:true, source = Ahmed's screenshots.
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
    # CORRECTED 2026-12-17 from Ahmed's own map screenshots: ألبان مشعل /
    # ديدوسيا are NOT one small building at the Qawatli corner — they are
    # two units on the SOUTH face of the big complex east of Qawatli
    # (Adel El-Refaey south, Omar Ibn El-Khattab north). South face order:
    # Locals → Didousia (286,-536) → MR.X → Alban Masha'al (313,-536,
    # SE corner). Didousia is ~27 m west of Alban. Both verified:true now.
    ('alban-mishaal', 'ألبان مشعل', 'dairy', 30.977249, 31.17158,
     "Ahmed's map screenshots 2026-12-17 — SE corner of the complex, south face on Adel El-Refaey; the old Meta pin (30.9772, 31.17158) happened to land on the same spot", True),
    ('didousia', 'ديدوسيا', 'workspace', 30.977249, 31.171297,
     "Ahmed's map screenshots 2026-12-17 — south face of the complex, ~27 m west of Alban (NOT above the dairy as modelled before)", True),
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
    ('البنك الأهلي', 'bank', 'listing mention, "شارع شكري القوتلي" — no coords'),
    ('كريستال عصفور', 'shop', 'listing mention, القوتلي — no coords'),
    ('مدرسة التجارة بنات', 'school', 'listing mention, القوتلي — no coords'),
    ('مستشفى أبو العزم', 'hospital', 'listing mention, القوتلي — no coords'),
    ('الكنيسة الإنجيلية', 'church', 'listing mention, القوتلي — no coords'),
    ('مستشفى الصدر', 'hospital', 'research, near New Station — no coords'),
    ('مستشفى الحميات', 'hospital', 'research, near New Station — no coords'),
    ('مركز الكبد', 'hospital', 'research, near New Station — no coords'),
    ('مسجد الموقف الجديد', 'mosque', 'research, at New Station — no coords'),

# --- Ahmed's list (MAHALLA_POI_PROMPT.md, reviewed 2026-12-17) ---
# Places from the list that could NOT be located (see tools/poi-review.json
# for the full record incl. what is missing). NOT emitted — no invented coords.
# 'كنتاكي' and 'مستشفى حميات المحلة' are already covered above as 'KFC' /
# 'مستشفى الحميات'. The 5 located list entries live in tools/ahmed-shops.json.
    ('مطاعم كاتشب', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الجلاء exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مطاعم السلطان أيوب', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الجلاء exists in OSM) — no number, junction or landmark to pick a point.'),
    ('البارون', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع 23 يوليو exists in OSM) — no number, junction or landmark to pick a point.'),
    ('911', 'restaurant', "poi-review.json 2026-12-17: needs_review — Side street off Qawatli; 'متفرع من' is not a junction address and no number is given — position along the street unknown."),
    ('مطعم إيهاب', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الزراعة exists in OSM) — no number, junction or landmark to pick a point.'),
    ('سلسلة مطاعم ولعتين', 'restaurant', "poi-review.json 2026-12-17: needs_review — Street name alone — and in the game network OSM 'شارع البحر' covers only the southern stretch, so even the street is only…"),
    ('بيتزا الصعيدي', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الخديوي توفيق exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مطعم أولاد رشدي', 'restaurant', "poi-review.json 2026-12-17: needs_review — Street name alone (شارع الحنفي exists in OSM). Different place from 'أسواق الحنفي' (supermarket, شارع أبو الفضل) — do not merge."),
    ('مستر شيف', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع 6 اكتوبر exists in OSM as one short western segment) — no number, junction or landmark to pick a point.'),
    ('مشويات أبو محمد', 'restaurant', "poi-review.json 2026-12-17: needs_review — House number 1 on شارع النحاس (exists in OSM) — no house-number layer; 'برج الرجبى' is not in the data as a locatable landmark."),
    ('مشويات حارة الكيرة', 'restaurant', "poi-review.json 2026-12-17: needs_review — Street 'شارع مصنع أوسكار' is not in the OSM data; 'أبو راضي' is an area only. Different place from 'مطعم الكيرة' (ميدان…"),
    ('مشويات عبد الشافي', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الجيش exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مطعم الكيرة', 'restaurant', 'poi-review.json 2026-12-17: needs_review — ميدان المشحمة is not a named way/place in the OSM data and no point for the square exists in the repo. Different place from…'),
    ('مطعم المركب', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الفريق رضا حافظ exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مطعم أوربانو', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع جمال عبد الناصر exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مطعم أبو دراع', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الترعة exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مطعم أبو عدنان السوري', 'restaurant', "poi-review.json 2026-12-17: needs_review — Street name alone (OSM name 'شارع شكرى القواتلى' exists) — no number, junction or landmark to pick a point."),
    ('مطعم الحاج رفعت', 'restaurant', 'poi-review.json 2026-12-17: needs_review — Area name only (أبو شاهين) — no street or landmark to pick a point.'),
    ('Halobino', 'cafe', "poi-review.json 2026-12-17: needs_review — Landmark 'مدرسة الإمام محمد عبده' / 'عمارة الرجبى' is not in the OSM data or repo pins — cannot pick a point."),
    ('خالتي فرنسا كافيه', 'cafe', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع مدرسة السادات exists in OSM) — no number, junction or landmark to pick a point.'),
    ('سحرايا كافيه', 'cafe', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الغنام exists in OSM) — no number, junction or landmark to pick a point.'),
    ('La Dolce Viale Cafe', 'cafe', "poi-review.json 2026-12-17: needs_review — Landmark 'مصنع أبو السباع' is not in the OSM data — cannot pick a point."),
    ('Waffle Maker', 'cafe', "poi-review.json 2026-12-17: needs_review — Street name alone — and in the game network OSM 'شارع البحر' covers only the southern stretch."),
    ('Hanover.eg', 'cafe', "poi-review.json 2026-12-17: needs_review — ميدان المشحمة and شارع المطاعم are not in the OSM data; 'فيلا الشامي' is not a repo pin — cannot pick a point."),
    ('Papa Rotti', 'cafe', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع عنتر خضر exists in OSM) — no number, junction or landmark to pick a point.'),
    ('Santos Cafe', 'cafe', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع سعد زغلول exists in OSM) — no number, junction or landmark to pick a point.'),
    ('Blanco Cafe', 'cafe', 'poi-review.json 2026-12-17: needs_review — House number 6 on شارع عنتر خضر — no house-number layer exists.'),
    ('قهوة السماحي', 'cafe', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الجمهورية exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مكاني كافيه', 'cafe', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع شركة الزيت والصابون exists in OSM) — no number, junction or landmark to pick a point.'),
    ('Cafe X&O', 'cafe', "poi-review.json 2026-12-17: needs_review — Street name alone (شارع نادي الشرطة exists in OSM); 'سور المساكن' is not a locatable point."),
    ("Donna's Restaurant", 'cafe', 'poi-review.json 2026-12-17: needs_review — House number 22 on شكري القوتلي — no house-number layer exists.'),
    ('212 Café', 'cafe', 'poi-review.json 2026-12-17: needs_review — Junction check FAILED: شارع البحر and شارع 6 اكتوبر both exist in OSM but their polylines do not intersect in the data — the…'),
    ('Voss Coffee', 'cafe', "poi-review.json 2026-12-17: needs_review — Landmark 'البنك الأهلي' is not in the OSM data (already in KNOWN_UNPLACED with no coords) — cannot pick a point."),
    ('Pianolla', 'cafe', 'poi-review.json 2026-12-17: needs_review — House number 32 on شارع عنتر خضر — no house-number layer exists.'),
    ('كيان كافيه ومطعم', 'cafe', "poi-review.json 2026-12-17: needs_review — Area only (السبع بنات is not a named way/place in OSM); 'بوابة نادي الموظفين' is not in the data — cannot pick a point."),
    ('بن كافيين', 'cafe', "poi-review.json 2026-12-17: needs_review — Landmark 'مكتب الصحة' is not in the OSM data — cannot pick a point."),
    ('Espresso Cafe', 'cafe', "poi-review.json 2026-12-17: needs_review — Landmark 'بنزايون' is not in the OSM data — cannot pick a point."),
    ('City Remondes', 'shop', "poi-review.json 2026-12-17: needs_review — House number 34; 'شارع مدرسة التجارة' is not an OSM way name (it is the in-game label alias of شكري القوتلي) — no house-number…"),
    ('G.M. For Women', 'shop', "poi-review.json 2026-12-17: needs_review — 'متفرع من' is not a junction address and no number is given; 'شارع مدرسة التجارة' is not an OSM way name."),
    ('Town Team', 'shop', "poi-review.json 2026-12-17: needs_review — Street name alone (OSM 'شارع شكرى القواتلى' exists) — no number, junction or landmark to pick a point."),
    ('نونة موضة', 'shop', "poi-review.json 2026-12-17: needs_review — Landmark 'درك ستور' is not in the OSM data — cannot pick a point."),
    ('جيلي كيدز', 'shop', "poi-review.json 2026-12-17: needs_review — Street exists in OSM but 'متفرع من' is not a junction address and no number is given."),
    ('Lupo Mens Wear', 'shop', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع عبد الرحمن عيد exists in OSM) — no number, junction or landmark to pick a point.'),
    ('سنتر أولاد الزرقا', 'shop', "poi-review.json 2026-12-17: needs_review — Landmark 'مجوهرات جيد' is not in the OSM data — cannot pick a point."),
    ('Embrator', 'shop', "poi-review.json 2026-12-17: needs_review — Street name alone (OSM 'شارع شكرى القواتلى' exists) — no number, junction or landmark to pick a point."),
    ('زين', 'shop', "poi-review.json 2026-12-17: needs_review — ميدان الشون is not a named way in OSM; the repo's shoun-square pin (30.9647, 31.1628) marks the square itself, an area —…"),
    ('مذهلة للعباية الخليجي', 'shop', "poi-review.json 2026-12-17: needs_review — Street name alone — and in the game network OSM 'شارع البحر' covers only the southern stretch."),
    ('Apricote Fashion', 'shop', "poi-review.json 2026-12-17: needs_review — Landmark 'مسجد قادوس' is not in the OSM data; 'المشحمة' area is not a named way — cannot pick a point."),
    ('صلاح للملابس الرجالي', 'shop', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع عادل الرفاعي exists in OSM) — no number, junction or landmark to pick a point.'),
    ("AN1 Men's Fashion", 'shop', "poi-review.json 2026-12-17: needs_review — 'العباسي الجديد' is not a named way in OSM; 'مدرسة طه حسين' is not in the data — cannot pick a point."),
    ('كونكريت Mahalla', 'shop', 'poi-review.json 2026-12-17: needs_review — ميدان المشحمة is not a named way in OSM — cannot pick a point.'),
    ('سنتر العبودي', 'shop', 'poi-review.json 2026-12-17: needs_review — شارع الدقاق exists in OSM but the address gives a market area (سوق الحدادين), not a number/junction/landmark — cannot pick a…'),
    ('سنتر أحمد حامد للملابس الجاهزة', 'shop', "poi-review.json 2026-12-17: needs_review — 'شارع سوق الجمعة' is not a named way in OSM; the pharmacies/markets named are not in the data — cannot pick a point."),
    ('Free Line Fashion', 'shop', "poi-review.json 2026-12-17: needs_review — House number 20 on شارع عبد الرحمن عيد — no house-number layer exists ('متفرع من' is not a junction address)."),
    ('Joex', 'shop', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الجيش exists in OSM) — no number, junction or landmark to pick a point.'),
    ('عثمان نيو للانجيري', 'shop', "poi-review.json 2026-12-17: needs_review — Street exists in OSM but 'عند الموقف' is ambiguous (which station?) and no number/junction is given — cannot pick a point."),
    ('ستينج', 'shop', "poi-review.json 2026-12-17: needs_review — Street name alone — and in the game network OSM 'شارع البحر' covers only the southern stretch."),
    ('أبو كريم', 'supermarket', "poi-review.json 2026-12-17: needs_review — 'شارع البوسطة' is not a named way in OSM — cannot pick a point."),
    ('أسواق فتح الله', 'supermarket', "poi-review.json 2026-12-17: needs_review — Different address from the existing destination fathallah (Ahmed's coords 30.958246, 31.168156, no 'أبراج النصر' address);…"),
    ('النجار', 'supermarket', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع 23 يوليو exists in OSM) — no number, junction or landmark to pick a point.'),
    ('بيم مصر', 'supermarket', "poi-review.json 2026-12-17: needs_review — Street exists in OSM but 'متفرع من' is not a junction address and no number is given."),
    ('سوبر ماركت حمادة', 'supermarket', "poi-review.json 2026-12-17: needs_review — 'العباسي القديم' is not a named way in OSM (only 'شارع اسماعيل العباسى', a different street) — cannot pick a point."),
    ('سوبر ماركت خوليو', 'supermarket', "poi-review.json 2026-12-17: needs_review — 'شارع الشيشتاوي عيدة' is not a named way in OSM ('شارع صندفه' exists but is a different name); area references only — cannot…"),
    ('خير زمان', 'supermarket', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع نعمان الأعصر exists in OSM) — no number, junction or landmark to pick a point.'),
    ('سوبر ماركت عيد', 'supermarket', "poi-review.json 2026-12-17: needs_review — 'العباسي القديم' is not a named way in OSM — cannot pick a point."),
    ('سوبر ماركت كشك', 'supermarket', "poi-review.json 2026-12-17: needs_review — 'شارع كنيسة الأروام' is not a named way in OSM — cannot pick a point."),
    ('كازيون', 'supermarket', 'poi-review.json 2026-12-17: needs_review — Junction check FAILED: شارع خضر and شارع سعد زغلول both exist in OSM but their polylines do NOT intersect in the Geofabrik…'),
    ('ماركت أبو أحمد', 'supermarket', "poi-review.json 2026-12-17: needs_review — Street name alone (شارع محب exists in OSM); 'امتداد' gives no point along it."),
    ('مرحبا', 'supermarket', 'poi-review.json 2026-12-17: needs_review — House number 40 on شارع عادل الرفاعي — no house-number layer exists.'),
    ('نعيم ماركت', 'supermarket', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع محمود عيد exists in OSM) — no number, junction or landmark to pick a point.'),
    ('أسواق الحنفي', 'supermarket', 'poi-review.json 2026-12-17: needs_review — Both streets exist in OSM but no junction/number is stated (ميدان الإمام is an area, not a corner address) — cannot pick a…'),
    ('آسيا', 'supermarket', "poi-review.json 2026-12-17: needs_review — Street name alone (OSM 'شارع شكرى القواتلى' exists) — no number, junction or landmark to pick a point."),
    ('ميني ماركت أمير', 'supermarket', "poi-review.json 2026-12-17: needs_review — Area only: السبع بنات is not a named place in OSM, and no OSM way is named 'شارع الفتح' (only مسجد الفتح variants) — cannot…"),
    ('Opera', 'supermarket', "poi-review.json 2026-12-17: needs_review — Street name alone — and in the game network OSM 'شارع البحر' covers only the southern stretch."),
    ('Buy & Fly', 'supermarket', "poi-review.json 2026-12-17: needs_review — 'ممر الشركة' is an alley/passage name, not a named way in OSM — cannot pick a point."),
    ('مستشفى 6 أكتوبر التخصصي', 'hospital', "poi-review.json 2026-12-17: needs_review — Landmark 'عمارات الأوقاف' is not in the OSM data; شارع البحر alone cannot pin it."),
    ('مستشفى دار الصفوة', 'hospital', 'poi-review.json 2026-12-17: needs_review — House number 8 on شارع حمزة بن عبد المطلب (exists in OSM) — no house-number layer exists.'),
    ('مستشفى الرواد التخصصي', 'hospital', "poi-review.json 2026-12-17: needs_review — 'شارع غيدة' is not a named way in OSM; landmark 'مركز القلب' is not in the data either — cannot pick a point."),
    ('مستشفى الجمعية الخيرية', 'hospital', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع أحمد العيسوي exists in OSM) — no number, junction or landmark to pick a point.'),
    ('مستشفى الجمعية الشرعية للأطفال المبتسرين', 'hospital', "poi-review.json 2026-12-17: needs_review — Street name alone (OSM 'شارع الدكتور سعيد' exists) — no number, junction or landmark to pick a point."),
    ('مستشفى النور التخصصي', 'hospital', "poi-review.json 2026-12-17: needs_review — House number 9 on شارع طلعت حرب (exists in OSM) — no house-number layer exists; 'مجمع المحاكم' is not in the data."),
    ('مستشفى مدينة الشفاء', 'hospital', "poi-review.json 2026-12-17: needs_review — Street name alone (OSM 'شارع شكرى القواتلى' exists) — no number, junction or landmark to pick a point."),
    ('مستشفى الهدى الدولي', 'hospital', 'poi-review.json 2026-12-17: needs_review — Address conflict in the sources themselves (مدخل السبع بنات vs شارع صلاح الدين) and neither gives a point — cannot pick a point.'),
    ('مستشفى الدرة التخصصي', 'hospital', "poi-review.json 2026-12-17: needs_review — Landmark 'مركز القلب' is not in the OSM data; تقسيم الشامي is an area — cannot pick a point."),
    ('مستشفى الزهراء التخصصي', 'hospital', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع عبد المنعم سالم exists in OSM) — no number, junction or landmark to pick a point.'),
    ('المستشفى التخصصي', 'hospital', "poi-review.json 2026-12-17: needs_review — Area only (منطقة الحلقة; OSM has 'شارع الحلقة القديم' but the address names no street/number/junction) — cannot pick a point."),
    ('مركز أمراض القلب بالمحلة', 'hospital', 'poi-review.json 2026-12-17: needs_review — Area only (أبو شاهين); the centre itself is not an OSM POI in the data — cannot pick a point. Note: it is also cited as a…'),
    ('نادي غزل المحلة', 'club', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع الإنتاج exists in OSM) — no gate/point given. NOT a duplicate of ghazl-stadium: the club and the…'),
    ('نادي الصيد الرياضي', 'club', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع نادي الشرطة exists in OSM); the neighbouring club is not in the data — cannot pick a point.'),
    ('نادي ضباط الشرطة', 'club', 'poi-review.json 2026-12-17: needs_review — Street name alone (شارع نادي الشرطة exists in OSM); the neighbouring club is not in the data — cannot pick a point.'),
    ('نادي 23 يوليو الرياضي', 'club', 'poi-review.json 2026-12-17: needs_review — ميدان البندر is not a named way/place in the OSM data; a square is an area, not a point — cannot pick a point.'),
    ('ملاعب فرع غزل المحلة 1', 'pitch', 'poi-review.json 2026-12-17: needs_review — Inside the Ghazl complex with no gate or point specified — the list itself says the point needs determining. Cannot pick a point.'),
    ('ملاعب فرع غزل المحلة 2', 'pitch', 'poi-review.json 2026-12-17: needs_review — Inside the Ghazl complex with no gate or point specified — the list itself says the point needs determining. Cannot pick a point.'),
    ('الملعب الأوروبي', 'pitch', "poi-review.json 2026-12-17: needs_review — 'طريق نادي الصيد' is not a named way in OSM — cannot pick a point."),
    ('الملعب الإيطالي', 'pitch', 'poi-review.json 2026-12-17: needs_review — No street in the published address (the list says so itself) — cannot pick a point.'),
    ('ملعب طريق استاد غزل المحلة', 'pitch', "poi-review.json 2026-12-17: needs_review — 'قرب استاد غزل المحلة' is a vague proximity, not a point — cannot pick a point (stadium pin ghazl-stadium exists, but 'near…"),
    ('سينما الشعب — مسرح 23 يوليو', 'cinema', "poi-review.json 2026-12-17: needs_review — Street + landmark ('قسم أول المحلة') but neither gives a point: the police station is not in the OSM data and شارع البحر alone…"),
    ('سينما الجوهرة', 'cinema', 'poi-review.json 2026-12-17: needs_review — Street name alone; operation unverified (the list notes the guide is old) — check operation/location before making it an…'),
    ('سينما مصر المحلة', 'cinema', "poi-review.json 2026-12-17: needs_review — Area only, no street. NOT the same as the OSM POI 'سينيما مصر غزل المحلة' (cinema, 30.967582, 31.1681938 in…"),
    ('سينما مبارك', 'cinema', 'poi-review.json 2026-12-17: needs_review — Area only (منشية مبارك is a named area in OSM but not a point); operation unconfirmed per the list — check before making it an…'),
    ('مول خان الخليلي', 'mall', "poi-review.json 2026-12-17: needs_review — Landmark 'شركة نور الإيمان' is not in the OSM data; شارع الدكتور سعيد alone cannot pin it."),
    ('سيتي مول', 'mall', "poi-review.json 2026-12-17: needs_review — 'سكة طنطا' is not a named way in OSM ('طريق المحله, طنطا' is the Tanta road, which runs out of the map west); no point along…"),
    ('مول الشناوي للمفروشات', 'mall', "poi-review.json 2026-12-17: needs_review — Landmarks 'مجلس المدينة' / 'شركة الأمل' are not in the OSM data — cannot pick a point. Note: a furnishings centre, not a large…"),
    ('مول السعدني للمفروشات', 'mall', "poi-review.json 2026-12-17: needs_review — 'قرب مطعم البغل القديم' is vague and it is unclear the OSM node 'مطاعم البغل الكبرى' (30.9791778, 31.1755668) is the 'old'…"),
    ('Family Mall', 'mall', "poi-review.json 2026-12-17: needs_review — Street name alone — and in the game network OSM 'شارع البحر' covers only the southern stretch."),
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
    '// own coords (2026-12-16) and his map screenshots + words (2026-12-17)\n'
    '// for the Alban/Didousia complex pin fix (C Square, Dota, KFC) —\n'
    '// the old Meta Places listing for ألبان مشعل is superseded by them.\n'
    '// Ahmed\'s later shop list merges in from tools/ahmed-shops.json\n'
    '// automatically — see the format documented there and in NOTES.md\n'
    '// (Phase 2). No Google Maps data, no invented coordinates. Entries\n'
    '// with verified:false have only approximate (~) coordinates in the\n'
    '// research files.\n'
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
