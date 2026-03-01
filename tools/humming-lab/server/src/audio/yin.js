function parabolicInterpolation(values, tau) {
  if (tau <= 1 || tau >= values.length - 1) return tau;
  const s0 = values[tau - 1];
  const s1 = values[tau];
  const s2 = values[tau + 1];
  const denominator = 2 * (2 * s1 - s2 - s0);
  if (denominator === 0) return tau;
  return tau + (s2 - s0) / denominator;
}

export function detectYinPitchHz(frame, sampleRate, options = {}) {
  const minFrequencyHz = options.minFrequencyHz ?? 80;
  const maxFrequencyHz = options.maxFrequencyHz ?? 1000;
  const threshold = options.threshold ?? 0.12;

  if (!frame || frame.length < 128) return null;

  const maxTau = Math.min(frame.length - 2, Math.floor(sampleRate / minFrequencyHz));
  const minTau = Math.max(2, Math.floor(sampleRate / maxFrequencyHz));
  if (maxTau <= minTau) return null;

  const difference = new Float64Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau += 1) {
    let sum = 0;
    const upper = frame.length - tau;
    for (let i = 0; i < upper; i += 1) {
      const delta = frame[i] - frame[i + tau];
      sum += delta * delta;
    }
    difference[tau] = sum;
  }

  const cmnd = new Float64Array(maxTau + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau += 1) {
    running += difference[tau];
    cmnd[tau] = running <= 0 ? 1 : (difference[tau] * tau) / running;
  }

  let tauEstimate = -1;
  for (let tau = minTau; tau <= maxTau; tau += 1) {
    if (cmnd[tau] < threshold) {
      let best = tau;
      while (best + 1 <= maxTau && cmnd[best + 1] < cmnd[best]) {
        best += 1;
      }
      tauEstimate = best;
      break;
    }
  }

  if (tauEstimate < 0) {
    let bestTau = minTau;
    let bestValue = cmnd[minTau];
    for (let tau = minTau + 1; tau <= maxTau; tau += 1) {
      if (cmnd[tau] < bestValue) {
        bestValue = cmnd[tau];
        bestTau = tau;
      }
    }
    if (bestValue > 0.25) return null;
    tauEstimate = bestTau;
  }

  const refinedTau = parabolicInterpolation(cmnd, tauEstimate);
  if (!Number.isFinite(refinedTau) || refinedTau <= 0) return null;
  const hz = sampleRate / refinedTau;
  if (hz < minFrequencyHz || hz > maxFrequencyHz) return null;
  return hz;
}

