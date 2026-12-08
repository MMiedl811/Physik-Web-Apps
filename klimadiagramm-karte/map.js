import { geographyLayers, orientationLayers, physicalSources, reliefLayers } from './physical-map.js';

const styleURL = 'https://tiles.openfreemap.org/styles/positron';
const worldBounds = [[-180, -65], [180, 78]];
const fallbackCredit = '<a href="https://www.naturalearthdata.com/">Natural Earth</a>';
const onlineCredit = fallbackCredit + ' · <a href="https://openfreemap.org/">OpenFreeMap</a> · © <a href="https://openmaptiles.org/">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap-Mitwirkende</a>';

export function createMap({ container, controls, message, credit, stations, onStation, onGroup }) {
  // The local station layer is shared by the online and fallback styles.
  const source = {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: stations.map((station, index) => ({
        type: 'Feature', id: index,
        geometry: { type: 'Point', coordinates: [station.lon, station.lat] },
        properties: { station: index },
      })),
    },
    cluster: true,
    clusterRadius: 53,
    clusterMaxZoom: 12,
  };
  const sources = { ...physicalSources(), stations: source };
  // The actual buttons live over the canvas. Reserve their visible footprint
  // in MapLibre so terrain labels can move out from under them.
  const stationLayer = {
    id: 'stations',
    type: 'symbol',
    source: 'stations',
    layout: {
      'icon-image': 'station-space',
      'icon-size': ['step', ['coalesce', ['get', 'point_count'], 0], 0.6, 2, 1, 1000, 1.24],
      'icon-allow-overlap': true,
    },
  };
  const localStyle = { version: 8, sources, layers: [...reliefLayers, ...geographyLayers, stationLayer] };

  let map;
  try {
    map = new window.maplibregl.Map({
      container,
      style: localStyle,
      bounds: worldBounds,
      fitBoundsOptions: { padding: 18 },
      minZoom: -0.75,
      maxZoom: 12,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      renderWorldCopies: false,
      fadeDuration: 0,
      attributionControl: false,
      canvasContextAttributes: { failIfMajorPerformanceCaveat: false },
    });
  } catch {
    message.textContent = 'Die Karte ist auf diesem Gerät nicht verfügbar. Öffne ein Diagramm über die Suche.';
    return { select() {} };
  }

  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.scrollZoom.disable();
  map.getCanvas().setAttribute('aria-label', 'Weltkarte. Mit den Pfeiltasten verschieben und mit + oder − zoomen.');
  controls.hidden = false;
  credit.innerHTML = fallbackCredit;
  message.hidden = true;

  let currentStation = null;
  let selectedMarker = null;
  let displayed = new Map();
  let activeRequest = 0;
  let onlineStyle = false;
  let frame = 0;
  const stationSpace = { width: 36, height: 36, data: new Uint8Array(36 * 36 * 4) };

  function marker(coordinates, label, content, css, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'marker ' + css;
    button.title = label;
    button.setAttribute('aria-label', label);
    const symbol = document.createElement('span');
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = content;
    button.append(symbol);
    button.addEventListener('click', event => {
      event.stopPropagation();
      action();
    });
    const instance = new window.maplibregl.Marker({ element: button, subpixelPositioning: true })
      .setLngLat(coordinates).addTo(map);
    return instance;
  }

  function stationMarker(index, selected) {
    const station = stations[index];
    const label = `${station.displayName}, ${station.countryName}`;
    const instance = marker([station.lon, station.lat], label, selected ? '✓' : '', selected ? 'selected' : '', () => onStation(index));
    if (selected) instance.getElement().setAttribute('aria-current', 'location');
    return instance;
  }

  async function openCluster(feature) {
    const group = map.getSource('stations');
    const clusterId = feature.properties.cluster_id;
    const request = ++activeRequest;
    try {
      const zoom = await group.getClusterExpansionZoom(clusterId);
      if (request !== activeRequest) return;
      if (zoom > map.getZoom() && zoom <= map.getMaxZoom()) {
        map.easeTo({ center: feature.geometry.coordinates, zoom });
        map.getCanvas().focus({ preventScroll: true });
        return;
      }
      const members = await group.getClusterLeaves(clusterId, feature.properties.point_count, 0);
      if (request === activeRequest) onGroup(members.map(member => member.properties.station));
    } catch {
      // A style switch can remove the cluster source while a request is pending.
    }
  }

  function updateMarkers() {
    frame = 0;
    if (!map.getSource('stations')) return;
    const next = new Map();
    const { clientWidth, clientHeight } = container;
    const selectedPoint = selectedMarker ? map.project(selectedMarker.getLngLat()) : null;
    for (const feature of map.querySourceFeatures('stations')) {
      const { cluster_id: clusterId, point_count: count, station } = feature.properties;
      if (station === currentStation) continue;
      const key = count ? `cluster-${clusterId}` : station;
      if (next.has(key)) continue;
      const point = map.project(feature.geometry.coordinates);
      if (point.x < -24 || point.x > clientWidth + 24 || point.y < -24 || point.y > clientHeight + 24) continue;
      const old = displayed.get(key);
      const element = old ?? (count
        ? marker(feature.geometry.coordinates, `${count} Stationen anzeigen`, String(count), 'cluster', () => openCluster(feature))
        : stationMarker(station, false));
      // Keep the number readable when the selected site's position falls on a cluster.
      if (count) {
        const dx = selectedPoint ? point.x - selectedPoint.x : 0;
        const dy = selectedPoint ? point.y - selectedPoint.y : 0;
        const distance = Math.hypot(dx, dy);
        const overlaps = selectedPoint && distance < 34;
        const offset = overlaps ? (distance === 0 ? [34, 0] : [dx * (34 / distance - 1), dy * (34 / distance - 1)]) : [0, 0];
        const previous = element.getOffset();
        if (previous.x !== offset[0] || previous.y !== offset[1]) element.setOffset(offset);
      }
      next.set(key, element);
    }
    for (const [key, element] of displayed) {
      if (!next.has(key)) element.remove();
    }
    displayed = next;
  }

  function scheduleMarkers() {
    if (!frame) frame = requestAnimationFrame(updateMarkers);
  }

  function fallback() {
    if (!onlineStyle) return;
    onlineStyle = false;
    activeRequest++;
    map.setStyle(localStyle);
    credit.innerHTML = fallbackCredit;
    message.textContent = 'Ortsnamen und Grenzen sind derzeit nur eingeschränkt verfügbar.';
    message.hidden = false;
  }

  container.addEventListener('webglcontextrestored', scheduleMarkers, true);
  map.on('style.load', () => {
    if (!map.hasImage('station-space')) map.addImage('station-space', stationSpace);
  });
  map.on('error', event => {
    if (onlineStyle && ['openmaptiles', undefined].includes(event.sourceId)) fallback();
  });
  map.on('sourcedata', event => { if (event.sourceId === 'stations') scheduleMarkers(); });
  map.on('move', scheduleMarkers);
  map.on('idle', scheduleMarkers);

  controls.querySelector('#zoom-in').onclick = () => map.zoomIn();
  controls.querySelector('#zoom-out').onclick = () => map.zoomOut();
  controls.querySelector('#world').onclick = () => map.fitBounds(worldBounds, { padding: 18 });

  fetch(styleURL, { signal: AbortSignal.timeout(8000) })
    .then(response => {
      if (!response.ok) throw new Error('Kartenstil fehlt');
      return response.json();
    })
    .then(style => {
      if (style.version !== 8 || !style.sources?.openmaptiles) throw new Error('Kartenstil ungültig');
      const orientation = orientationLayers(style);
      onlineStyle = true;
      map.setStyle({
        version: 8,
        sources: { ...sources, openmaptiles: style.sources.openmaptiles },
        layers: [...reliefLayers, ...orientation, ...geographyLayers, stationLayer],
      });
      if (onlineStyle) credit.innerHTML = onlineCredit;
    })
    .catch(() => {
      fallback();
      message.textContent = 'Ortsnamen und Grenzen sind derzeit nur eingeschränkt verfügbar.';
      message.hidden = false;
    });

  return {
    select(index, recenter) {
      activeRequest++;
      currentStation = index;
      selectedMarker?.remove();
      selectedMarker = stationMarker(index, true);
      scheduleMarkers();
      if (recenter) {
        const { lat, lon } = stations[index];
        map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 6) });
      }
    },
    focus() { map.getCanvas().focus(); },
  };
}
