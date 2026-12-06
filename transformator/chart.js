'use strict';

const transformerChart = (() => {
  const model = transformerModel;
  const byId = id => document.getElementById(id);
  const choice = byId('chart-choice');
  const hint = byId('chart-hint');
  const fieldKey = byId('chart-legend-field');
  const fieldAxis = byId('chart-y-field');
  const lineField = byId('chart-line-field');
  const channels = {
    source: { label: 'Primärspannung U₁ in V', scale: 6, hint: 'Die Kurve zeigt die Spannung an der Quelle.' },
    field: { label: 'Magnetfeld B in %', scale: 100, hint: 'Das Vorzeichen von B zeigt die Feldrichtung. Je weiter die grüne Kurve von der Nulllinie entfernt ist, desto stärker ist das Feld.' },
    primary: { label: 'Primärstrom I₁ in A', scale: 3, hint: 'Der Primärstrom fließt auch bei geöffnetem Lampenschalter.' },
    voltage: { label: 'Induzierte Spannung U₂ in V', scale: 6, hint: 'Je schneller sich das Magnetfeld ändert, desto größer ist der Betrag von U₂. Im Leerlauf ist die Spannung messbar.' },
    secondary: { label: 'Sekundärstrom I₂ in A', scale: 0.5, hint: 'Öffne den Lampenschalter und beobachte den Sekundärstrom.' },
  };
  let drawn;

  function axisNumbers(axis, maximum) {
    const value = String(maximum).replace('.', ',');
    axis.replaceChildren(...['+' + value, '0', '−' + value].map(label => {
      const span = document.createElement('span');
      span.textContent = label;
      return span;
    }));
  }

  function buildCurve(key, scale, mode, start, duration, history, powered) {
    if (!powered) return 'M0 80H400';
    const end = start + duration;
    const points = [];
    for (const [index, segment] of history.entries()) {
      const first = Math.max(start, segment.time);
      const last = Math.min(end, history[index + 1]?.time ?? end);
      if (last < first) continue;
      const steps = Math.max(1, Math.ceil(120 * (last - first) / duration));
      for (let step = 0; step <= steps; step++) {
        const time = first + (last - first) * step / steps;
        const state = model.sample(mode, segment.closed, time, segment.continuity);
        const value = key === 'field' ? 100 * state.flux / model.fieldReference : state[key];
        const x = 400 * (time - start) / duration;
        const y = 80 - 78 * value / scale;
        points.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
      }
    }
    return 'M' + points.join('L');
  }

  function render(mode, time, start, history) {
    const powered = time !== null;
    const duration = mode === 'ac' ? model.period : model.dcDuration;
    const offset = Math.max(0, Math.min(1, ((time ?? start) - start) / duration));
    byId('chart-now').setAttribute('transform', `translate(${400 * offset} 0)`);
    const selected = choice.value;
    if (drawn?.mode === mode && drawn.start === start && drawn.history === history &&
      drawn.powered === powered && drawn.selected === selected) return;
    drawn = { mode, start, history, powered, selected };

    const compare = selected === 'source-field';
    const key = compare ? 'source' : selected;
    const fieldLimit = mode === 'ac' ? 60 : channels.field.scale;
    const scale = key === 'field' ? fieldLimit : channels[key].scale;
    const legend = byId('chart-legend-main');
    const mainAxis = byId('chart-y-main');
    const mainLine = byId('chart-line-main');
    for (const element of [legend, mainAxis, mainLine]) element.dataset.signal = key;
    legend.textContent = channels[key].label;
    axisNumbers(mainAxis, scale);
    hint.textContent = channels[compare ? 'field' : key].hint;
    for (const element of [fieldKey, fieldAxis, lineField]) {
      // SVG elements take the CSS hiding class instead of the HTML hidden property.
      element.classList.toggle('svg-hidden', !compare);
    }
    byId('chart-plot').parentElement.classList.toggle('dual-axis', compare);
    mainLine.setAttribute('d', buildCurve(key, scale, mode, start, duration, history, powered));
    if (compare) {
      axisNumbers(fieldAxis, fieldLimit);
      lineField.setAttribute('d', buildCurve('field', fieldLimit, mode, start, duration, history, powered));
    }
    for (const [index, id] of ['quarter', 'half', 'three-quarter', 'end'].entries()) {
      byId('chart-x-' + id).textContent = String(Math.round(duration * 1000 * (index + 1) / 4));
    }
  }

  return { choice, render };
})();
