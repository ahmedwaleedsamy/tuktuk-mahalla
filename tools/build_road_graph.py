#!/usr/bin/env python3
"""Build road-graph.js (nodes/edges) from the local streets.js data.

Phase 3 — map graph. NO network: reads ../streets.js (already built by
build_streets.py from the Overpass corridor extract, DP-simplified at 4 m)
and emits a routable graph in the same metre coordinate system
(x east / z south, origin lat 30.9724, lon 31.1683).

Method:
  1. Candidate node points = every polyline endpoint, plus every vertex
     that lies within SNAP_M of a segment of a *different* polyline
     (crossing / T-junction), plus proper segment-segment intersections
     between different polylines.
  2. Candidate points within SNAP_M of each other are merged (union-find
     over a spatial grid) into one node at the cluster centroid.
  3. Each polyline is split at its nodes and at every crossing with
     another polyline's geometry; consecutive node-to-node runs become
     edges carrying {from, to, name, roadClass, points} (full shape).
  4. Exact duplicate edges (same node pair + same shape, either
     direction) are dropped; zero-length edges are dropped.

Output: ../road-graph.js — const ROAD_GRAPH = {meta, nodes, edges}.
  nodes: [{id, x, z}]            (id "n0", "n1", ...)
  edges: [{id, from, to, name, roadClass, points}]
  points: [[x, z], ...] in metres, first = from-node coords, last = to-node.

Usage: python3 build_road_graph.py   (run from tools/; writes ../road-graph.js)
Re-run after any rebuild of streets.js.
"""
import json, math, re
from collections import defaultdict

SNAP_M = 5.0        # merge endpoints / snap junctions within this distance
GRID = 25.0         # spatial-hash cell size (metres)

# ------------------------------------------------------------------ load
with open('../streets.js') as f:
    src = f.read()
line = next(l for l in src.splitlines() if l.startswith('const STREETS = '))
STREETS = json.loads(line[len('const STREETS = '):].rstrip(';'))

# polylines: list of dicts {name, cls, pts:[(x,z),...]}
polys = []
for st in STREETS:
    for line in st['p']:
        if len(line) >= 2:
            polys.append({'name': st['n'], 'cls': st['c'],
                          'pts': [(float(p[0]), float(p[1])) for p in line]})
print(f"polylines in: {len(polys)}")

# ------------------------------------------------------------------ spatial index over segments
def cell_of(x, z):
    return (int(math.floor(x / GRID)), int(math.floor(z / GRID)))

seg_cells = defaultdict(list)   # cell -> list of (poly_idx, seg_idx)
segments = []                   # (poly_idx, seg_idx, x1, z1, x2, z2)
for pi, poly in enumerate(polys):
    pts = poly['pts']
    for si in range(len(pts) - 1):
        x1, z1 = pts[si]; x2, z2 = pts[si + 1]
        segments.append((pi, si, x1, z1, x2, z2))
        x0, x1c = min(x1, x2) - SNAP_M, max(x1, x2) + SNAP_M
        z0, z1c = min(z1, z2) - SNAP_M, max(z1, z2) + SNAP_M
        for cx in range(int(math.floor(x0 / GRID)), int(math.floor(x1c / GRID)) + 1):
            for cz in range(int(math.floor(z0 / GRID)), int(math.floor(z1c / GRID)) + 1):
                seg_cells[(cx, cz)].append(len(segments) - 1)

def nearby_segments(x, z):
    """Segment indices whose bbox (expanded by SNAP_M) covers (x, z)."""
    out = set()
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            out.update(seg_cells.get((cell_of(x, z)[0] + dx, cell_of(x, z)[1] + dz), ()))
    return out

def segments_in_bbox(x0, z0, x1, z1):
    """Segment indices whose bbox overlaps the given bbox (for long
    segments: a midpoint query would miss crossings near the ends)."""
    out = set()
    for cx in range(int(math.floor(x0 / GRID)), int(math.floor(x1 / GRID)) + 1):
        for cz in range(int(math.floor(z0 / GRID)), int(math.floor(z1 / GRID)) + 1):
            out.update(seg_cells.get((cx, cz), ()))
    return out

def pt_seg_dist(px, pz, x1, z1, x2, z2):
    """(distance, t, proj_x, proj_z) of point to segment."""
    dx, dz = x2 - x1, z2 - z1
    L2 = dx * dx + dz * dz
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - x1) * dx + (pz - z1) * dz) / L2))
    qx, qz = x1 + t * dx, z1 + t * dz
    return math.hypot(px - qx, pz - qz), t, qx, qz

def seg_intersect(x1, z1, x2, z2, x3, z3, x4, z4):
    """Proper crossing of two segments -> (x, z) or None (excludes touching at shared endpoints)."""
    d1x, d1z = x2 - x1, z2 - z1
    d2x, d2z = x4 - x3, z4 - z3
    den = d1x * d2z - d1z * d2x
    if abs(den) < 1e-9:
        return None
    t = ((x3 - x1) * d2z - (z3 - z1) * d2x) / den
    u = ((x3 - x1) * d1z - (z3 - z1) * d1x) / den
    if 0.0 < t < 1.0 and 0.0 < u < 1.0:
        return (x1 + t * d1x, z1 + t * d1z)
    return None

# ------------------------------------------------------------------ candidate node points
# cand: list of (x, z, kind) ; kind 'end' | 'touch' | 'cross'
cand = []
for pi, poly in enumerate(polys):
    pts = poly['pts']
    cand.append((pts[0][0], pts[0][1], 'end'))
    cand.append((pts[-1][0], pts[-1][1], 'end'))
    for v in pts[1:-1]:
        hit = False
        for si in nearby_segments(v[0], v[1]):
            qpi, _, x1, z1, x2, z2 = segments[si]
            if qpi == pi:
                continue
            d, _, _, _ = pt_seg_dist(v[0], v[1], x1, z1, x2, z2)
            if d <= SNAP_M:
                hit = True
                break
        if hit:
            cand.append((v[0], v[1], 'touch'))
# proper crossings between different polylines
checked_pairs = set()
for si, (pi, _, x1, z1, x2, z2) in enumerate(segments):
    # candidate segments anywhere along this segment (bbox query, not
    # midpoint: long segments cross other streets far from their middle)
    for sj in segments_in_bbox(min(x1, x2) - SNAP_M, min(z1, z2) - SNAP_M,
                               max(x1, x2) + SNAP_M, max(z1, z2) + SNAP_M):
        if sj <= si:
            continue
        qpi, _, a1, b1, a2, b2 = segments[sj]
        if qpi == pi:
            continue
        key = (si, sj)
        if key in checked_pairs:
            continue
        checked_pairs.add(key)
        p = seg_intersect(x1, z1, x2, z2, a1, b1, a2, b2)
        if p:
            cand.append((p[0], p[1], 'cross'))
print(f"candidate node points: {len(cand)} "
      f"(ends {sum(1 for c in cand if c[2]=='end')}, "
      f"touch {sum(1 for c in cand if c[2]=='touch')}, "
      f"cross {sum(1 for c in cand if c[2]=='cross')})")

# ------------------------------------------------------------------ merge candidates within SNAP_M (union-find)
parent = list(range(len(cand)))
def find(a):
    while parent[a] != a:
        parent[a] = parent[parent[a]]
        a = parent[a]
    return a
def union(a, b):
    ra, rb = find(a), find(b)
    if ra != rb:
        parent[rb] = ra

cand_grid = defaultdict(list)
for i, (x, z, _) in enumerate(cand):
    cand_grid[cell_of(x, z)].append(i)
for i, (x, z, _) in enumerate(cand):
    cx, cz = cell_of(x, z)
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            for j in cand_grid.get((cx + dx, cz + dz), ()):
                if j <= i:
                    continue
                if math.hypot(cand[j][0] - x, cand[j][1] - z) <= SNAP_M:
                    union(i, j)

clusters = defaultdict(list)
for i in range(len(cand)):
    clusters[find(i)].append(i)
nodes = []          # {id, x, z}
node_of_cand = {}   # candidate idx -> node id
for root, members in clusters.items():
    x = sum(cand[i][0] for i in members) / len(members)
    z = sum(cand[i][1] for i in members) / len(members)
    nid = len(nodes)
    nodes.append({'id': f'n{nid}', 'x': round(x, 1), 'z': round(z, 1)})
    for i in members:
        node_of_cand[i] = nid
print(f"nodes after merging within {SNAP_M} m: {len(nodes)}")

# node lookup grid (for snapping any point to its node within SNAP_M)
node_grid = defaultdict(list)
for n in nodes:
    node_grid[cell_of(n['x'], n['z'])].append(n)
def snap_node(x, z):
    """Node id whose coords are within SNAP_M of (x, z), or None."""
    cx, cz = cell_of(x, z)
    best, bestd = None, SNAP_M
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            for n in node_grid.get((cx + dx, cz + dz), ()):
                d = math.hypot(n['x'] - x, n['z'] - z)
                if d <= bestd:
                    best, bestd = n, d
    return best['id'] if best else None

# ------------------------------------------------------------------ split points per segment
# For each polyline segment, collect split parameters:
#  (t, x, z, node_id_or_None) — node_id when the split point is a node.
split_at = defaultdict(list)   # (poly_idx, seg_idx) -> list of splits
for pi, poly in enumerate(polys):
    pts = poly['pts']
    for si in range(len(pts) - 1):
        x1, z1 = pts[si]; x2, z2 = pts[si + 1]
        # endpoints that are nodes
        for t, (px, pz) in ((0.0, (x1, z1)), (1.0, (x2, z2))):
            nid = snap_node(px, pz)
            if nid is not None:
                split_at[(pi, si)].append((t, px, pz, nid))
        # interior vertices of OTHER polylines / crossings lying on this segment
        for sj in segments_in_bbox(min(x1, x2) - SNAP_M, min(z1, z2) - SNAP_M,
                                   max(x1, x2) + SNAP_M, max(z1, z2) + SNAP_M):
            qpi, qsi, a1, b1, a2, b2 = segments[sj]
            if qpi == pi:
                continue
            # other polyline's endpoints on this segment
            for (px, pz) in ((a1, b1), (a2, b2)):
                d, t, qx, qz = pt_seg_dist(px, pz, x1, z1, x2, z2)
                if d <= SNAP_M and 0.0 < t < 1.0:
                    nid = snap_node(px, pz)
                    if nid is not None:
                        split_at[(pi, si)].append((t, qx, qz, nid))
            # proper crossing
            p = seg_intersect(x1, z1, x2, z2, a1, b1, a2, b2)
            if p:
                _, t, _, _ = pt_seg_dist(p[0], p[1], x1, z1, x2, z2)
                nid = snap_node(p[0], p[1])
                if nid is not None and 0.0 < t < 1.0:
                    split_at[(pi, si)].append((t, p[0], p[1], nid))

# ------------------------------------------------------------------ build edges
edges = []
seen_edge = set()
skipped_no_node = [0]
for pi, poly in enumerate(polys):
    pts = poly['pts']
    # walk the polyline, cutting at node splits; keep shape points
    run = []            # list of (x, z, node_id_or_None)
    def flush(run):
        if len(run) < 2:
            return
        a, b = run[0], run[-1]
        if a[2] is None or b[2] is None or a[2] == b[2]:
            skipped_no_node[0] += 1
            return
        shape = [[round(x, 1), round(z, 1)] for (x, z, _) in run]
        shape_t = tuple(tuple(p) for p in shape)
        key = (a[2], b[2], shape_t)
        rev = (b[2], a[2], tuple(reversed(shape_t)))
        if key in seen_edge or rev in seen_edge:
            return
        seen_edge.add(key)
        edges.append({'id': f'e{len(edges)}', 'from': a[2], 'to': b[2],
                      'name': poly['name'], 'roadClass': poly['cls'],
                      'points': shape})
    for si in range(len(pts) - 1):
        x1, z1 = pts[si]; x2, z2 = pts[si + 1]
        splits = sorted(split_at.get((pi, si), []), key=lambda s: s[0])
        # start of segment
        if si == 0:
            nid = snap_node(x1, z1)
            run = [(x1, z1, nid)]
        # interior splits (t strictly between 0 and 1)
        for (t, qx, qz, nid) in splits:
            if t <= 0.0 or t >= 1.0:
                continue
            run.append((qx, qz, nid))
            flush(run)
            run = [(qx, qz, nid)]
        # end of segment
        nid = snap_node(x2, z2)
        run.append((x2, z2, nid))
        if si == len(pts) - 2:
            flush(run)

print(f"edges: {len(edges)} (runs skipped: no node at one/both ends or "
      f"zero-length: {skipped_no_node[0]})")

# ------------------------------------------------------------------ stats: connectivity
adj = defaultdict(set)
for e in edges:
    adj[e['from']].add(e['to'])
    adj[e['to']].add(e['from'])
used_nodes = set(adj)
isolated = [n['id'] for n in nodes if n['id'] not in used_nodes]
print(f"nodes used by >=1 edge: {len(used_nodes)}; isolated nodes: {len(isolated)}")
# largest connected component (BFS)
seen = set()
largest = 0
for nid in used_nodes:
    if nid in seen:
        continue
    stack, comp = [nid], 0
    seen.add(nid)
    while stack:
        u = stack.pop(); comp += 1
        for v in adj[u]:
            if v not in seen:
                seen.add(v); stack.append(v)
    largest = max(largest, comp)
print(f"largest connected component: {largest} nodes "
      f"({100.0 * largest / max(1, len(used_nodes)):.1f}% of used nodes)")
total_len = 0.0
for e in edges:
    ps = e['points']
    total_len += sum(math.hypot(ps[i + 1][0] - ps[i][0], ps[i + 1][1] - ps[i][1])
                     for i in range(len(ps) - 1))
print(f"total edge length: {total_len / 1000:.1f} km")
deg1 = sum(1 for nid in used_nodes if len(adj[nid]) == 1)
print(f"degree-1 (dead-end) nodes: {deg1}")

# ------------------------------------------------------------------ write
meta = {'source': 'streets.js (OSM corridor extract, OSM base 2026-12-15T17:19:25Z)',
        'units': 'metres, x east / z south, origin lat 30.9724 lon 31.1683',
        'snap_m': SNAP_M, 'nodes': len(nodes), 'edges': len(edges),
        'largest_component_nodes': largest,
        'total_edge_km': round(total_len / 1000, 1)}
header = (
    '// road-graph.js — routable road graph for Toktok El Mahalla.\n'
    '// Built by tools/build_road_graph.py from the local streets.js data\n'
    '// (OpenStreetMap, corridor bbox lat 30.945-30.985, lon 31.140-31.180).\n'
    '// Data (c) OpenStreetMap contributors, ODbL. No live requests at play time.\n'
    '// Nodes = polyline endpoints + junctions (merged within 5 m).\n'
    '// Edges carry {from, to, name, roadClass, points} in game metres.\n'
    '// Re-run tools/build_road_graph.py after any rebuild of streets.js.\n'
)
out = header + 'const ROAD_GRAPH = ' + json.dumps(
    {'meta': meta, 'nodes': nodes, 'edges': edges}, ensure_ascii=False) + ';\n'
with open('../road-graph.js', 'w') as f:
    f.write(out)
print(f"wrote ../road-graph.js ({len(out)} bytes)")
