const months = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
const left = 36;
const right = 48;
const top = 27;
const bottom = 258;
const svgNamespace = 'http://www.w3.org/2000/svg';

export const formatValue = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 1, maximumFractionDigits: 3,
}).format;

export function rainScale(mm) {
  return mm <= 100 ? mm / 2 : 50 + (mm - 100) / 20;
}

export function monthType(temperature, precipitation) {
  const difference = precipitation - 2 * temperature;
  if (Math.abs(difference) < 1e-8) return 'Grenzfall';
  return difference < 0 ? 'Trocken' : 'Feucht';
}

function svg(tag, attributes = {}, text = '') {
  const node = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text) node.textContent = text;
  return node;
}

function line(x1, y1, x2, y2, stroke, extras = {}) {
  return svg('line', { x1, y1, x2, y2, stroke, ...extras });
}

function polygon(points, fill) {
  return svg('polygon', { points: points.map(point => point.join(',')).join(' '), fill });
}

function patternDefinitions(prefix) {
  const definitions = svg('defs');
  const dry = svg('pattern', { id: prefix + '-dry', width: 5, height: 5, patternUnits: 'userSpaceOnUse' });
  dry.append(svg('rect', { width: 5, height: 5, fill: 'var(--dry-fill)' }));
  dry.append(svg('circle', { cx: 2, cy: 2, r: 0.8, fill: 'var(--dry)' }));
  const wet = svg('pattern', { id: prefix + '-wet', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(35)' });
  wet.append(svg('rect', { width: 5, height: 5, fill: 'var(--wet-fill)' }));
  wet.append(line(0, 0, 0, 5, 'var(--wet)', { 'stroke-width': 1.4 }));
  definitions.append(dry, wet);
  return definitions;
}

// Insert vertices at the 100-mm break before projecting the rainfall curve.
// Between vertices on one scale the drawn lines are linear.
export function climateVertices(temperature, rain) {
  const vertices = [];
  for (let month = 0; month < 12; month++) {
    vertices.push({ month, temperature: temperature[month], rain: rain[month] });
    if ((rain[month] < 100 && rain[month + 1] > 100) || (rain[month] > 100 && rain[month + 1] < 100)) {
      const fraction = (100 - rain[month]) / (rain[month + 1] - rain[month]);
      vertices.push({
        month: month + fraction,
        temperature: temperature[month] + fraction * (temperature[month + 1] - temperature[month]),
        rain: 100,
      });
    }
  }
  return vertices;
}

function shadeSegment(parent, a, b, x, y, prefix) {
  const ax = x(a.month), bx = x(b.month);
  const aTemp = a.temperature, bTemp = b.temperature;
  const aRain = Math.min(50, rainScale(a.rain)), bRain = Math.min(50, rainScale(b.rain));
  const d1 = aRain - aTemp, d2 = bRain - bTemp;
  const ta = [ax, y(aTemp)], tb = [bx, y(bTemp)];
  const na = [ax, y(aRain)], nb = [bx, y(bRain)];
  const fill = difference => difference < 0 ? `url(#${prefix}-dry)` : `url(#${prefix}-wet)`;
  if (d1 * d2 < 0) {
    const fraction = d1 / (d1 - d2);
    const cross = [ax + fraction * (bx - ax), y(aTemp + fraction * (bTemp - aTemp))];
    parent.append(polygon([ta, cross, na], fill(d1)), polygon([cross, tb, nb], fill(d2)));
  } else if (d1 || d2) {
    parent.append(polygon([ta, tb, nb, na], fill(d1 || d2)));
  }
  if (a.rain > 100 || b.rain > 100) {
    parent.append(polygon([na, nb, [bx, y(rainScale(b.rain))], [ax, y(rainScale(a.rain))]], 'var(--very-wet)'));
  }
}

export function climateExtent(stations) {
  const temperature = stations.flatMap(station => station.temperature);
  const low = Math.min(0, 10 * Math.floor(Math.min(...temperature) / 10));
  const peak = Math.max(...stations.flatMap(station => station.rain));
  const tempTop = Math.max(30, 10 * Math.ceil(Math.max(...temperature) / 10));
  let upperRain = 100 * Math.ceil(peak / 100);
  if (upperRain === 200 && (bottom - top) * 5 / (rainScale(upperRain) - low) < 18) upperRain = 300;
  const high = peak > 100 ? Math.max(tempTop, rainScale(upperRain)) : Math.max(tempTop, 10 * Math.ceil(peak / 20));
  return { low, high, upperRain, compressed: peak > 100 };
}

let chartCount = 0;
export function createChart({ plot, targets, reading, table }) {
  const prefix = 'climate-' + ++chartCount;
  let scale;
  let station;
  let month = 0;
  let crosshair;
  let temperatureDot;
  let rainDot;
  let width = 0;
  let resizeFrame = 0;
  let x;
  let y;

  function select(index, announce = true) {
    month = index;
    if (!crosshair) return;
    const temperature = station.temperature[month];
    const rain = station.rain[month];
    crosshair.setAttribute('x1', x(month));
    crosshair.setAttribute('x2', x(month));
    temperatureDot.setAttribute('cx', x(month));
    temperatureDot.setAttribute('cy', y(temperature));
    rainDot.setAttribute('cx', x(month));
    rainDot.setAttribute('cy', y(rainScale(rain)));
    const text = `${months[month]} · ${formatValue(temperature)} °C · ${formatValue(rain)} mm · ${monthType(temperature, rain)}`;
    if (announce && reading.textContent !== text) reading.textContent = text;
    for (const [i, button] of Array.from(targets.children).entries()) {
      button.tabIndex = i === month ? 0 : -1;
      button.setAttribute('aria-pressed', String(i === month));
    }
  }

  function draw() {
    if (!station || width < 100) return;
    const edge = width - right;
    const cell = (edge - left) / 12;
    const { low, high, upperRain, compressed } = scale;
    x = position => left + (position + 0.5) * cell;
    y = value => bottom - (value - low) * (bottom - top) / (high - low);

    plot.setAttribute('viewBox', `0 0 ${width} 292`);
    plot.replaceChildren(
      svg('title', {}, `Walter-Lieth-Klimadiagramm für ${station.displayName}`),
      svg('desc', {}, 'Die rote Linie zeigt die Temperatur, die blaue den Niederschlag. Die exakten Monatswerte stehen in der Tabelle.'),
      patternDefinitions(prefix),
    );
    const axes = svg('g');
    const areas = svg('g');
    plot.append(areas, axes);
    const vertices = climateVertices(station.temperature, station.rain);
    for (let i = 1; i < vertices.length; i++) shadeSegment(areas, vertices[i - 1], vertices[i], x, y, prefix);

    function tick(value, label, side) {
      const position = y(value);
      const isLeft = side === 'temperature';
      const axis = isLeft ? left : edge;
      const direction = isLeft ? -1 : 1;
      axes.append(line(axis, position, axis + direction * 4, position, '#6d6d75'));
      axes.append(svg('text', {
        x: axis + direction * 7, y: position + 5, 'text-anchor': isLeft ? 'end' : 'start', class: side + '-label',
      }, String(label).replace('-', '−')));
    }

    for (let value = low; value <= Math.min(high, 50); value += 10) {
      axes.append(line(left, y(value), edge, y(value), value === 0 ? '#757783' : '#d9dce2'));
      tick(value, value, 'temperature');
      if (value >= 0) tick(value, value * 2, 'rain');
    }
    if (compressed) {
      axes.append(line(left, y(50), edge, y(50), 'var(--rain)', { 'stroke-dasharray': '4 3' }));
      const extraStep = (bottom - top) * 5 / (high - low) < 18 ? 200 : 100;
      for (let mm = 100 + extraStep; mm <= upperRain; mm += extraStep) tick(rainScale(mm), mm, 'rain');
    }
    axes.append(
      line(left, top, left, bottom, '#6d6d75'),
      line(edge, top, edge, bottom, '#6d6d75'),
      line(left, bottom, edge, bottom, '#6d6d75'),
      svg('text', { x: left - 7, y: 15, 'text-anchor': 'end', class: 'temperature-label' }, '°C'),
      svg('text', { x: edge + 7, y: 15, class: 'rain-label' }, 'mm'),
    );
    for (const [i, name] of months.entries()) {
      axes.append(svg('text', { x: x(i), y: 280, 'text-anchor': 'middle' }, name[0]));
    }

    function curve(points, stroke) {
      return svg('polyline', {
        points: points.join(' '), fill: 'none', stroke, 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      });
    }

    crosshair = line(0, top, 0, bottom, '#666974', { 'stroke-dasharray': '3 3' });
    temperatureDot = svg('circle', { r: 4, fill: 'var(--temperature)', stroke: 'white' });
    rainDot = svg('circle', { r: 4, fill: 'var(--rain)', stroke: 'white' });
    plot.append(
      crosshair,
      curve(station.temperature.map((value, i) => [x(i), y(value)]), 'var(--temperature)'),
      curve(vertices.map(value => [x(value.month), y(rainScale(value.rain))]), 'var(--rain)'),
      temperatureDot, rainDot,
    );
    select(month);
  }

  const observer = new ResizeObserver(entries => {
    const rounded = Math.round(entries[0].contentRect.width);
    if (rounded === width) return;
    width = rounded;
    if (!resizeFrame) {
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0;
        draw();
      });
    }
  });
  observer.observe(plot.parentElement);

  function setStation(nextStation, nextScale = climateExtent([nextStation])) {
    station = nextStation;
    scale = nextScale;
    month = 0;
    const rows = document.createDocumentFragment();
    const buttons = document.createDocumentFragment();
    for (const [i, name] of months.entries()) {
      const values = [name, formatValue(station.temperature[i]), formatValue(station.rain[i]), monthType(station.temperature[i], station.rain[i])];
      const row = document.createElement('tr');
      for (const [column, value] of values.entries()) {
        const cell = document.createElement(column === 0 ? 'th' : 'td');
        cell.textContent = value;
        if (column === 0) cell.scope = 'row';
        row.append(cell);
      }
      rows.append(row);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.setAttribute('aria-label', `${name}, ${values[1]} Grad Celsius, ${values[2]} Millimeter, ${values[3]}`);
      button.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') select(i); });
      button.addEventListener('focus', () => select(i));
      button.addEventListener('click', () => select(i));
      button.addEventListener('keydown', event => {
        const next = { ArrowLeft: (i + 11) % 12, ArrowRight: (i + 1) % 12, Home: 0, End: 11 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        targets.children[next].focus();
      });
      buttons.append(button);
    }
    table?.replaceChildren(rows);
    targets.replaceChildren(buttons);
    width = Math.round(plot.parentElement.clientWidth);
    draw();
  }

  return {
    setStation,
    setScale(nextScale) {
      scale = nextScale;
      draw();
    },
    destroy() {
      observer.disconnect();
      cancelAnimationFrame(resizeFrame);
    },
  };
}
