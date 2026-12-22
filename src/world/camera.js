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
  zoom(f) { this.k = 12; this.goal.dist = clamp(this.goal.dist * f, 130, 5200); }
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
  apply(r, aspect) {
    // narrow views step back so that the subject still fits
    const wide = clamp(1.45 / aspect, 1, 1.9), cp = Math.cos(this.pitch), D = this.dist * wide, a = this.at, s = this.shake;
    const n = () => (s ? (Math.random() - 0.5) * s * this.dist * 0.012 : 0);
    const eye = [a[0] + Math.sin(this.yaw) * cp * D + n(), a[1] + Math.sin(this.pitch) * D + n(), a[2] + Math.cos(this.yaw) * cp * D];
    // walls: pull the eye back in along the line of sight
    let f = 1; const lim = [[ROOM.x[0] + 90, ROOM.x[1] - 90], [70, ROOM.y - 420], [ROOM.z[0] + 90, ROOM.z[1] - 90]];
    for (let i = 0; i < 3; i++) { const d = eye[i] - a[i]; if (eye[i] < lim[i][0]) f = Math.min(f, (lim[i][0] - a[i]) / d); if (eye[i] > lim[i][1]) f = Math.min(f, (lim[i][1] - a[i]) / d); }
    r.camera(V3.lerp(a, eye, clamp(f, 0.05, 1)), a, FOV, clamp(D * 0.03, 6, 40), 12000, this.shift);
  }
}
