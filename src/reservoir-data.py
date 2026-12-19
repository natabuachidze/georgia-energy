"""Drape the OpenStreetMap reservoir outline onto the existing Enguri relief."""

import json
from math import cos, floor, radians
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree

from shapely import constrained_delaunay_triangles, transform
from shapely.geometry import LineString, Polygon, box
from shapely.ops import polygonize, unary_union


ASSETS = Path(__file__).resolve().parents[1] / "assets"
RESERVOIR = "https://api.openstreetmap.org/api/0.6/relation/12569098/full"
CENTER_LAT = 42.789
CENTER_LON = 42.057
KM_PER_DEGREE = 111.195


def main():
    terrain = json.loads((ASSETS / "enguri-elevation.js").read_text(encoding="utf-8").split(" = ", 1)[1].strip().rstrip(";"))
    size, width, lowest = (terrain[key] for key in ("size", "widthKm", "min"))
    elevations = terrain["elevations"]
    lon_width = width / (KM_PER_DEGREE * cos(radians(CENTER_LAT)))
    lat_width = width / KM_PER_DEGREE

    def project(lon, lat):
        return 7 * (lon - CENTER_LON) / lon_width, 7 * (CENTER_LAT - lat) / lat_width

    def height(x, z):
        u = (x / 7 + .5) * (size - 1)
        v = (z / 7 + .5) * (size - 1)
        i, j = min(size - 2, floor(u)), min(size - 2, floor(v))
        a, b = u - i, v - j
        p = j * size + i
        if a + b <= 1:
            elevation = (1 - a - b) * elevations[p] + a * elevations[p + 1] + b * elevations[p + size]
        else:
            elevation = (a + b - 1) * elevations[p + size + 1] + (1 - a) * elevations[p + size] + (1 - b) * elevations[p + 1]
        return (elevation - lowest) * 13.7 / (width * 1000) + .015

    request = Request(RESERVOIR, headers={"User-Agent": "EnguriEditorial/1.0"})
    with urlopen(request, timeout=25) as response:
        root = ElementTree.parse(response).getroot()
    nodes = {item.get("id"): (float(item.get("lon")), float(item.get("lat"))) for item in root.findall("node")}
    ways = {item.get("id"): item for item in root.findall("way")}
    relation = root.find("./relation[@id='12569098']")

    def boundary(role):
        return unary_union(list(polygonize([
            LineString([nodes[node.get("ref")] for node in ways[member.get("ref")].findall("nd")])
            for member in relation.findall("member") if member.get("role") == role
        ])))

    reservoir = transform(boundary("outer").difference(boundary("inner")), project, interleaved=False)
    reservoir = reservoir.intersection(box(-3.4999, -3.4999, 3.4999, 3.4999)).simplify(.006, preserve_topology=True)
    step = 7 / (size - 1)
    positions = []
    for j in range(size - 1):
        for i in range(size - 1):
            x = -3.5 + i * step
            z = -3.5 + j * step
            a, b, c, d = (x, z), (x + step, z), (x, z + step), (x + step, z + step)
            for cell in ((a, c, b), (b, c, d)):
                clipped = reservoir.intersection(Polygon(cell))
                for triangle in constrained_delaunay_triangles(clipped).geoms:
                    for px, pz in list(triangle.exterior.coords)[:3]:
                        positions.extend((round(px, 4), round(height(px, pz), 4), round(pz, 4)))
    if not positions:
        raise ValueError("Reservoir does not overlap the Enguri relief")
    label = reservoir.representative_point()
    result = {"positions": positions, "anchor": [label.x, height(label.x, label.y), label.y]}
    output = "// OpenStreetMap contributors, ODbL 1.0. Relation 12569098; clipped to the relief.\n"
    output += "window.ENGURI_WATER = " + json.dumps(result, separators=(",", ":")) + ";\n"
    (ASSETS / "enguri-water.js").write_text(output, encoding="utf-8")


if __name__ == "__main__":
    main()
