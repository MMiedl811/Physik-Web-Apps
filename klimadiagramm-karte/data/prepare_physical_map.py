"""Prepare the local physical basemap from two Natural Earth source files."""

import argparse
import json
import math
from pathlib import Path

from PIL import Image
from shapely import box, make_valid
from shapely.geometry import shape
from shapely.ops import polylabel

HERE = Path(__file__).resolve().parent


def write_relief(source):
    image = Image.open(source).convert("RGB")
    if image.size != (10800, 5400):
        raise ValueError("Unexpected Natural Earth raster extent")

    def render(zoom, tile_x, tile_y, size):
        # The source raster covers -180…180° and 90…-90° in equal degree steps.
        # Build a piecewise inverse Web Mercator transform before resizing.
        side = 2 ** zoom
        left = tile_x * image.width / side
        right = (tile_x + 1) * image.width / side

        def source_y(row):
            fraction = (tile_y + row / size) / side
            latitude = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * fraction))))
            return (90 - latitude) * image.height / 180

        mesh = []
        for y in range(0, size, 16):
            bottom = min(y + 16, size)
            top_source, bottom_source = source_y(y), source_y(bottom)
            mesh.append(((0, y, size, bottom),
                         (left, top_source, left, bottom_source, right, bottom_source, right, top_source)))
        reprojected = image.transform((size, size), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
        target = HERE / "relief" / str(zoom) / str(tile_x) / f"{tile_y}.webp"
        target.parent.mkdir(parents=True, exist_ok=True)
        reprojected.save(target, quality=85, method=6)

    render(0, 0, 0, 2048)
    for x in range(2):
        for y in range(2):
            render(1, x, y, 4096)


def write_labels(source):
    classes = {
        "Range/mtn": "mountain",
        "Foothills": "mountain",
        "Plateau": "plateau",
        "Desert": "desert",
    }
    output = []
    features = json.loads(source.read_text(encoding="utf-8"))["features"]
    for feature in features:
        record = feature["properties"]
        kind = classes.get(record["FEATURECLA"])
        name = record["NAME_DE"] or record["NAME_EN"] or record["NAME"]
        if not kind or not name:
            continue
        rank = record["SCALERANK"]
        geometry = make_valid(shape(feature["geometry"]))
        polygon = max(geometry.geoms, key=lambda part: part.area) if geometry.geom_type != "Polygon" else geometry
        if polygon.is_empty or polygon.geom_type != "Polygon":
            continue
        point = polygon.centroid
        if not polygon.contains(point):
            point = polylabel(polygon, tolerance=0.075)

        def label(anchor, regional=False):
            output.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [round(anchor.x, 4), round(anchor.y, 4)]},
                "properties": {"name": name, "rank": rank, "kind": kind, "regional": regional},
            })

        label(point)
        if rank > 3 or kind != "mountain":
            continue
        # A long range needs labels away from its center at regional zooms.
        # Keep anchors inside the original outlines, using a sparse four-degree grid.
        west, south, east, north = geometry.bounds
        for x in range(4 * math.floor(west / 4), math.ceil(east), 4):
            for y in range(4 * math.floor(south / 4), math.ceil(north), 4):
                portion = geometry.intersection(box(x, y, x + 4, y + 4))
                if portion.area < 0.65:
                    continue
                regional = portion.representative_point()
                if point.distance(regional) >= 3.2:
                    label(regional, regional=True)

    result = {"type": "FeatureCollection", "features": output}
    (HERE / "physical-labels.geojson").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("relief_tiff", type=Path)
    parser.add_argument("regions_geojson", type=Path)
    args = parser.parse_args()
    write_relief(args.relief_tiff)
    write_labels(args.regions_geojson)
