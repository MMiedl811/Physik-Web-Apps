# Klimadiagramm-Karte

## Klimanormalwerte

**Datensatz:** WMO Member Nations (2023), *WMO Climatological Standard Normals for 1991–2020*, NCEI Accession 0253808, NOAA National Centers for Environmental Information. Teilmenge TAVG und PRCP aus den globalen min24-Dateien. Abruf der verwendeten Kopie am 1. Dezember 2026. [DOI und Datensatz](https://doi.org/10.25921/800j-vn07) · [NCEI-Produktseite](https://www.ncei.noaa.gov/products/wmo-climate-normals) · [NOAA-Metadaten](https://data.noaa.gov/waf/NOAA/NESDIS/ncei/accessions/iso/xml/0253808.xml)

**Datenstand:** Die NCEI-Originaldateien stammen aus dem von der WMO bereitgestellten Archivabzug, Commit `59660ef6e3d8d6ff8aa1b7afd88fc3a53fbf3fc5` vom 18. Oktober 2024. Die Direktlinks des NCEI-Archivs waren beim Import nicht erreichbar. Ein Abgleich dieses Stands mit einer späteren NCEI-Archivversion steht aus. Die vier Eingaben sind durch die im Importskript hinterlegten SHA-256-Werte festgeschrieben. [WMO-Archivabzug](https://github.com/wmo-im/WMO-climatological-normals-CLINO/tree/59660ef6e3d8d6ff8aa1b7afd88fc3a53fbf3fc5/data)

Verwendete Originaldateien unterhalb des NCEI-Datenordners `data/0-data/` beziehungsweise `data/` der WMO-Kopie:

- `data-composite-primary-parameters-min24/wmo_normals_9120_TAVG_min24.csv` (005, mittlere Temperatur in °C)
- `data-composite-primary-parameters-min24/wmo_normals_9120_PRCP_min24.csv` (001, mittlere Niederschlagssumme in mm)
- `metadata/wmo_normals_9120_TAVG_meta.csv` und `metadata/wmo_normals_9120_PRCP_meta.csv` (Verweise auf die Dateien der einzelnen Stationen)
- Referenz für Format und Qualitätsregeln: `WMO-Normals-9120-Readme.pdf` und `documents/Explanatory_Information_Region1.pdf` bis `Explanatory_Information_Region6.pdf` im selben Archivabzug.

**Reproduzieren** aus dem Repository-Hauptverzeichnis mit Python 3 (Standardbibliothek):

```sh
python3 klimadiagramm-karte/data/import_normals.py
```

Der Import sucht die festgeschriebenen Bytes zunächst bei NCEI und dann im WMO-Archivabzug. Mit `--source-dir /pfad/zur/kopie/data` lassen sich dieselben Dateien lokal einlesen. `--output /pfad/zur/stations.json` legt eine getrennte Ausgabedatei an. Die App lädt den erzeugten Katalog `data/stations.json` unter ihrem eigenen Pfad. Zum lokalen Betrieb genügt ein statischer HTTP-Server, etwa `python3 -m http.server` im Repository-Hauptverzeichnis und anschließend `http://localhost:8000/klimadiagramm-karte/`.

### Auswahlregeln

- Der Import verbindet ausschließlich den gemeinsamen Archivstand 1991–2020. Primärschlüssel sind Region, archiviertes Land oder Gebiet und die dokumentierte achtstellige ID. Bei Platzhalter-ID dient der eindeutige Verweis auf dieselbe Einzelstationsdatei in den beiden Parameter-Metadaten als Kennung. Fehlt dieser Verweis, kommt eine dokumentierte WIGOS-ID ohne Platzhalter als Rückfall zum Einsatz. Stationsname und Koordinaten müssen übereinstimmen, vorhandene Höhen ebenfalls. Mehrdeutige Zuordnungen werden verworfen. Koordinaten werden direkt aus den Archivtabellen übernommen.
- Die min24-Fassung enthält NCEI-geprüfte Reihen mit mindestens 24 Jahren, sofern die Zahl der Beobachtungsjahre vorlag. Ohne diese Angabe setzt NCEI bei seinem Filter 30 Jahre an. Die Verbunddateien enthalten keine gesonderten Flag-Spalten. Leere Felder, numerische Fehlcodes wie `-99.9`, nichtnumerische Felder und Werte außerhalb der plausiblen Grenzen werden als fehlend behandelt. Erforderlich sind gültige Breiten- und Längengrade und zwölf gültige Monatswerte je Parameter. Ungültige Höhen bleiben leer. Monatswerte werden weder interpoliert noch durch Messwerte eines anderen Standorts ersetzt. Die bekannten unquotierten Kommata bei zwei Gebietsbezeichnungen werden beim Einlesen behandelt.
- Der fertige Stand umfasst **4.616 Stationen in 129 Ländern und Gebieten**. Ausgeschlossen wurden unter anderem 162 zusammenpassende Paare mit fehlenden Monatswerten und eine Kennung ohne Standortübereinstimmung. Unvollständige Parameterabdeckung im Archiv kann einzelne Länder aus der App ausschließen.
- Die Jahresfelder stammen aus den Originaldateien. Fehlende Jahreswerte werden sichtbar mit ≈ gekennzeichnet und aus arithmetischem Monatsmittel beziehungsweise der Summe der Monatsniederschläge angegeben. Der Walter-Lieth-Maßstab ordnet 10 °C und 20 mm derselben Höhe zu und staucht die Niederschlagsachse oberhalb 100 mm auf ein Zehntel. In der Monatsanzeige gilt N < 2T als trocken und N > 2T als feucht. Bei Gleichheit erscheint „Grenzfall“. Im Vergleich nutzen alle Diagramme dieselben Achsen. [Beschreibung der Darstellung beim Climate Service Center Germany](https://www.climate-service-center.de/imperia/md/images/csc/projekte/climatefactsheets/manual_cfs-update_march2016.pdf#page=12)
- `countries.txt` ordnet die Herkunftsbezeichnungen ISO-Gebietscodes für die deutsche Anzeige zu. Sint Maarten wird anhand der Stationsdatei 78866 aus der gemeinsamen Archivrubrik mit Curaçao lokalisiert. Station 89056 ist in den chilenischen Quelldateien als Antarktisstation ausgewiesen. `places.json` ergänzt belegbare Ortsbestandteile, Schreibvarianten und deutsche Ortsnamen anhand von Archivname und Stationsbeschreibung. Die App durchsucht diese Aliasliste und vorhandene Stationsnamen. Sie fragt keinen Geokodierungsdienst ab.

Der [offizielle Datensatzkatalog](https://catalog.data.gov/dataset/wmo-climatological-standard-normals-for-1991-2020-ncei-accession-0253808) führt [CC0 1.0](data/CC0-1.0.txt). Die NCEI-Metadaten nennen unter `otherRestrictions` die Zitierangabe und Haftungsgrenzen für den Datensatz. Herausgeber WMO/NOAA NCEI und Referenzperiode bleiben in der App sichtbar.

## Karte und Bibliothek

- **Physische Grundkarte:** Natural Earth, *Cross Blended Hypsometric Tints with Shaded Relief and Water* (1:50 Mio., Archiv `HYP_50M_SR_W.zip`, SHA-256 `57d89405e8f7d1e5d1cca11701d394b3d45aea75b301a6992ad5571eff64527a`). Die Downloadseite führt Version 3.2.0, die Versionsdatei im Archiv nennt 2.0.0. Die lokale Ausgabe unter `data/relief/` enthält fünf WebP-Kacheln. Sie sind aus dem TIFF in Web Mercator (EPSG:3857) reprojiziert und komprimiert. Die Farbtöne variieren nach Gelände und Landschaft, sie bilden keine einheitlichen Höhenstufen. Das Relief ist für die Orientierung auf Welt- und Regionalebene generalisiert. [Datensatzbeschreibung](https://www.naturalearthdata.com/downloads/50m-raster-data/50m-cross-blend-hypso/) · [Originalarchiv](https://naturalearth.s3.amazonaws.com/50m_raster/HYP_50M_SR_W.zip)
- **Physische Namen:** Natural Earth, *Geography Regions Polygons* (1:10 Mio., Downloadseite Version 5.0.0, Git-Tag v5.1.2, SHA-256 `b7b26e50ea917d3696aec87f932def2bf5f890f5770e441d59c162c6f4c92a77`). `data/physical-labels.geojson` enthält Beschriftungspunkte für Gebirge, Hochländer und Wüsten. Vorrang hat das deutsche Namensfeld, gefolgt vom englischen und vom Datensatznamen. Die Punkte liegen innerhalb der Quellpolygone. Lange Gebirge erhalten aus den Polygonen abgeleitete zusätzliche Beschriftungspunkte für den Regionalzoom. [Datensatzbeschreibung](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-physical-labels/) · [Originaldatei](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_10m_geography_regions_polys.geojson)
- **Einfacher Hintergrund bei fehlendem Relief:** `data/land.geojson` ist der unveränderte Natural-Earth-Landdatensatz 1:110 Mio., Git-Tag v5.1.2, SHA-256 `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`. Relief, Namen und Landumrisse sind laut Natural Earth gemeinfrei. Die Karte nennt Natural Earth als Quelle. [Originaldatei](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_110m_land.geojson) · [Nutzungsbedingungen](https://www.naturalearthdata.com/about/terms-of-use/)
- **Online-Orientierung:** Orts- und Gewässernamen, Flüsse und Staatsgrenzen kommen aus ausgewählten Positron-Ebenen des bestehenden OpenFreeMap-Dienstes auf OpenStreetMap-Basis. Wo verfügbar, verwendet die App deutsche Namen. Die Beschriftung nutzt Systemschriften. Die App lädt sichtbare Vektorkacheln und bietet keinen Massendownload. Ohne Online-Dienst bleiben das lokale Relief, die physischen Namen, Stationsmarker und Diagramme verfügbar. Auf Geräten ohne WebGL bleiben Suche und Diagramme verfügbar. [OpenFreeMap und Attribution](https://openfreemap.org/) · [Dienstrichtlinien](https://openfreemap.org/tos/) · [Datenschutz](https://openfreemap.org/privacy/) · [OpenStreetMap/ODbL](https://www.openstreetmap.org/copyright)
- **MapLibre GL JS 5.24.0:** unveränderte, lokale JavaScript- und CSS-Originale aus der npm-Veröffentlichung. [Paket](https://www.npmjs.com/package/maplibre-gl/v/5.24.0) · [Bibliothekslizenz](vendor/LICENSE.txt) · [Lizenzen eingebundener Pakete](vendor/THIRD_PARTY_NOTICES.txt)


Die lokalen Kartenassets wurden am 1. Dezember 2026 aus den oben genannten Daten aufbereitet. Der folgende Aufruf verwendet die entpackte TIFF-Datei und das unveränderte GeoJSON. Für die Aufbereitung wurden Python 3, Pillow 13.0.0 und Shapely 2.1.2 verwendet. Die Browser-App benötigt diese Python-Pakete nicht.

```sh
python3 klimadiagramm-karte/data/prepare_physical_map.py HYP_50M_SR_W.tif ne_10m_geography_regions_polys.geojson
```
