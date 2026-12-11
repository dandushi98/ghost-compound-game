/**
 * Small grid navigation for the bots: A* over 1m cells with line-of-walk path
 * smoothing. Rebuilt once after the props are placed, so crates and drums become
 * real obstacles the AI walks around.
 */
export class NavGrid {
  constructor(world, opts = {}) {
    this.world = world;
    this.cell = opts.cell || 1.0;
    this.bound = opts.bound || 21.5;
    this.w = Math.ceil((this.bound * 2) / this.cell) + 1;
    this.h = this.w;
    this.walk = new Uint8Array(this.w * this.h);
    this.g = new Float32Array(this.w * this.h);
    this.f = new Float32Array(this.w * this.h);
    this.came = new Int32Array(this.w * this.h);
    this.state = new Uint8Array(this.w * this.h); // 0 new, 1 open, 2 closed
    this.heap = new Int32Array(this.w * this.h + 1);
    this.heapSize = 0;
    this.radius = opts.radius || 0.42;
    this.built = false;
  }

  build() {
    const { w, h, cell, bound } = this;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const x = -bound + i * cell + cell / 2;
        const z = -bound + j * cell + cell / 2;
        const inside = Math.abs(x) < bound - 0.6 && Math.abs(z) < bound - 0.6;
        this.walk[j * w + i] = inside && this.world.isFree(x, z, this.radius) ? 1 : 0;
      }
    }
    this.built = true;
    return this;
  }

  cellOf(x, z) {
    const i = Math.floor((x + this.bound) / this.cell);
    const j = Math.floor((z + this.bound) / this.cell);
    return [i, j];
  }

  centre(i, j) {
    return {
      x: -this.bound + i * this.cell + this.cell / 2,
      z: -this.bound + j * this.cell + this.cell / 2
    };
  }

  walkable(i, j) {
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false;
    return this.walk[j * this.w + i] === 1;
  }

  nearestWalkable(x, z) {
    const [ci, cj] = this.cellOf(x, z);
    if (this.walkable(ci, cj)) return { i: ci, j: cj };
    for (let r = 1; r < 12; r++) {
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          if (Math.abs(di) !== r && Math.abs(dj) !== r) continue;
          if (this.walkable(ci + di, cj + dj)) return { i: ci + di, j: cj + dj };
        }
      }
    }
    return null;
  }

  lineFree(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / 0.45));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const x = ax + dx * t;
      const z = az + dz * t;
      if (!this.world.isFree(x, z, 0.34)) return false;
    }
    return true;
  }

  // ── A* ────────────────────────────────────────────────────────

  _push(node, f) {
    let i = this.heapSize++;
    this.heap[i] = node;
    this.f[node] = f;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.f[this.heap[parent]] <= this.f[this.heap[i]]) break;
      const tmp = this.heap[parent];
      this.heap[parent] = this.heap[i];
      this.heap[i] = tmp;
      i = parent;
    }
  }

  _pop() {
    const top = this.heap[0];
    this.heapSize--;
    if (this.heapSize <= 0) {
      this.heapSize = 0;
      return top;
    }
    this.heap[0] = this.heap[this.heapSize];
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      const r = l + 1;
      let best = i;
      if (l < this.heapSize && this.f[this.heap[l]] < this.f[this.heap[best]]) best = l;
      if (r < this.heapSize && this.f[this.heap[r]] < this.f[this.heap[best]]) best = r;
      if (best === i) break;
      const tmp = this.heap[best];
      this.heap[best] = this.heap[i];
      this.heap[i] = tmp;
      i = best;
    }
    return top;
  }

  findPath(from, to) {
    if (!this.built) return null;
    const start = this.nearestWalkable(from.x, from.z);
    const goal = this.nearestWalkable(to.x, to.z);
    if (!start || !goal) return null;

    const { w } = this;
    const startIdx = start.j * w + start.i;
    const goalIdx = goal.j * w + goal.i;
    if (startIdx === goalIdx) {
      return [{ x: to.x, z: to.z }];
    }

    this.state.fill(0);
    this.g.fill(Infinity);
    this.came.fill(-1);
    this.heapSize = 0;

    const hCost = (i, j) => {
      const dx = Math.abs(i - goal.i);
      const dz = Math.abs(j - goal.j);
      return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };

    this.g[startIdx] = 0;
    this._push(startIdx, hCost(start.i, start.j));
    this.state[startIdx] = 1;

    let iterations = 0;
    let found = false;

    while (this.heapSize > 0 && iterations++ < 4000) {
      const current = this._pop();
      if (current === goalIdx) {
        found = true;
        break;
      }
      if (this.state[current] === 2) continue;
      this.state[current] = 2;
      const ci = current % w;
      const cj = (current / w) | 0;

      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ci + di;
          const nj = cj + dj;
          if (!this.walkable(ni, nj)) continue;
          // no corner cutting
          if (di && dj && (!this.walkable(ci + di, cj) || !this.walkable(ci, cj + dj))) continue;
          const step = di && dj ? Math.SQRT2 : 1;
          const idx = nj * w + ni;
          if (this.state[idx] === 2) continue;
          const gScore = this.g[current] + step;
          if (gScore < this.g[idx]) {
            this.g[idx] = gScore;
            this.came[idx] = current;
            this._push(idx, gScore + hCost(ni, nj));
            this.state[idx] = 1;
          }
        }
      }
    }

    if (!found) return null;

    const cells = [];
    let cur = goalIdx;
    let guard = 0;
    while (cur !== -1 && guard++ < 4000) {
      const ci = cur % w;
      const cj = (cur / w) | 0;
      cells.push(this.centre(ci, cj));
      if (cur === startIdx) break;
      cur = this.came[cur];
    }
    cells.reverse();
    cells.push({ x: to.x, z: to.z });

    // smooth: drop corners we can walk straight past
    const path = [cells[0]];
    let i = 0;
    while (i < cells.length - 1) {
      let best = i + 1;
      for (let k = Math.min(cells.length - 1, i + 14); k > i + 1; k--) {
        if (this.lineFree(cells[i].x, cells[i].z, cells[k].x, cells[k].z)) {
          best = k;
          break;
        }
      }
      path.push(cells[best]);
      i = best;
    }
    return path;
  }
}
