import { clamp, damp } from '../core/events.js';
import { V3 } from '../core/math.js';
import { ROOM } from './workshop.js';

const FOV = (34 * Math.PI) / 180;

/** Orbit camera that glides between fixed stations and stays inside the room. */
export class OrbitCamera {
  constructor() {
    this.at = [300, 1000, 0]; this.yaw = 0.35; this.pitch = 0.3; this.dist = 2600;
    this.goal = { at: [...this.at], yaw: this.yaw, pitch: this.pitch, dist: this.dist };
    this.shift = [0, 0]; this.goalShift = [0, 0]; this.shake = 0; this.k = 7;
  }
  /** View from `eye` onto `at`. */
  look(eye, at, now = false) {
    const d = V3.sub(eye, at), dist = V3.len(d), g = this.goal;
    let yaw = Math.atan2(d[0], d[2]);
    while (yaw - this.yaw > Math.PI) yaw -= 2 * Math.PI;
    while (yaw - this.yaw < -Math.PI) yaw += 2 * Math.PI;
    Object.assign(g, { at: [...at], dist, yaw, pitch: Math.asin(clamp(d[1] / dist, -1, 1)) }); this.k = 4.2;
    if (now) { this.at = [...at]; this.dist = dist; this.yaw = yaw; this.pitch = g.pitch; }
  }
  orbit(dx, dy) { this.k = 14; this.goal.yaw -= dx * 0.005; this.goal.pitch = clamp(this.goal.pitch + dy * 0.004, -0.35, 1.45); }
  /** Zoom towards the point of the picture at `x`, `y`, which stays where it is. */
  zoom(f, [x, y] = [0.5, 0.5], aspect = 1.45) {
    const g = this.goal, a = g.at, e = this.#end(aspect), old = g.dist, D = V3.len(V3.sub(e.eye, a)); this.k = 12; g.dist = clamp(old * f, 130, 5200);
    const s = D * (1 - g.dist / old), dx = (2 * x - 1 + this.goalShift[0]) * e.w * s, dy = (1 - 2 * y + this.goalShift[1]) * e.h * s;
    for (let k = 0; k < 3; k++) a[k] += e.x[k] * dx + e.y[k] * dy; this.#limit(a);
  }
  pan(dx, dy) {
    this.k = 14; const s = this.dist * 0.0011, c = Math.cos(this.yaw), q = Math.sin(this.yaw), a = this.goal.at, sp = Math.sin(this.pitch);
    a[0] -= (dx * c + dy * q * sp) * s; a[2] -= (-dx * q + dy * c * sp) * s; a[1] += dy * Math.cos(this.pitch) * s; this.#limit(a);
  }
  walk(right, fwd, dt) {
    const s = Math.max(500, this.dist * 0.7) * dt, c = Math.cos(this.yaw), q = Math.sin(this.yaw), a = this.goal.at; this.k = 14;
    a[0] += (right * c - fwd * q) * s; a[2] += (-right * q - fwd * c) * s; this.#limit(a);
  }
  #limit(a) { a[0] = clamp(a[0], ROOM.x[0] + 200, ROOM.x[1] - 200); a[1] = clamp(a[1], 60, 2300); a[2] = clamp(a[2], ROOM.z[0] + 150, ROOM.z[1] - 300); }
  /** Advance the glide. Returns true while anything moves. */
  update(dt) {
    const g = this.goal, k = this.k; let e = 0;
    const go = (a, b) => { const v = damp(a, b, k, dt); e = Math.max(e, Math.abs(b - v) / Math.max(1, Math.abs(b) * 0.001 + 1)); return v; };
    this.dist = go(this.dist, g.dist); this.yaw += (g.yaw - this.yaw) * (1 - Math.exp(-k * dt)); this.pitch += (g.pitch - this.pitch) * (1 - Math.exp(-k * dt));
    e = Math.max(e, Math.abs(g.yaw - this.yaw) * 400, Math.abs(g.pitch - this.pitch) * 400);
    for (let i = 0; i < 3; i++) this.at[i] = go(this.at[i], g.at[i]);
    for (let i = 0; i < 2; i++) { this.shift[i] = damp(this.shift[i], this.goalShift[i], 9, dt); e = Math.max(e, Math.abs(this.shift[i] - this.goalShift[i]) * 300); }
    this.shake *= Math.exp(-dt * 3.4); if (this.shake > 0.02) e = 9; else this.shake = 0;
    return e > 0.12;
  }
  /** Eye of a view, `n` adds a tremble. */
  #eye({ at: a, yaw, pitch, dist }, aspect, n = () => 0) {
    // narrow views step back so that the subject still fits
    const D = dist * clamp(1.45 / aspect, 1, 1.9), cp = Math.cos(pitch);
    const eye = [a[0] + Math.sin(yaw) * cp * D + n(), a[1] + Math.sin(pitch) * D + n(), a[2] + Math.cos(yaw) * cp * D];
    // walls: pull the eye back in along the line of sight
    let f = 1; const lim = [[ROOM.x[0] + 90, ROOM.x[1] - 90], [70, ROOM.y - 420], [ROOM.z[0] + 90, ROOM.z[1] - 90]];
    for (let i = 0; i < 3; i++) { const d = eye[i] - a[i]; if (eye[i] < lim[i][0]) f = Math.min(f, (lim[i][0] - a[i]) / d); if (eye[i] > lim[i][1]) f = Math.min(f, (lim[i][1] - a[i]) / d); }
    return V3.lerp(a, eye, clamp(f, 0.05, 1));
  }
  apply(r, aspect) {
    const s = this.shake, n = () => (s ? (Math.random() - 0.5) * s * this.dist * 0.012 : 0), D = this.dist * clamp(1.45 / aspect, 1, 1.9);
    r.camera(this.#eye(this, aspect, n), this.at, FOV, clamp(D * 0.03, 6, 40), 12000, this.shift);
  }
  /** The view at the end of the glide: eye, right and up, and half the picture at distance one. */
  #end(aspect) {
    const g = this.goal, eye = this.#eye(g, aspect), z = V3.norm(V3.sub(eye, g.at)), x = V3.norm(V3.cross([0, 1, 0], z)), h = Math.tan(FOV / 2);
    return { eye, x, y: V3.cross(z, x), z, h, w: h * aspect };
  }
  /** Where a point will be at the end of the glide: [x, y] in parts of the picture and its distance. Null when behind the camera. */
  spot(p, aspect) {
    const e = this.#end(aspect), v = V3.sub(p, e.eye), d = -V3.dot(v, e.z); if (d < 1) return null;
    return [(1 + V3.dot(v, e.x) / (d * e.w) - this.goalShift[0]) / 2, (1 - V3.dot(v, e.y) / (d * e.h) + this.goalShift[1]) / 2, d];
  }
  /** Move the view sideways until a point is at `x`, `y`, both in parts of the picture. */
  bring(p, [x, y], aspect) {
    for (let i = 0; i < 4; i++) { // more than once, because walls change the distance
      const q = this.spot(p, aspect), e = this.#end(aspect), a = this.goal.at; if (!q) return;
      const dx = (q[0] - x) * 2 * q[2] * e.w, dy = (y - q[1]) * 2 * q[2] * e.h;
      for (let k = 0; k < 3; k++) a[k] += e.x[k] * dx + e.y[k] * dy; this.#limit(a);
    }
  }
}
