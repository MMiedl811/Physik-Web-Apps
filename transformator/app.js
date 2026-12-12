'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const model = transformerModel;
  const modeButtons = [...document.querySelectorAll('[data-mode]')];
  const viewButtons = [...document.querySelectorAll('button[data-view]')];
  const stage = document.querySelector('.stage');
  const chart = transformerChart;
  const sourceValue = byId('source-value');
  const switchButton = byId('lamp-switch');
  const speed = byId('speed');
  const phase = byId('phase');
  const run = byId('run');
  const power = byId('power');
  const loadStatus = byId('load-status');
  const switchState = byId('switch-state');
  const switchBlade = byId('switch-blade');
  const phaseControl = byId('phase-control');
  const fieldLines = byId('field-lines');
  const polarity = [...document.querySelectorAll('[data-voltage-polarity]')];
  const lamps = [...document.querySelectorAll('[data-lamp]')];
  const sourceSymbols = [...document.querySelectorAll('[data-source-symbol]')];
  const halo = byId('lamp-halo-disc');
  const values = {
    primary: byId('primary-value'),
    field: byId('field-value'),
    voltage: byId('voltage-value'),
    secondary: byId('secondary-value'),
  };
  const topPolarity = [...document.querySelectorAll('[data-polarity="top"]')];
  const bottomPolarity = [...document.querySelectorAll('[data-polarity="bottom"]')];
  const observationTitle = byId('observation-title');
  const observationText = byId('observation-text');

  function prepareArrows(group, name) {
    return [...group.querySelectorAll(`[data-${name}-arrow]`)].map(element => ({
      element,
      baseAngle: Number(element.getAttribute(`data-${name}-arrow`)),
      translation: element.getAttribute('transform').split(')')[0] + ')',
    }));
  }

  const fieldArrows = prepareArrows(fieldLines, 'field');
  const currents = [...document.querySelectorAll('[data-current]')].map(group => ({
    group,
    arrows: prepareArrows(group, 'current'),
    key: group.dataset.current,
  }));
  const formatter = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pointZero = 0.005;
  let mode = 'ac';
  let closed = false;
  let time = 0;
  let playing = false;
  let frame = null;
  let lastFrame = null;
  let cycleStart = 0;
  let history = [{ time: 0, closed, continuity: null }];

  function restartTimeline() {
    cycleStart = 0;
    history = [{ time: 0, closed, continuity: null }];
  }

  function currentSample() {
    return model.sample(mode, closed, time, history.at(-1).continuity);
  }

  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function signed(value, unit) {
    const sign = value < 0 ? '−' : '+';
    return Math.abs(value) < pointZero ? `0,00 ${unit}` : `${sign}${formatter.format(Math.abs(value))} ${unit}`;
  }

  function drawArrows(group, arrows, value, threshold) {
    const active = Math.abs(value) >= threshold;
    group.dataset.active = String(active);
    if (!active) return;

    for (const { element, baseAngle, translation } of arrows) {
      const angle = value < 0 ? baseAngle + 180 : baseAngle;
      element.setAttribute('transform', `${translation} rotate(${angle})`);
    }
  }

  function fieldStatus({ flux, fieldChange }) {
    if (time === null) return 'Kein Feld';
    if (mode === 'dc' && time >= model.dcDuration) return 'Bleibt konstant';
    if (Math.abs(flux) < 0.00055) return mode === 'ac' ? 'Kehrt um' : 'Baut sich auf';
    if (Math.abs(fieldChange) < 0.06) return 'Ändert sich kaum';
    return flux * fieldChange > 0 ? 'Nimmt zu' : 'Nimmt ab';
  }

  function draw() {
    const state = currentSample();
    const { flux, primary, voltage, secondary, lamp } = state;
    const fieldStrength = Math.min(1, Math.abs(flux) / model.fieldReference);
    drawArrows(fieldLines, fieldArrows, flux, 0.00055);
    fieldLines.style.opacity = String(0.42 + 0.58 * Math.sqrt(fieldStrength));
    fieldLines.style.setProperty('--field-width', `${2 + 5.5 * fieldStrength}px`);
    for (const { group, arrows, key } of currents) drawArrows(group, arrows, state[key], pointZero);

    for (const indicator of polarity) indicator.dataset.active = String(Math.abs(voltage) >= pointZero);
    for (const sign of topPolarity) setText(sign, voltage < 0 ? '−' : '+');
    for (const sign of bottomPolarity) setText(sign, voltage < 0 ? '+' : '−');

    for (const bulb of lamps) bulb.dataset.lit = String(lamp > 0.012);
    halo.setAttribute('opacity', Math.min(1, Math.sqrt(lamp) * 1.7).toFixed(3));
    setText(values.primary, signed(primary, 'A'));
    setText(values.field, fieldStatus(state));
    setText(values.voltage, signed(voltage, 'V'));
    setText(values.secondary, signed(secondary, 'A'));
    setText(sourceValue, signed(state.source, 'V'));
    chart.render(mode, time, cycleStart, history);
  }

  function updateObservation() {
    if (mode === 'ac') {
      setText(observationTitle, closed ? 'Wechselstrom in beiden Kreisen' : 'Spannung im Leerlauf');
      setText(observationText, closed
        ? 'Die induzierte Spannung treibt einen Wechselstrom durch die Lampe. Sie leuchtet.'
        : 'An der Sekundärspule liegt eine Wechselspannung an. Der offene Schalter unterbricht den Stromkreis.');
      return;
    }
    if (time === null) {
      setText(observationTitle, 'Vor dem Einschalten');
      setText(observationText, 'Schalte die Gleichspannung ein und beobachte den Aufbau des Magnetfelds.');
    } else if (time >= model.dcDuration) {
      setText(observationTitle, 'Das Feld bleibt bestehen');
      setText(observationText, 'Der Primärstrom und das Magnetfeld sind jetzt praktisch konstant. Die Induktion endet.');
    } else {
      setText(observationTitle, 'Beim Einschalten');
      setText(observationText, closed
        ? 'Das Feld baut sich auf. Die Spannung treibt kurz Strom durch die Lampe.'
        : 'Das Feld baut sich auf. Kurz entsteht eine Spannung, der Sekundärkreis bleibt offen.');
    }
  }

  function updateControls() {
    setText(run, playing ? 'Pause' : 'Abspielen');
    run.disabled = mode === 'dc' && (time === null || time >= model.dcDuration);
    setText(power, time === null ? 'Gleichspannung einschalten' : 'Erneut einschalten');
  }

  function updatePhaseText() {
    const position = Number(phase.value);
    const description = position === 0 ? 'Anfang' : position === 360 ? 'Ende' : `${Math.round(position / 3.6)} Prozent der Schwingung`;
    phase.setAttribute('aria-valuetext', description);
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(frame);
    frame = null;
    lastFrame = null;
    updateControls();
  }

  function tick(timestamp) {
    if (lastFrame !== null) {
      const elapsed = Math.min(timestamp - lastFrame, 100) / 1000;
      const modelTimePerSecond = mode === 'ac' ? model.period / 2.2 : model.dcDuration / 4;
      time += elapsed * modelTimePerSecond * Number(speed.value);
      if (mode === 'dc' && time >= model.dcDuration) {
        time = model.dcDuration;
        pause();
        draw();
        updateObservation();
        return;
      }
    }

    if (mode === 'ac' && lastFrame !== null) {
      const nextCycle = Math.floor(time / model.period) * model.period;
      if (cycleStart !== nextCycle) {
        cycleStart = nextCycle;
        const first = history.findLastIndex(segment => segment.time <= cycleStart);
        if (first > 0) history = history.slice(first);
      }
      phase.value = String(Math.round((time - cycleStart) / model.period * 360));
      updatePhaseText();
    }
    draw();
    lastFrame = timestamp;
    frame = requestAnimationFrame(tick);
  }

  function play() {
    playing = true;
    updateControls();
    frame = requestAnimationFrame(tick);
  }

  function selectMode(next) {
    if (mode === next) return;
    pause();
    mode = next;
    time = mode === 'ac' ? 0 : null;
    restartTimeline();
    power.hidden = mode !== 'dc';
    phaseControl.hidden = mode !== 'ac';
    phase.value = '0';
    updatePhaseText();

    for (const button of modeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    for (const symbol of sourceSymbols) {
      symbol.classList.toggle('svg-hidden', symbol.dataset.sourceSymbol !== mode);
    }
    updateControls();
    updateObservation();
    draw();
  }

  switchButton.addEventListener('click', () => {
    const flux = currentSample().flux;
    closed = !closed;
    if (time === null) {
      restartTimeline();
    } else {
      const earlier = history.at(-1).time === time ? history.slice(0, -1) : history;
      history = [...earlier, { time, closed, continuity: { time, flux } }];
    }
    switchButton.setAttribute('aria-pressed', String(closed));
    loadStatus.dataset.closed = String(closed);
    setText(loadStatus, closed ? 'Belastung' : 'Leerlauf');
    setText(switchState, closed ? 'geschlossen' : 'offen');
    switchBlade.setAttribute('d', closed ? 'M13 31H69' : 'M13 31 68 13');
    draw();
    updateObservation();
  });

  for (const button of modeButtons) {
    button.addEventListener('click', () => selectMode(button.dataset.mode));
  }

  for (const button of viewButtons) {
    button.addEventListener('click', () => {
      stage.dataset.view = button.dataset.view;
      for (const option of viewButtons) {
        const selected = option === button;
        option.setAttribute('aria-pressed', String(selected));
        byId(option.dataset.view).toggleAttribute('hidden', !selected);
      }
    });
  }

  chart.choice.addEventListener('change', () => chart.render(mode, time, cycleStart, history));

  byId('measure').addEventListener('click', pause);

  run.addEventListener('click', () => {
    if (playing) pause();
    else play();
  });

  power.addEventListener('click', () => {
    pause();
    time = 0;
    restartTimeline();
    draw();
    updateObservation();
    play();
  });

  phase.addEventListener('input', () => {
    pause();
    time = Number(phase.value) / 360 * model.period;
    restartTimeline();
    updatePhaseText();
    draw();
  });

  document.addEventListener('visibilitychange', () => {
    lastFrame = null;
  });

  draw();
})();
