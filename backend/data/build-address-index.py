"""Build the regional ODbL index from an osmium export in GeoJSONSeq format."""
import json
import math
import sys
from pathlib import Path

CENTER = (-61.168, -33.045)
PLACE_TYPES = {"city", "town", "village", "hamlet", "suburb"}


def distance(point, other):
    lon, lat = map(math.radians, point)
    other_lon, other_lat = map(math.radians, other)
    sine = math.sin((lat - other_lat) / 2)**2
    sine += math.cos(lat) * math.cos(other_lat) * math.sin((lon - other_lon) / 2)**2
    return 12742 * math.asin(min(1, math.sqrt(sine)))


def point_for(geometry):
    coordinates = geometry["coordinates"]
    if geometry["type"] == "Point":
        return coordinates
    if geometry["type"] == "LineString":
        return coordinates[len(coordinates) // 2]
    if geometry["type"] == "MultiPolygon":
        coordinates = coordinates[0]
    elif geometry["type"] != "Polygon":
        return None
    ring = coordinates[0][:-1]
    return [sum(pair[i] for pair in ring) / len(ring) for i in range(2)] if ring else None


def regional_features(path):
    with path.open(encoding="utf-8") as source:
        for line in source:
            feature = json.loads(line.lstrip("\x1e"))
            point = point_for(feature["geometry"])
            if point and distance(point, CENTER) <= 100:
                yield feature["properties"], point


def build(path):
    places = [(tags["name"], point) for tags, point in regional_features(path)
              if tags.get("place") in PLACE_TYPES and tags.get("name")]
    if not places:
        raise ValueError("No se encontraron localidades")
    entries = {(name, "", ""): point for name, point in places}
    for tags, point in regional_features(path):
        street, number = tags.get("addr:street"), tags.get("addr:housenumber")
        if not (street and number):
            street, number = tags.get("name"), ""
            if not (street and tags.get("highway")):
                continue
        if number and distance(point, CENTER) > 35:
            continue
        town = tags.get("addr:city") or tags.get("addr:town")
        if not town:
            town = min(places, key=lambda place: distance(point, place[1]))[0]
        for key in {(street, number, town), (street, "", town)}:
            if key not in entries or distance(point, CENTER) < distance(entries[key], CENTER):
                entries[key] = point
    return [[*key, *map(lambda value: round(value, 6), point)] for key, point in sorted(entries.items())]


if __name__ == "__main__":
    rows = build(Path(sys.argv[1]))
    Path(sys.argv[2]).write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(rows)} registros regionales, {sum(bool(r[1]) for r in rows)} alturas")
