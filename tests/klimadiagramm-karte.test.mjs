import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { climateExtent, climateVertices, monthType, rainScale } from '../klimadiagramm-karte/chart.js';

const cataloguePath = new URL('../klimadiagramm-karte/data/stations.json', import.meta.url);
const catalogue = JSON.parse(await readFile(cataloguePath, 'utf8'));

test('Katalog enthält ausschließlich vollständige Stationspaare für 1991–2020', () => {
  assert.equal(catalogue.period, '1991–2020');
  assert.equal(catalogue.stations.length, 4616);
  assert.equal(Object.keys(catalogue.countries).length, 129);
  const locations = new Set();
  for (const station of catalogue.stations) {
    assert.ok(Object.hasOwn(catalogue.countries, station.country));
    assert.ok(station.id && station.name);
    assert.ok(Math.abs(station.lat) <= 90 && Math.abs(station.lon) <= 180);
    assert.ok(station.lat || station.lon);
    assert.equal(station.temperature.length, 12);
    assert.equal(station.rain.length, 12);
    assert.ok(station.temperature.every(Number.isFinite));
    assert.ok(station.rain.every(value => Number.isFinite(value) && value >= 0));
    const key = [station.country, station.id, station.name, station.lat, station.lon].join('|');
    assert.ok(!locations.has(key));
    locations.add(key);
  }

  const munich = catalogue.stations.find(station => station.id === '00010865' && station.country === 'DE');
  assert.deepEqual([munich.lat, munich.lon, munich.height], [48.163, 11.543, 515.4]);
  assert.deepEqual([munich.temperature[0], munich.rain[0], munich.annualTemperature, munich.annualRain],
    [0.9, 51.9, 10.1, 939.7]);
});

test('Walter-Lieth-Skalierung und Schnitt am 100-mm-Knick', () => {
  assert.deepEqual([0, 20, 100, 200, 500].map(rainScale), [0, 10, 50, 55, 70]);
  assert.equal(monthType(20, 39.9), 'Trocken');
  assert.equal(monthType(20, 40), 'Grenzfall');
  assert.equal(monthType(20, 40.1), 'Feucht');
  assert.equal(monthType(-12, 0), 'Feucht');
  const temperature = [10, 40, ...Array(10).fill(20)];
  const rain = [40, 220, ...Array(10).fill(100)];
  const vertices = climateVertices(temperature, rain);
  assert.deepEqual(vertices[1], { month: 1 / 3, rain: 100, temperature: 20 });
  assert.equal(vertices.length, 13);
});

test('Stationsvergleich enthält das gemeinsame Temperatur- und Niederschlagsextrem', () => {
  const stations = ['Ojmjakon', 'Thandwe', 'Muenchen-Stadt']
    .map(name => catalogue.stations.find(station => station.name === name));
  const scale = climateExtent(stations);
  assert.deepEqual(scale, { low: -50, high: 125, upperRain: 1600, compressed: true });
  assert.deepEqual(climateExtent([{ temperature: Array(12).fill(20), rain: Array(12).fill(30) }]),
    { low: 0, high: 30, upperRain: 100, compressed: false });
});
