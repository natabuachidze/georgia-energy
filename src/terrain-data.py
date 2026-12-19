"""Build the relief mesh from geoBoundaries and Mapzen Terrarium tiles."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from json import dump, load
from math import asinh, cos, floor, pi, radians, tan
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image
from shapely.geometry import box, shape
from shapely.ops import triangulate, unary_union

ZOOM = 8
WEST, EAST, SOUTH, NORTH = 39.98, 46.78, 41.0, 43.71
CENTER_LON, CENTER_LAT = (WEST + EAST) / 2, (NORTH + SOUTH) / 2
METERS_PER_UNIT = (EAST - WEST) * 111_195 * cos(radians(CENTER_LAT)) / 12
BASE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"


def fetch(url):
    return urlopen(Request(url, headers={"User-Agent": "EnguriEditorial/1.0"}), timeout=40)


def pixel(lon, lat):
    size = 256 * 2**ZOOM
    return ((lon + 180) / 360 * size, (1 - asinh(tan(radians(lat))) / pi) / 2 * size)


def tile(coord):
    x, y = coord
    with fetch(f"{BASE}/{ZOOM}/{x}/{y}.png") as response:
        return coord, Image.open(BytesIO(response.read())).convert("RGB")


def main():
    with fetch("https://www.geoboundaries.org/api/current/gbOpen/GEO/ADM0/") as response:
        info = load(response)
    with fetch(info["simplifiedGeometryGeoJSON"]) as response:
        polygon = unary_union([shape(f["geometry"]) for f in load(response)["features"]])
    polygon = polygon.simplify(0.009, preserve_topology=True)

    left, top = pixel(WEST, NORTH)
    right, bottom = pixel(EAST, SOUTH)
    coords = [(x, y) for y in range(int(top) // 256, int(bottom + 1) // 256 + 1)
              for x in range(int(left) // 256, int(right + 1) // 256 + 1)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        tiles = dict(pool.map(tile, coords))

    def height_at(lon, lat):
        x, y = pixel(lon, lat)
        x0, y0 = floor(x), floor(y)

        def sample(i, j):
            r, g, b = tiles[(i // 256, j // 256)].getpixel((i % 256, j % 256))
            return max(0, r * 256 + g + b / 256 - 32768)

        u, v = x - x0, y - y0
        return ((1 - v) * ((1 - u) * sample(x0, y0) + u * sample(x0 + 1, y0))
                + v * ((1 - u) * sample(x0, y0 + 1) + u * sample(x0 + 1, y0 + 1)))

    def project(lon, lat):
        elevation = height_at(lon, lat)
        return [round((lon - CENTER_LON) / (EAST - WEST) * 12, 4),
                round(elevation / METERS_PER_UNIT * 12.5, 4),
                round((CENTER_LAT - lat) * 111_195 / METERS_PER_UNIT, 4),
                round(elevation)]

    vertices, faces, vertex_ids = [], [], {}

    def index(lon, lat):
        key = (round(lon, 7), round(lat, 7))
        if key not in vertex_ids:
            vertex_ids[key] = len(vertices)
            vertices.append(project(*key))
        return vertex_ids[key]

    columns, rows = 154, 84
    for j in range(rows):
        y0, y1 = [SOUTH + (NORTH - SOUTH) * n / rows for n in (j, j + 1)]
        for i in range(columns):
            x0, x1 = [WEST + (EAST - WEST) * n / columns for n in (i, i + 1)]
            clipped = polygon.intersection(box(x0, y0, x1, y1))
            for triangle in triangulate(clipped):
                if not clipped.covers(triangle.representative_point()):
                    continue
                coords = list(triangle.exterior.coords)[:3]
                if not triangle.exterior.is_ccw:
                    coords.reverse()
                faces.append([index(*point) for point in coords])

    polygons = list(polygon.geoms) if polygon.geom_type == "MultiPolygon" else [polygon]
    borders = [[project(*point)[:3] for point in poly.exterior.coords] for poly in polygons
               if poly.area > 0.02]

    # Approximate locations from the Georgian power-system map. Enguri is marked at the dam.
    stations = [(42.03194, 42.75917), (45.086, 41.432), (42.706, 42.131),
                (41.785, 42.648), (44.644, 42.741), (44.063, 42.012)]
    result = {"vertices": vertices, "triangles": faces, "borders": borders,
              "stations": [project(*pt)[:3] for pt in stations]}
    path = Path(__file__).resolve().parents[1] / "assets" / "georgia-relief.js"
    with path.open("w", encoding="utf-8") as output:
        output.write("// geoBoundaries and Mapzen Terrain Tiles. See README.md.\nwindow.GEORGIA_RELIEF = ")
        dump(result, output, separators=(",", ":"))
        output.write(";\n")


if __name__ == "__main__":
    main()
