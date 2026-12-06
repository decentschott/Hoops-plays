// Small 2D geometry helpers. Points are [x, y] arrays in feet.

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerpPt = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Ramer–Douglas–Peucker simplification: keeps the shape of a freehand line with far fewer points. */
export function simplify(points, eps = 0.35) {
  if (points.length < 3) return points.map((p) => [...p]);
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = distToSegment(points[i], points[s], points[e]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > eps && idx > 0) {
      keep[idx] = true;
      stack.push([s, idx], [idx, e]);
    }
  }
  return points.filter((_, i) => keep[i]).map((p) => [...p]);
}

export function distToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1);
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** Turns a few control points into a smooth dense polyline (Catmull–Rom spline through every point). */
export function smooth(points, samplesPerSeg = 10) {
  if (points.length < 3) return points.map((p) => [...p]);
  const out = [[...points[0]]];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    for (let s = 1; s <= samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (k) =>
        0.5 *
        (2 * p1[k] +
          (-p0[k] + p2[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}

export function length(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

/** Point and heading at a given distance along a polyline. */
export function pointAtDistance(pts, d) {
  if (pts.length === 1) return { p: [...pts[0]], angle: 0 };
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = dist(pts[i - 1], pts[i]);
    if (acc + seg >= d || i === pts.length - 1) {
      const t = seg === 0 ? 0 : clamp((d - acc) / seg, 0, 1);
      return {
        p: lerpPt(pts[i - 1], pts[i], t),
        angle: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]),
      };
    }
    acc += seg;
  }
  return { p: [...pts[pts.length - 1]], angle: 0 };
}

/** Point and heading at a fraction (0..1) of the way along a polyline. */
export function sampleAt(pts, frac) {
  return pointAtDistance(pts, clamp(frac, 0, 1) * length(pts));
}

/** Heading of the final stretch of a polyline (used for arrowheads and screen bars). */
export function endAngle(pts) {
  const L = length(pts);
  const a = pointAtDistance(pts, Math.max(0, L - 1.2)).p;
  const b = pts[pts.length - 1];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** Zig-zag version of a path: the classic "dribble" line. The last bit stays straight for the arrow. */
export function zigzag(pts, amp = 0.6, wave = 1.5) {
  const L = length(pts);
  if (L < 1) return pts.map((p) => [...p]);
  const tail = Math.min(1.8, L * 0.25);
  const zzLen = L - tail;
  const n = Math.max(2, Math.round(zzLen / (wave / 2)));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const { p, angle } = pointAtDistance(pts, (k * zzLen) / n);
    const off = k === 0 || k === n ? 0 : k % 2 ? amp : -amp;
    out.push([p[0] - Math.sin(angle) * off, p[1] + Math.cos(angle) * off]);
  }
  out.push([...pts[pts.length - 1]]);
  return out;
}

/**
 * Re-anchors a stored path so it starts at `start` while its destination stays put.
 * Used when a player's starting spot changes after their run was drawn.
 */
export function rebase(path, start) {
  const n = path.length;
  if (!n) return [];
  const dx = start[0] - path[0][0];
  const dy = start[1] - path[0][1];
  if (dx === 0 && dy === 0) return path.map((p) => [...p]);
  if (n === 1) return [[...start]];
  return path.map((p, i) => {
    const w = 1 - i / (n - 1);
    return [p[0] + dx * w, p[1] + dy * w];
  });
}

/** Moves a path's destination to `end` while its start stays put (inverse of rebase). */
export function retarget(path, end) {
  const rev = rebase([...path].reverse(), end);
  return rev.reverse();
}

/** Shortens a polyline by `a` feet at the start and `b` feet at the end. */
export function trim(pts, a, b) {
  const L = length(pts);
  if (L <= a + b + 0.1) return pts.map((p) => [...p]);
  const out = [pointAtDistance(pts, a).p];
  let acc = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    acc += dist(pts[i - 1], pts[i]);
    if (acc > a && acc < L - b) out.push([...pts[i]]);
  }
  out.push(pointAtDistance(pts, L - b).p);
  return out;
}

export const fmt = (n) => (Math.round(n * 100) / 100).toString();
export const toPathD = (pts) => 'M' + pts.map((p) => fmt(p[0]) + ' ' + fmt(p[1])).join(' L');

export function arrowHead(tip, angle, size = 1.1) {
  const back = (a) => [tip[0] - Math.cos(a) * size, tip[1] - Math.sin(a) * size];
  const l = back(angle - 0.45);
  const r = back(angle + 0.45);
  return `M${fmt(tip[0])} ${fmt(tip[1])} L${fmt(l[0])} ${fmt(l[1])} L${fmt(r[0])} ${fmt(r[1])} Z`;
}

export const roundPt = (p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
