const ocean = '#b6d2e6';
const font = ['Arial', 'sans-serif'];

export function physicalSources() {
  const reliefURL = new URL('./data/relief/', import.meta.url).href;
  return {
    'local-land': { type: 'geojson', data: new URL('./data/land.geojson', import.meta.url).href },
    relief: {
      type: 'raster',
      tiles: [reliefURL + '{z}/{x}/{y}.webp'],
      tileSize: 512,
      maxzoom: 1,
    },
    'physical-labels': { type: 'geojson', data: new URL('./data/physical-labels.geojson', import.meta.url).href },
  };
}

export const reliefLayers = [
  { id: 'local-ocean', type: 'background', paint: { 'background-color': ocean } },
  { id: 'local-land', type: 'fill', source: 'local-land', paint: { 'fill-color': '#eff0e5' } },
  { id: 'shaded-relief', type: 'raster', source: 'relief', paint: { 'raster-fade-duration': 0 } },
];

function physicalLabels(id, minzoom, filter, size) {
  return {
    id,
    ...(minzoom ? { minzoom } : {}),
    type: 'symbol',
    source: 'physical-labels',
    filter,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Arial Bold', 'sans-serif'],
      'text-size': size,
      'text-max-width': 12,
      'text-padding': 4,
      'text-variable-anchor': ['center', 'bottom', 'top', 'left', 'right'],
      'text-radial-offset': 1.6,
      'symbol-sort-key': ['get', 'rank'],
    },
    paint: {
      'text-color': ['match', ['get', 'kind'], 'desert', '#644821', 'plateau', '#4e4c31', '#4b2f20'],
      'text-halo-color': '#fff9e9',
      'text-halo-width': 1.7,
    },
  };
}

export const geographyLayers = [
  physicalLabels('regional-ranges', 5.3, ['==', ['get', 'regional'], true], 14),
  physicalLabels('local-landscapes', 4.3, ['all', ['!', ['get', 'regional']], ['>', ['get', 'rank'], 3]], 14),
  physicalLabels('regional-landscapes', 2, ['all', ['!', ['get', 'regional']], ['>', ['get', 'rank'], 1], ['<=', ['get', 'rank'], 3]], 14),
  physicalLabels('major-landscapes', 0, ['all', ['!', ['get', 'regional']], ['<=', ['get', 'rank'], 1]], 14),
];

const contextLayers = new Set(['waterway', 'water_name_point_label', 'water_name_line_label', 'boundary_2', 'boundary_disputed', 'label_city', 'label_city_capital', 'label_town']);

export function orientationLayers(style) {
  return style.layers
    .filter(layer => layer.source === 'openmaptiles' && (contextLayers.has(layer.id) || layer.id.startsWith('label_country_')))
    .map(layer => {
      if (layer.id === 'waterway') {
        return { ...layer, paint: { ...layer.paint, 'line-color': '#8fb5ca', 'line-opacity': 0.75 } };
      }
      if (layer.type !== 'symbol') return layer;
      const label = layer.layout['text-field'];
      return {
        ...layer,
        layout: {
          ...layer.layout,
          'text-field': ['coalesce', ['get', 'name_de'], ['get', 'name:de'], label],
          'text-font': font,
        },
      };
    });
}
