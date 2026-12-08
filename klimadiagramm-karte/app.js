import { climateExtent, createChart, formatValue } from './chart.js';
import { createMap } from './map.js';

const byId = id => document.getElementById(id);
const query = byId('query');
const searchForm = byId('search');
const results = byId('results');
const list = byId('result-list');
const more = byId('more-results');
const title = byId('diagram-title');
const chartArea = byId('station-chart');
const intFormat = new Intl.NumberFormat('de-DE');
const degreeFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
const compareNames = new Intl.Collator('de', { sensitivity: 'base' }).compare;
const germanCountries = new Intl.DisplayNames(['de'], { type: 'region' });
const englishCountries = new Intl.DisplayNames(['en'], { type: 'region' });
const countryAliases = {
  AE: ['VAE'], CN: ['Volksrepublik China'], GB: ['UK', 'Großbritannien', 'Britannien', 'England'],
  KR: ['Südkorea', 'South Korea'], NL: ['Holland'], TR: ['Turkey'],
  US: ['USA', 'Vereinigte Staaten von Amerika', 'United States of America'],
};

const key = value => String(value)
  .toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const tight = value => value.replace(/\s/g, '');
function stationLabel(name) {
  return name.replace(/^Muenchen\b/, 'München').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
}

let catalogue;
let map;
let selected = null;
let matches = [];
let shown = 0;

const stationChart = createChart({
  plot: byId('plot'), targets: byId('month-targets'),
  reading: byId('month-reading'), table: byId('month-table'),
});

function closeResults(focusQuery = false) {
  results.hidden = true;
  if (focusQuery) query.focus();
}

const comparison = byId('comparison');
const comparisonStart = byId('start-comparison');
const comparisonAdd = byId('add-comparison');
const comparisonTitle = byId('comparison-title');
const comparedStations = new Map();

function stationDetails(station) {
  return [
    station.countryName,
    station.height === null ? '' : `${formatValue(station.height).replace(/,0$/, '')} m`,
    catalogue.period,
  ].filter(Boolean).join(' · ');
}

function stationCoordinates({ lat, lon }) {
  const latitude = lat === 0 ? '' : lat > 0 ? ' N' : ' S';
  const longitude = lon === 0 ? '' : lon > 0 ? ' O' : ' W';
  return `${degreeFormat.format(Math.abs(lat))}°${latitude} · ${degreeFormat.format(Math.abs(lon))}°${longitude}`;
}

function annualValues(station) {
  const degrees = station.annualTemperature;
  const millimeters = station.annualRain;
  const rounded = value => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  return {
    temperature: (degrees === null
      ? '≈ ' + rounded(station.temperature.reduce((sum, value) => sum + value, 0) / 12)
      : formatValue(degrees)) + ' °C',
    rain: (millimeters === null
      ? '≈ ' + rounded(station.rain.reduce((sum, value) => sum + value, 0))
      : formatValue(millimeters)) + ' mm',
    estimated: degrees === null || millimeters === null,
  };
}

function updateComparisonAction() {
  const active = !comparison.hidden;
  comparisonStart.hidden = active;
  comparisonStart.setAttribute('aria-expanded', String(active));
  comparisonAdd.hidden = !active;
  byId('show-comparison').hidden = !active;
  if (!active) return;
  const alreadyAdded = comparedStations.has(selected);
  comparisonAdd.disabled = alreadyAdded || comparedStations.size === 3;
  comparisonAdd.textContent = alreadyAdded ? 'Im Vergleich'
    : comparedStations.size === 3 ? 'Vergleich vollständig' : 'Zum Vergleich hinzufügen';
}

function renderComparison() {
  const entries = Array.from(comparedStations.values());
  const count = entries.length;
  byId('comparison-legend').hidden = !count;
  byId('comparison-status').textContent = count < 2
    ? `${count} von 3 Stationen · Für den Vergleich mindestens zwei Stationen auswählen.`
    : `${count} von 3 Stationen · Alle Diagramme haben dieselbe Achsenskalierung.`;
  updateComparisonAction();
  if (!count) {
    byId('comparison-scale').textContent = '';
    return;
  }
  const scale = climateExtent(entries.map(entry => entry.station));
  byId('comparison-wet').hidden = !scale.compressed;
  const scaleNote = scale.compressed ? 'Oberhalb 100 mm ist die Niederschlagsskala auf ein Zehntel gestaucht.' : '';
  const estimatedNote = entries.some(entry => annualValues(entry.station).estimated)
    ? ' Mit ≈ markierte Jahreswerte sind aus den Monatswerten berechnet.' : '';
  byId('comparison-scale').textContent = (scaleNote + estimatedNote).trim();
  for (const { chart } of entries) chart.setScale(scale);
}

function addToComparison(index) {
  if (index === null || comparedStations.has(index) || comparedStations.size >= 3) return;
  const station = catalogue.stations[index];
  const card = byId('comparison-template').content.firstElementChild.cloneNode(true);
  card.querySelector('h3').textContent = station.displayName;
  card.querySelector('.station-meta').textContent = stationDetails(station);
  card.querySelector('.station-coordinates').textContent = stationCoordinates(station);
  const annual = annualValues(station);
  card.querySelector('.annual-t').textContent = annual.temperature;
  card.querySelector('.annual-p').textContent = annual.rain;
  const remove = card.querySelector('.remove');
  remove.setAttribute('aria-label', `${station.displayName} aus dem Vergleich entfernen`);
  const chart = createChart({
    plot: card.querySelector('svg'), targets: card.querySelector('.month-targets'),
    reading: card.querySelector('.month-reading'),
  });
  remove.onclick = () => {
    const next = card.nextElementSibling ?? card.previousElementSibling;
    chart.destroy();
    card.remove();
    comparedStations.delete(index);
    renderComparison();
    (next?.querySelector('.remove') ?? comparisonTitle).focus();
  };
  byId('comparison-grid').append(card);
  chart.setStation(station);
  comparedStations.set(index, { station, chart });
  renderComparison();
}

comparisonStart.onclick = () => {
  comparison.hidden = false;
  addToComparison(selected);
  byId('show-comparison').focus({ preventScroll: true });
};
comparisonAdd.onclick = () => {
  addToComparison(selected);
  byId('show-comparison').focus({ preventScroll: true });
};
byId('show-comparison').onclick = event => {
  event.preventDefault();
  comparisonTitle.focus();
};
byId('comparison-search').onclick = () => query.focus();
byId('close-comparison').onclick = () => {
  for (const { chart } of comparedStations.values()) chart.destroy();
  comparedStations.clear();
  byId('comparison-grid').replaceChildren();
  comparison.hidden = true;
  updateComparisonAction();
  comparisonStart.focus();
};

function showStation(index, recenter, moveFocus = true) {
  const station = catalogue.stations[index];
  selected = index;
  title.textContent = station.displayName;
  byId('station-details').textContent = stationDetails(station);
  byId('station-coordinates').textContent = stationCoordinates(station);
  const { temperature, rain, estimated } = annualValues(station);
  byId('annual-temperature').textContent = temperature;
  byId('annual-rain').textContent = rain;

  const isVeryWet = station.rain.some(value => value > 100);
  byId('very-wet').hidden = !isVeryWet;
  const scale = 'Auf gleicher Höhe entsprechen 10 °C genau 20 mm.';
  const compressed = ' Oberhalb 100 mm ist die Niederschlagsskala auf ein Zehntel gestaucht.';
  const approx = estimated
    ? ' Mit ≈ markierte Jahreswerte sind aus den Monatswerten berechnet.' : '';
  byId('scale-note').textContent = scale + (isVeryWet ? compressed : '') + approx;
  byId('source-id').textContent = `Station ${station.id}`;
  chartArea.hidden = false;
  byId('to-map').hidden = false;
  stationChart.setStation(station);
  updateComparisonAction();
  closeResults();
  map?.select(index, recenter);
  if (moveFocus) title.focus();
}

function appendMatches() {
  const previous = shown;
  const end = Math.min(shown + 40, matches.length);
  for (; shown < end; shown++) {
    const match = matches[shown];
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'result';
    button.type = 'button';
    button.textContent = match.label;
    const detail = document.createElement('span');
    detail.textContent = match.detail;
    button.append(detail);
    if (match.station === selected) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', match.activate);
    item.append(button);
    list.append(item);
  }
  more.hidden = shown === matches.length;
  return list.children[previous]?.firstElementChild;
}

function renderMatches(entries, text) {
  matches = entries;
  shown = 0;
  list.replaceChildren();
  results.hidden = false;
  byId('result-status').textContent = text;
  appendMatches();
}

function asStation(index) {
  const station = catalogue.stations[index];
  const places = station.places?.[0];
  return {
    station: index, label: station.displayName,
    detail: places ? `${places} · ${station.countryName}` : station.countryName,
    activate: () => showStation(index, true),
  };
}

function stationMatches(indices) {
  return indices.map(asStation).sort((a, b) => compareNames(a.label, b.label));
}

function showGroup(indices) {
  renderMatches(stationMatches(indices), `${intFormat.format(indices.length)} Stationen an dieser Kartenposition`);
  list.querySelector('button')?.focus();
}

function openCountry(country, moveFocus = false) {
  renderMatches(stationMatches(country.indices), `${country.name} · ${intFormat.format(country.indices.length)} Stationen`);
  if (moveFocus) list.querySelector('button')?.focus();
}

function search() {
  const term = key(query.value);
  if (!term) {
    renderMatches([], 'Gib einen Stationsnamen, einen Ort oder ein Land ein.');
    return;
  }
  const exactCountries = catalogue.countryList.filter(country => country.keys.includes(term));
  if (exactCountries.length === 1) {
    openCountry(exactCountries[0]);
    return;
  }
  const countries = catalogue.countryList.filter(country => country.keys.some(candidate => candidate.includes(term)));
  const countryResults = countries.map(country => ({
    label: country.name,
    detail: `${intFormat.format(country.indices.length)} Stationen`,
    activate: () => openCountry(country, true),
  }));
  const compact = tight(term);
  const placeMatches = catalogue.stations.flatMap((station, index) => station.placeKeys.includes(term) ? [index] : []);
  const stations = stationMatches(placeMatches.length ? placeMatches : catalogue.stations.flatMap((station, index) => {
    const values = station.searchKeys;
    return values.some(value => value.includes(term) || tight(value).includes(compact)) ? [index] : [];
  }));
  if (!stations.length && !countryResults.length) {
    renderMatches([], 'Keine Treffer im Stationskatalog. Prüfe die Schreibweise oder suche nach einem Land.');
    return;
  }
  if (stations.length === 1 && !countryResults.length) {
    stations[0].activate();
    return;
  }
  const entries = [...countryResults, ...stations];
  renderMatches(entries, `${intFormat.format(entries.length)} Treffer`);
}

searchForm.addEventListener('submit', event => {
  event.preventDefault();
  search();
});
query.addEventListener('search', () => { if (!query.value) closeResults(); });
query.addEventListener('input', () => { if (!query.value) closeResults(); });
results.addEventListener('keydown', event => { if (event.key === 'Escape') closeResults(true); });
query.addEventListener('keydown', event => { if (event.key === 'Escape' && !results.hidden) closeResults(); });
byId('close-results').onclick = () => closeResults(true);
more.onclick = () => appendMatches()?.focus();
byId('to-map').onclick = () => {
  if (map?.focus) map.focus();
  else query.focus();
};

try {
  const response = await fetch('data/stations.json');
  if (!response.ok) throw new Error('Stationskatalog fehlt');
  catalogue = await response.json();

  const countries = new Map(Object.entries(catalogue.countries).map(([code, names]) => {
    const name = germanCountries.of(code);
    const keys = [name, englishCountries.of(code), ...names, ...(countryAliases[code] ?? [])].map(key);
    return [code, { name, keys, indices: [] }];
  }));
  for (const [index, station] of catalogue.stations.entries()) {
    const country = countries.get(station.country);
    country.indices.push(index);
    station.countryName = country.name;
    station.displayName = stationLabel(station.name);
    station.placeKeys = (station.places ?? []).map(key);
    station.searchKeys = [station.name, station.displayName, ...(station.places ?? []), station.id].map(key);
  }
  catalogue.countryList = Array.from(countries.values()).sort((a, b) => compareNames(a.name, b.name));
  byId('catalogue-count').textContent = `${intFormat.format(catalogue.stations.length)} Stationen · ${catalogue.period}`;
  query.disabled = false;
  searchForm.querySelector('button').disabled = false;

  map = createMap({
    container: byId('map'), controls: document.querySelector('.map-controls'),
    message: byId('map-message'), credit: byId('map-credit'), stations: catalogue.stations,
    onStation: index => showStation(index, false), onGroup: showGroup,
  });
  const start = catalogue.stations.findIndex(station => station.country === 'DE' && station.id === '00010865');
  if (start >= 0) showStation(start, false, false);
} catch (error) {
  console.error(error);
  byId('map-message').textContent = 'Der Stationskatalog konnte nicht geladen werden. Lade die Seite erneut.';
}
