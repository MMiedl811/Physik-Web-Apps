'use strict';

const transformerModel = (() => {
  // Linearer Kern, gleiche Windungszahlen, vollständige magnetische Kopplung.
  // psi = L * Magnetisierungsstrom. Das Vorzeichen von U2 entspricht der
  // oberen Klemme der Sekundärspule gegenüber der unteren.
  const resistance = 1.2;
  const inductance = 0.012;
  const lampResistance = 12;
  const period = 0.02;
  const omega = 2 * Math.PI / period;
  const acPeak = 6;
  const dcVoltage = 3.6;
  const dcDuration = 0.08;
  const fieldReference = dcVoltage * inductance / resistance;

  function circuit(closed) {
    const conductance = closed ? 1 / lampResistance : 0;
    return {
      conductance,
      factor: 1 + resistance * conductance,
      tau: inductance * (1 + resistance * conductance) / resistance,
    };
  }

  function windingFlux(mode, time, tau) {
    if (mode === 'dc') {
      return fieldReference * -Math.expm1(-time / tau);
    }

    // Eingeschwungene Lösung für U_Quelle = acPeak * cos(omega * t).
    const amplitude = acPeak * inductance / resistance / Math.hypot(1, omega * tau);
    return amplitude * Math.cos(omega * time - Math.atan(omega * tau));
  }

  function sample(mode, closed, time, continuity = null) {
    if (time === null) {
      return { source: 0, flux: 0, fieldChange: 0, primary: 0, voltage: 0, secondary: 0, lamp: 0 };
    }

    const { conductance, factor, tau } = circuit(closed);
    let flux = windingFlux(mode, time, tau);
    if (continuity) {
      // Beim Betätigen des Lastschalters bleibt der Fluss im Kern stetig.
      const offset = continuity.flux - windingFlux(mode, continuity.time, tau);
      flux += offset * Math.exp(-(time - continuity.time) / tau);
    }

    const source = mode === 'ac' ? acPeak * Math.cos(omega * time) : dcVoltage;
    const fieldChange = (source - resistance * flux / inductance) / factor;
    const voltage = -fieldChange;
    const secondary = voltage * conductance;
    const primary = flux / inductance - secondary;

    // Die Trägheit des Glühfadens wird für AC durch die mittlere Leistung
    // angedeutet. Der kurze DC-Impuls wird in Zeitlupe unmittelbar gezeigt.
    const voltageRms = acPeak * omega * tau / Math.hypot(1, omega * tau) / factor / Math.SQRT2;
    const lamp = closed ? ((mode === 'ac' ? voltageRms : voltage) / acPeak) ** 2 : 0;
    return { source, flux, fieldChange, primary, voltage, secondary, lamp };
  }

  return { sample, period, dcDuration, fieldReference };
})();

// Messversuch mit idealem Transformator und rein ohmschen Außenwiderständen.
// Die sekundäre Last erscheint primär mit dem Faktor (n₁/n₂)².
function measureTransformer({ supply, np, ns, series, load }) {
  const ratio = ns / np;
  const i1 = load === null ? 0 : supply / (series + load / ratio ** 2);
  const u1 = supply - series * i1;
  const u2 = ratio * u1;
  const i2 = load === null ? 0 : u2 / load;
  return { u1, u2, i1, i2 };
}
