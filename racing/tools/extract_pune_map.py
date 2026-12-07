#!/usr/bin/env python3
"""Crop an ODbL Maharashtra PBF to a lightweight Pune game-map JSON."""
from __future__ import annotations
import argparse
import collections
import heapq
import json
import math
import pathlib
import time
import osmium

BOUNDS = (73.835, 18.490, 73.880, 18.535)  # west, south, east, north
CENTER_LON = (BOUNDS[0] + BOUNDS[2]) / 2
CENTER_LAT = (BOUNDS[1] + BOUNDS[3]) / 2
ROAD_WIDTH = {
    "motorway": 15.0, "trunk": 13.5, "primary": 12.0, "secondary": 10.0,
    "tertiary": 8.5, "unclassified": 7.0, "residential": 7.0,
    "living_street": 5.0, "service": 5.0, "pedestrian": 4.5,
    "track": 3.5, "cycleway": 2.8, "path": 2.4, "footway": 2.0,
    "steps": 1.6,
}
DRIVABLE = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "road"}


def project(lon: float, lat: float) -> tuple[float, float]:
    x = (lon - CENTER_LON) * 111320.0 * math.cos(math.radians(CENTER_LAT))
    z = -(lat - CENTER_LAT) * 110540.0
    return (round(x, 1), round(z, 1))


def parsed_height(tags, oid: int) -> float:
    raw = tags.get("height")
    if raw:
        try:
            value = float(raw.lower().replace("meters", "").replace("meter", "").replace("m", "").strip())
            if 2.5 <= value <= 120:
                return round(value, 1)
        except ValueError:
            pass
    try:
        levels = float(tags.get("building:levels", ""))
        if 1 <= levels <= 40:
            return round(levels * 3.05, 1)
    except ValueError:
        pass
    # Stable modest city-building variation where OSM has no height tag.
    return round(7.5 + (oid * 37 % 13) * 1.05, 1)


def best_route(graph, nodes, start_id, end_id):
    if start_id == end_id:
        return [start_id]
    distances = {start_id: 0.0}
    previous = {}
    queue = [(0.0, start_id)]
    while queue:
        distance, node = heapq.heappop(queue)
        if node == end_id:
            break
        if distance != distances.get(node):
            continue
        for neighbor, edge in graph.get(node, ()):
            candidate = distance + edge
            if candidate < distances.get(neighbor, float("inf")):
                distances[neighbor] = candidate
                previous[neighbor] = node
                heapq.heappush(queue, (candidate, neighbor))
    if end_id not in previous and end_id not in distances:
        raise RuntimeError(f"No connected road route between OSM nodes {start_id} and {end_id}")
    path = [end_id]
    while path[-1] != start_id:
        path.append(previous[path[-1]])
    path.reverse()
    return path


class PuneHandler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.nodes: dict[int, tuple[float, float]] = {}
        self.roads: list[dict] = []
        self.buildings: list[dict] = []
        self.graph = collections.defaultdict(list)
        self.node_count = 0
        self.road_way_count = 0
        self.building_way_count = 0

    def node(self, node):
        if not node.location.valid():
            return
        lon, lat = node.location.lon, node.location.lat
        if BOUNDS[0] <= lon <= BOUNDS[2] and BOUNDS[1] <= lat <= BOUNDS[3]:
            self.nodes[node.id] = (lon, lat)
            self.node_count += 1

    def way(self, way):
        tags = way.tags
        highway = tags.get("highway")
        building = tags.get("building")
        refs = [n.ref for n in way.nodes]

        if highway and highway not in {"proposed", "construction", "abandoned", "razed"}:
            runs = []
            run = []
            for ref in refs:
                location = self.nodes.get(ref)
                if location:
                    run.append((ref, location))
                else:
                    if len(run) >= 2:
                        runs.append(run)
                    run = []
            if len(run) >= 2:
                runs.append(run)
            for segment_index, run in enumerate(runs):
                points = [project(lon, lat) for _, (lon, lat) in run]
                if len(points) < 2:
                    continue
                width = ROAD_WIDTH.get(highway, 6.0)
                raw_width = tags.get("width")
                if raw_width:
                    try:
                        parsed = float(raw_width.lower().replace("m", "").strip())
                        if 2.0 <= parsed <= 32.0:
                            width = parsed
                    except ValueError:
                        pass
                lanes = tags.get("lanes")
                if not raw_width and lanes:
                    try:
                        width = min(24.0, max(4.0, float(lanes) * 3.2))
                    except ValueError:
                        pass
                self.roads.append({
                    "id": int(way.id), "part": segment_index, "class": highway,
                    "name": tags.get("name") or tags.get("name:en") or "",
                    "width": round(width, 1), "driveable": highway in DRIVABLE,
                    "points": [list(p) for p in points],
                })
                self.road_way_count += 1
            if highway in DRIVABLE:
                for run in runs:
                    for (node_a, (lon_a, lat_a)), (node_b, (lon_b, lat_b)) in zip(run, run[1:]):
                        ax, az = project(lon_a, lat_a)
                        bx, bz = project(lon_b, lat_b)
                        distance = math.hypot(bx - ax, bz - az)
                        if 0.3 < distance < 300:
                            self.graph[node_a].append((node_b, distance))
                            self.graph[node_b].append((node_a, distance))

        if building and building != "no" and len(refs) >= 4 and refs[0] == refs[-1]:
            coords = [self.nodes.get(ref) for ref in refs]
            if any(point is None for point in coords):
                return
            points = [project(lon, lat) for lon, lat in coords[:-1]]
            if len(points) < 3:
                return
            # Drop duplicate consecutive vertices and retain representative corners.
            compact = []
            for point in points:
                if not compact or math.hypot(point[0] - compact[-1][0], point[1] - compact[-1][1]) >= 0.65:
                    compact.append(point)
            if len(compact) > 36:
                stride = max(1, len(compact) // 32)
                compact = compact[::stride]
            if len(compact) < 3:
                return
            self.buildings.append({
                "id": int(way.id), "kind": building, "height": parsed_height(tags, way.id),
                "name": tags.get("name") or tags.get("name:en") or "",
                "priority": bool(tags.get("name") or tags.get("historic") or tags.get("amenity") or tags.get("tourism") or tags.get("building:levels") or tags.get("height")),
                "points": [list(p) for p in compact],
            })
            self.building_way_count += 1


def nearest_graph_node(graph, nodes, lon, lat):
    candidate_ids = graph.keys()
    target = project(lon, lat)
    return min(candidate_ids, key=lambda node_id: (project(*nodes[node_id])[0] - target[0]) ** 2 + (project(*nodes[node_id])[1] - target[1]) ** 2)


def make_route(handler):
    # Road-network route through central Pune landmarks; each leg follows OSM road nodes.
    anchors = [
        ("Deccan Gymkhana", 73.8410, 18.5168),
        ("Shaniwar Wada", 73.8553, 18.5195),
        ("Camp", 73.8755, 18.5108),
        ("Swargate", 73.8617, 18.5006),
        ("Sarasbaug", 73.8555, 18.5017),
    ]
    node_ids = [nearest_graph_node(handler.graph, handler.nodes, lon, lat) for _, lon, lat in anchors]
    node_ids.append(node_ids[0])
    path = []
    for start, end in zip(node_ids, node_ids[1:]):
        leg = best_route(handler.graph, handler.nodes, start, end)
        path.extend(leg[:-1])
    path.append(node_ids[0])
    return [list(project(*handler.nodes[node_id])) for node_id in path], anchors


def sample_buildings(buildings, max_total=9600, cell_size=230.0, per_cell=28):
    cells = collections.defaultdict(list)
    for building in buildings:
        cx = math.floor(building["points"][0][0] / cell_size)
        cz = math.floor(building["points"][0][1] / cell_size)
        # Keep all explicit landmarks first, then deterministic samples to cap geometry.
        priority = 1 if building["priority"] else 0
        key = (cx, cz)
        score = ((building["id"] * 2654435761) & 0xFFFFFFFF)
        cells[key].append((priority, score, building))
    selected = []
    for entries in cells.values():
        entries.sort(key=lambda item: (-item[0], item[1]))
        selected.extend(item[2] for item in entries[:per_cell])
    if len(selected) > max_total:
        selected.sort(key=lambda b: (not b["priority"], (b["id"] * 2654435761) & 0xFFFFFFFF))
        selected = selected[:max_total]
    return selected


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("pbf", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    args = parser.parse_args()
    handler = PuneHandler()
    start = time.time()
    handler.apply_file(str(args.pbf), locations=False)
    print(f"PBF parse: {time.time() - start:.1f}s; in-bounds nodes={handler.node_count}, road parts={handler.road_way_count}, building ways={handler.building_way_count}")
    if not handler.roads or not handler.graph:
        raise RuntimeError("No usable Pune road geometry found; refusing to create a placeholder map")
    route, anchors = make_route(handler)
    buildings = sample_buildings(handler.buildings)
    data = {
        "meta": {
            "city": "Pune, Maharashtra, India",
            "provider": "OpenStreetMap contributors via Geofabrik regional extract",
            "sourceUrl": "https://download.geofabrik.de/asia/india/western-zone/",
            "dataLicense": "Open Database License 1.0 (ODbL)",
            "licenseUrl": "https://www.openstreetmap.org/copyright",
            "attribution": "© OpenStreetMap contributors",
            "bounds": {"west": BOUNDS[0], "south": BOUNDS[1], "east": BOUNDS[2], "north": BOUNDS[3]},
            "center": {"lon": CENTER_LON, "lat": CENTER_LAT},
            "localCoordinates": "meters; x=east, z=south",
            "routeLandmarks": [name for name, _, _ in anchors],
            "extraction": "Pune-only clipped OSM road and building-way subset; buildings deterministically sampled for 8 GB target",
        },
        "roads": handler.roads,
        "buildings": buildings,
        "route": route,
        "routeAnchors": [{"name": name, "point": list(project(lon, lat))} for name, lon, lat in anchors],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {args.output} ({args.output.stat().st_size / 1024 / 1024:.2f} MiB); roads={len(handler.roads)}; buildings={len(buildings)}; route points={len(route)}")
    print("route length km:", round(sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(route, route[1:])) / 1000, 2))
    print("route anchors:", " -> ".join(name for name, _, _ in anchors))


if __name__ == "__main__":
    main()
