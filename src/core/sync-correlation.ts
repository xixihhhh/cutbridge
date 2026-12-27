/** Normalized, mean-free correlation of integer sample slices. No resampling or edits here. */
export type Pcm = Int16Array | Float32Array | Float64Array;
export interface Peak {
  score: number;
  /** Positive means the content was delivered late. */
  lag: number;
  runnerUp: number;
}

export function correlation(a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number, n: number) {
  if (i < 0 || j < 0 || n < 2 || i + n > a.length || j + n > b.length) return -1;
  let x = 0,
    y = 0,
    xx = 0,
    yy = 0,
    xy = 0;
  for (let k = 0; k < n; k++) {
    const v = a[i + k]!,
      w = b[j + k]!;
    x += v;
    y += w;
    xx += v * v;
    yy += w * w;
    xy += v * w;
  }
  const energy = Math.sqrt(Math.max(0, xx - (x * x) / n) * Math.max(0, yy - (y * y) / n));
  return energy > 0 ? Math.min(1, (xy - (x * y) / n) / energy) : -1;
}

export function silent(pcm: Pcm, start: number, n: number) {
  let sum = 0,
    squared = 0;
  for (let i = start; i < start + n; i++) {
    const value = pcm[i]!;
    sum += value;
    squared += value * value;
  }
  const floor = pcm instanceof Int16Array ? 16 : 16 / 32768;
  return !(squared - (sum * sum) / n >= n * floor * floor);
}

// Iterative radix-2 transform. Padding to the full reference span avoids circular aliasing
// on every retained lag, because the search only includes complete probe windows.
function fft(real: Float64Array, imag: Float64Array, inverse = false) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = real[i]!,
        b = imag[i]!;
      real[i] = real[j]!;
      imag[i] = imag[j]!;
      real[j] = a;
      imag[j] = b;
    }
  }
  for (let width = 2; width <= n; width *= 2) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / width;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (let base = 0; base < n; base += width) {
      let wr = 1,
        wi = 0;
      for (let i = base; i < base + width / 2; i++) {
        const j = i + width / 2;
        const r = real[j]! * wr - imag[j]! * wi;
        const q = real[j]! * wi + imag[j]! * wr;
        real[j] = real[i]! - r;
        imag[j] = imag[i]! - q;
        real[i] = real[i]! + r;
        imag[i] = imag[i]! + q;
        const next = wr * cos - wi * sin;
        wi = wr * sin + wi * cos;
        wr = next;
      }
    }
  }
}

/** Compute conj(FFT(program)) × FFT(reference) once for each source. Normalize
 * independently at every lag. A second comparable peak on the same mic also vetoes a pass. */
export function findPeaks(
  program: Pcm,
  start: number,
  n: number,
  tracks: Map<string, Pcm>,
  source: number,
  radius: number,
  rate: number,
): Map<string, Peak> {
  const peaks = new Map<string, Peak>();
  if (start + n > program.length || n < 8 || silent(program, start, n)) return peaks;
  let size = 1;
  while (size < n + 2 * radius) size *= 2;
  const x = new Float64Array(size),
    xi = new Float64Array(size);
  let mean = 0,
    power = 0;
  for (let i = 0; i < n; i++) mean += program[start + i]! / n;
  for (let i = 0; i < n; i++) {
    const f = program[start + i]! - mean;
    x[i] = f;
    power += f * f;
  }
  fft(x, xi);
  const y = new Float64Array(size),
    yi = new Float64Array(size);
  for (const [track, ref] of tracks) {
    const first = Math.max(0, source - radius);
    const last = Math.min(ref.length - n, source + radius);
    if (last < first) continue;
    y.fill(0);
    yi.fill(0);
    y.set(ref.subarray(first, last + n));
    fft(y, yi);
    for (let i = 0; i < size; i++) {
      const real = x[i]! * y[i]! + xi[i]! * yi[i]!;
      yi[i] = x[i]! * yi[i]! - xi[i]! * y[i]!;
      y[i] = real;
    }
    fft(y, yi, true);
    let sum = 0,
      squares = 0,
      best = -1,
      offset = 0;
    for (let i = first; i < first + n; i++) {
      const v = ref[i]!;
      sum += v;
      squares += v * v;
    }
    for (let j = first; j <= last; j++) {
      if (j > first) {
        const before = ref[j - 1]!,
          after = ref[j + n - 1]!;
        sum += after - before;
        squares += after * after - before * before;
      }
      const denominator = Math.sqrt(power * Math.max(0, squares - (sum * sum) / n));
      const score = denominator > 0 ? Math.min(1, y[j - first]! / (size * denominator)) : -1;
      y[j - first] = score;
      if (score > best) {
        best = score;
        offset = j - first;
      }
    }
    let runnerUp = -1;
    // Neighboring samples on the same correlation lobe aren't independent peaks.
    const separation = Math.max(1, Math.round(rate / 1000));
    for (let j = 0; j <= last - first; j++)
      if (Math.abs(j - offset) >= separation) runnerUp = Math.max(runnerUp, y[j]!);
    peaks.set(track, { score: best, lag: source - first - offset, runnerUp });
  }
  return peaks;
}
