'use strict';

(() => {
  const get = id => document.getElementById(id);
  const rows = get('rows');
  let loaded = false;
  const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const units = { u1: 'V', u2: 'V', i1: 'mA', i2: 'mA' };

  function showMeasurement(active) {
    get('animation').hidden = active;
    get('labor').hidden = !active;
    get('animate').setAttribute('aria-pressed', String(!active));
    get('measure').setAttribute('aria-pressed', String(active));
  }

  get('measure').onclick = () => showMeasurement(true);
  get('animate').onclick = () => showMeasurement(false);

  function choices(id, options, unit, initial) {
    for (const value of options) {
      get(id).add(new Option(value ? (value + unit) : 'Ohne Vorwiderstand', value));
    }
    get(id).value = initial;
    get(id).onchange = render;
  }
  choices('supply', [2, 4, 6, 8, 10, 12, 15], ' V', 6);
  choices('np', [250, 500, 1000], '', 500);
  choices('ns', [250, 500, 1000], '', 250);
  choices('series', [0, 10, 20, 50], ' Ω', 0);
  choices('load', [100, 200, 400], ' Ω', 200);

  function settings() {
    return {
      supply: Number(get('supply').value),
      np: Number(get('np').value),
      ns: Number(get('ns').value),
      series: Number(get('series').value),
      load: loaded ? Number(get('load').value) : null,
    };
  }

  function readings(params) {
    const { u1, u2, i1, i2 } = measureTransformer(params);
    return { u1, u2, i1: i1 * 1000, i2: i2 * 1000 };
  }

  function winding(x, direction, turns) {
    const arcs = turns / 125;
    const step = 128 / arcs;
    const loop = 'c' + [direction * 36, 0, direction * 36, step, 0, step].join(' ');
    return 'M' + x + ' 62' + loop.repeat(arcs);
  }

  function render() {
    const params = settings();
    get('loaded').setAttribute('aria-pressed', String(loaded));
    get('open-circuit').setAttribute('aria-pressed', String(!loaded));
    get('load').disabled = !loaded;
    get('load').parentElement.hidden = !loaded;
    get('circuit-title').textContent = loaded
      ? 'Voltmeter parallel zu beiden Spulen, Amperemeter in Reihe in beiden Kreisen und ohmsche Last'
      : 'Je ein Voltmeter parallel zu jeder Spule, Sekundärseite ohne Last';
    get('measurement-task').textContent = loaded
      ? 'Vergleiche I₁ und I₂ für drei Windungspaare. Halte die Quellenspannung und beide Widerstände konstant.'
      : 'Verändere nur die Sekundärwindungszahl. Vergleiche U₁ und U₂ für alle drei Sekundärspulen.';
    get('coil-p').setAttribute('d', winding(282, 1, params.np));
    get('coil-s').setAttribute('d', winding(358, -1, params.ns));
    get('supply-label').textContent = params.supply + ' V';
    get('np-label').textContent = 'n₁ = ' + params.np;
    get('ns-label').textContent = 'n₂ = ' + params.ns;
    get('series-symbol').toggleAttribute('hidden', !params.series);
    get('series-wire').toggleAttribute('hidden', !!params.series);
    get('series-label').textContent = params.series ? params.series + ' Ω' : '';
    get('ammeter-wire').toggleAttribute('hidden', loaded);
    get('load-branch').toggleAttribute('hidden', !loaded);
    get('load-labels').toggleAttribute('hidden', !loaded);
    get('load-label').textContent = loaded ? params.load + ' Ω' : '';
    for (const [key, value] of Object.entries(readings(params))) {
      get(key).textContent = format.format(value) + ' ' + units[key];
    }
  }

  get('loaded').onclick = () => { loaded = true; render(); };
  get('open-circuit').onclick = () => { loaded = false; render(); };

  function updateCount() {
    const count = rows.rows.length;
    get('count').textContent = count === 1 ? '1 Messung' : count + ' Messungen';
    get('empty').hidden = count > 0;
    rows.closest('.table-wrap').hidden = count === 0;
  }

  get('record').onclick = () => {
    const params = settings();
    const row = rows.insertRow();
    const data = [loaded ? 'Belastung' : 'Leerlauf', params.np, params.ns, params.supply,
      params.series, params.load ?? '–', ...Object.values(readings(params)).map(format.format)];
    for (const value of data) row.insertCell().textContent = value;
    const remove = document.createElement('button');
    remove.textContent = 'Entfernen';
    remove.onclick = () => {
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      updateCount();
      (next?.querySelector('button') ?? get('record')).focus();
    };
    row.insertCell().append(remove);
    updateCount();
  };

  render();
  updateCount();
})();
