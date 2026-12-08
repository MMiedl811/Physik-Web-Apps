"""Build the local catalogue from the pinned NCEI min24 composites."""
import argparse
import csv
import hashlib
import io
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
SUBDIR = "data-composite-primary-parameters-min24"
ARCHIVE = "https://www.ncei.noaa.gov/archive/accession/0253808/data/0-data/"
SNAPSHOT = (
    "https://raw.githubusercontent.com/wmo-im/WMO-climatological-normals-CLINO/"
    "59660ef6e3d8d6ff8aa1b7afd88fc3a53fbf3fc5/data/"
)
FILES = {
    "TAVG": ("005", "13bb5cd31fa4b43522d7928822b02ea7147221edafd268984ed8cea9f3f0755b"),
    "PRCP": ("001", "213c0b74ebfe8244d5071e8947e55a4e2fb752853bc7908d3e734b350cef5971"),
}
HEADER = "Elem Rgn ID WIGOS_ID Latitude Longitude Elevation Country Station Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec Annual".split()
METADATA = {
    "TAVG": "171cf374e18a1e7be05bd776bfb803c5c03035df2632919bfecf8bc7d956750a",
    "PRCP": "141a150fb24df3f0ba5729cafed4bf53b71e83bcfdec3f6c12c3bc84cc78815a",
}
TERRITORIES = {
    ("3", "Chile", "00089056"): "AQ",
    ("4", "Curacao_a._S._Maarten", "00078866"): "SX",
}


def source_rows(relative, checksum, local):
    if local:
        data = (local / relative).read_bytes()
    else:
        for base in (ARCHIVE, SNAPSHOT):
            try:
                with urlopen(base + relative, timeout=12) as response:
                    data = response.read()
                if hashlib.sha256(data).hexdigest() == checksum:
                    break
            except OSError:
                continue
        else:
            raise ValueError(f"{relative}: gepinnte Quelldatei nicht erreichbar")
    if hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError(f"{relative}: unerwarteter Datenstand")
    return ([cell.strip() for cell in row] for row in csv.reader(io.StringIO(data.decode("utf-8-sig"), newline="")))


def read_source(parameter, local):
    filename = f"wmo_normals_9120_{parameter}_min24.csv"
    code, checksum = FILES[parameter]
    rows = source_rows(f"{SUBDIR}/{filename}", checksum, local)
    if [cell.strip() for cell in next(rows)] != HEADER:
        raise ValueError(f"{filename}: unerwarteter Tabellenkopf")
    for line, fields in enumerate(rows, 2):
        # An unquoted comma in the archived country label shifts these two entries.
        if len(fields) == 23 and fields[7] in ("Hong_Kong", "Macau") and fields[8] == "_China":
            del fields[8]
        if len(fields) != 22 or fields[0] != code:
            raise ValueError(f"{filename}:{line}: unerwartetes Datenformat")
        yield fields


def number(cell, minimum, maximum):
    if not re.fullmatch(r"[+-]?[0-9]+(?:\.[0-9]+)?", cell) or cell in {"-99.9", "-999.9", "-9999", "-9999.0"}:
        return None
    value = float(cell)
    return value if minimum <= value <= maximum else None


def station_files(parameter, local):
    rows = source_rows(f"metadata/wmo_normals_9120_{parameter}_meta.csv", METADATA[parameter], local)
    if next(rows) != ["Elem", "Rgn", "Country", "Status", "Latitude", "Longtiude", "Filename"]:
        raise ValueError("Unerwarteter Tabellenkopf in den Stationsmetadaten")
    by_location = defaultdict(set)
    for row in rows:
        if len(row) == 8 and row[2] in ("Hong_Kong", "Macau") and row[3] == "_China":
            del row[3]
        _, region, country, _, lat, lon, name = row
        by_location[(region, country, lat, lon)].add(name)
    return {key: next(iter(names)) for key, names in by_location.items() if len(names) == 1}


def index(parameter, local, reasons):
    index_by_id = defaultdict(list)
    filenames = station_files(parameter, local)
    for _, region, identifier, wigos, latitude, longitude, height, country, name, *data in read_source(parameter, local):
        lat, lon = number(latitude, -90, 90), number(longitude, -180, 180)
        if lat is None or lon is None or (lat, lon) == (0, 0):
            reasons[f"{parameter}: unbrauchbare Koordinaten"] += 1
            continue
        if identifier == "99999999":
            # Use the documented single-station file when available, or its WIGOS ID.
            identifier = filenames.get((region, country, latitude, longitude), "")
            if not identifier and re.fullmatch(r"[0-9]+-[0-9]+-[0-9]+-[A-Za-z0-9]+", wigos) and not wigos.endswith("-99999"):
                identifier = wigos
        if not identifier or not name:
            reasons[f"{parameter}: ohne eindeutige Kennung oder Namen"] += 1
            continue
        key = (region, country, identifier)
        elevation = number(height, -500, 9000)
        low, high = (-90, 58) if parameter == "TAVG" else (0, 15000)
        values = [number(value, low, high) for value in data]
        index_by_id[key].append((name, lat, lon, elevation, values))
    return index_by_id


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, help="NOAA-Datenordner mit min24-Unterordner")
    parser.add_argument("--output", type=Path, default=HERE / "stations.json")
    args = parser.parse_args()
    codes = {}
    for line in (HERE / "countries.txt").read_text(encoding="utf-8").splitlines():
        code, *names = line.split()
        codes.update(dict.fromkeys(names, code))
    places = json.loads((HERE / "places.json").read_text(encoding="utf-8"))
    reasons = Counter()
    temperature = index("TAVG", args.source_dir, reasons)
    rainfall = index("PRCP", args.source_dir, reasons)
    stations = []
    countries = defaultdict(set)
    for key in sorted(temperature.keys() | rainfall.keys()):
        precipitation_rows = rainfall.get(key, [])
        temperature_rows = temperature.get(key, [])
        if not temperature_rows or not precipitation_rows:
            reasons["nur ein Parameter zur Kennung"] += 1
            continue
        # The documented identifier is the join key. Matching source metadata
        # disambiguates national ID collisions and prevents cross-site joins.
        candidates = [
            (temp, rain)
            for temp in temperature_rows
            for rain in precipitation_rows
            if temp[:3] == rain[:3] and (temp[3] == rain[3] or None in (temp[3], rain[3]))
        ]
        for temp, rain in candidates:
            if sum(other[0] == temp or other[1] == rain for other in candidates) != 1:
                reasons["mehrdeutiger Parametertreffer"] += 1
                continue
            name, lat, lon, height, temperatures = temp
            precipitation = rain[4]
            if None in temperatures[:12] or None in precipitation[:12]:
                reasons["Monatswerte fehlen oder sind ungültig"] += 1
                continue
            region, country, identifier = key
            station_key = ":".join(key)
            code = TERRITORIES.get(key, codes[country])
            names = countries[code]
            if country != "Curacao_a._S._Maarten" and code == codes[country]:
                names.add(country.replace("_", " "))
            stations.append({
                "id": identifier, "name": name, "country": code,
                "lat": lat, "lon": lon, "height": height if height is not None else rain[3],
                "temperature": temperatures[:12], "rain": precipitation[:12],
                "annualTemperature": temperatures[-1], "annualRain": precipitation[-1],
                **({"places": places[station_key]} if station_key in places else {}),
            })
        reasons["Kennung ohne Standortübereinstimmung"] += len(temperature_rows) - len({(t[0], t[1], t[2]) for t, _ in candidates})
    output = {"period": "1991–2020", "countries": {code: sorted(names) for code, names in sorted(countries.items())}, "stations": stations}
    args.output.write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    print(f"{len(stations)} Stationen, {len(countries)} Länder/Gebiete. Importstatistik je Regel:")
    for reason, count in sorted(reasons.items()):
        print(f"  {count:5} {reason}")


if __name__ == "__main__":
    main()
