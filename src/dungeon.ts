import type { Level, Rng, Room, RoomType } from './types.js';
// Floor generator: a grid of rooms joined by short corridors.
// Cell values in `grid`: 0 = void, 1 = floor, 2 = wall.

const GW = 5,
  GH = 4; // layout grid, in rooms
const CW = 34,
  CH = 26; // size of one layout cell, in tiles
const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const COMBAT_SIZES = [
  [19, 13],
  [23, 13],
  [21, 15],
  [17, 15],
  [25, 15],
  [23, 15],
];

/** One square of the layout grid. It holds at most one room. */
interface Cell {
  cx: number;
  cy: number;
  room?: Room;
}

export function generateFloor(rng: Rng, floorNum: number): Level {
  const pick = <T>(a: T[]): T => a[Math.floor(rng() * a.length)];
  const key = (x: number, y: number) => x + ',' + y;
  let cells!: Map<string, Cell>, path!: Cell[];

  // Main path: start -> combat rooms -> boss.
  // (the Scrapyard, below the pit, is short: you come to it at the end of a whole run)
  const pathLen = floorNum > 5 ? 5 : Math.min(4 + Math.floor((floorNum + 1) / 2), 7);
  for (let tries = 0; tries < 200; tries++) {
    cells = new Map();
    path = [];
    let x = Math.floor(rng() * GW),
      y = Math.floor(rng() * GH);
    let ok = true;
    for (let i = 0; i < pathLen; i++) {
      cells.set(key(x, y), { cx: x, cy: y });
      path.push(cells.get(key(x, y))!);
      if (i === pathLen - 1) break;
      const opts = DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(
        ([nx, ny]) => nx >= 0 && ny >= 0 && nx < GW && ny < GH && !cells.has(key(nx, ny)),
      );
      if (!opts.length) {
        ok = false;
        break;
      }
      [x, y] = pick(opts);
    }
    if (ok) break;
  }

  const rooms: Room[] = [];
  const addRoom = (cell: Cell, type: RoomType) => {
    let w: number, h: number;
    if (type === 'start') [w, h] = [15, 11];
    else if (type === 'treasure') [w, h] = [11, 9];
    else if (type === 'shop') [w, h] = [19, 11];
    else if (type === 'game') [w, h] = [19, 13];
    else if (type === 'secret') [w, h] = [9, 7];
    else if (type === 'trap') [w, h] = [17, 11];
    else if (type === 'boss') [w, h] = [27, 17];
    else [w, h] = pick(COMBAT_SIZES);
    const room = {
      id: rooms.length,
      type,
      cx: cell.cx,
      cy: cell.cy,
      w,
      h,
      x: cell.cx * CW + Math.floor((CW - w) / 2),
      y: cell.cy * CH + Math.floor((CH - h) / 2),
      doors: [],
      links: [],
      state: type === 'combat' || type === 'boss' || type === 'bonus' ? 'fresh' : 'cleared',
      seen: false,
      visited: false,
      depth: 0,
      props: [],
      lamps: [],
    } as Omit<Room, 'mx' | 'my'> as Room; // mx and my are filled in just below
    room.mx = room.x + (w - 1) / 2;
    room.my = room.y + (h - 1) / 2; // center tile
    cell.room = room;
    rooms.push(room);
    return room;
  };

  path.forEach((cell, i) => addRoom(cell, i === 0 ? 'start' : i === path.length - 1 ? 'boss' : 'combat'));
  const links: [Room, Room][] = [];
  for (let i = 0; i < path.length - 1; i++) links.push([path[i].room!, path[i + 1].room!]);

  // Side rooms hang off the main path (never off the boss room).
  const branch = (type: RoomType, fromList: Room[]) => {
    const order = fromList.slice().sort(() => rng() - 0.5);
    for (const from of order) {
      const opts = DIRS.map(([dx, dy]) => [from.cx + dx, from.cy + dy]).filter(
        ([nx, ny]) => nx >= 0 && ny >= 0 && nx < GW && ny < GH && !cells.has(key(nx, ny)),
      );
      if (!opts.length) continue;
      const [nx, ny] = pick(opts);
      const cell = { cx: nx, cy: ny };
      cells.set(key(nx, ny), cell);
      const r = addRoom(cell, type);
      links.push([from, r]);
      return r;
    }
    return null;
  };
  const trunk = rooms.filter((r) => r.type !== 'boss');
  branch('treasure', trunk);
  branch('shop', trunk.filter((r) => r.type !== 'start').concat(trunk));
  const bonus = branch(
    'bonus',
    trunk.filter((r) => r.type === 'combat'),
  );
  if (!(bonus && branch('treasure', [bonus]))) branch('treasure', trunk); // second chest room, behind the ambush when it fits
  // a room with a game in it: always on the first level, later on two levels out of three
  if (rng() < (floorNum <= 1 ? 1 : 0.65) && !branch('game', trunk))
    branch(
      'game',
      rooms.filter((r) => r.type !== 'boss'), // no space along the main path: behind another side room, then
    );
  // On most levels a small room hides behind a cracked wall. From level 2, some levels have a vault full of beams.
  // Both come last (so they never take a shop's or a chest room's place) and have one door. They hang off a fight
  // room when there is space, else off a quiet side room. Never off the boss room, a game room or each other.
  const fights = trunk.filter((r) => r.type === 'combat');
  const quiet = () => rooms.filter((r) => !['boss', 'game', 'secret', 'trap'].includes(r.type));
  if (rng() < 0.8 && !branch('secret', fights)) branch('secret', quiet());
  if (floorNum >= 2 && rng() < 0.55 && !branch('trap', fights)) branch('trap', quiet());

  // Grid
  const W = GW * CW,
    H = GH * CH;
  const grid = new Uint8Array(W * H);
  const pit = new Uint8Array(W * H); // 1 = a hole in the floor. You fall in unless you roll across.
  const ice = new Uint8Array(W * H); // 1 = a sheet of ice (Cold Storage only). You slide on it.
  const set = (x: number, y: number, v: number) => {
    if (x >= 0 && y >= 0 && x < W && y < H) grid[y * W + x] = v;
  };
  const get = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? grid[y * W + x] : 0);

  // Rooms are not all plain rectangles: some have cut corners, some are a plus, some an L.
  // Tiles left out here turn into ordinary walls further down. The door lanes through the middle always stay open.
  for (const r of rooms) {
    const big = (r.type === 'combat' || r.type === 'bonus' || r.type === 'treasure') && r.w >= 11 && r.h >= 9;
    r.shape = big ? pick(['rect', 'oct', 'plus', 'ell', 'oct', 'rect', 'plus']) : 'rect';
    const bw = Math.max(2, Math.floor(r.w / 4)),
      bh = Math.max(2, Math.floor(r.h / 4));
    const ew = Math.floor(r.w / 2) - 2,
      eh = Math.floor(r.h / 2) - 2,
      ex = rng() < 0.5,
      ey = rng() < 0.5;
    const out = (lx: number, ly: number) => {
      const dx = Math.min(lx, r.w - 1 - lx),
        dy = Math.min(ly, r.h - 1 - ly); // distance to the nearest side
      if (r.shape === 'oct') return dx + dy < 3;
      if (r.shape === 'plus') return dx < bw && dy < bh;
      if (r.shape === 'ell') return (ex ? lx >= r.w - ew : lx < ew) && (ey ? ly >= r.h - eh : ly < eh);
      return false;
    };
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) if (!out(x - r.x, y - r.y)) set(x, y, 1);
  }

  // Corridors are 3 tiles wide. Each room remembers its own doorway tiles.
  for (const [a, b] of links) {
    a.links.push(b.id);
    b.links.push(a.id);
    if (a.cy === b.cy) {
      const [l, r] = a.cx < b.cx ? [a, b] : [b, a];
      const cy = l.my;
      const x0 = l.x + l.w,
        x1 = r.x - 1;
      for (let x = x0; x <= x1; x++) for (let d = -1; d <= 1; d++) set(x, cy + d, 1);
      l.doors.push({ dir: 'e', to: r.id, tiles: [-1, 0, 1].map((d) => ({ x: x0, y: cy + d })) });
      r.doors.push({ dir: 'w', to: l.id, tiles: [-1, 0, 1].map((d) => ({ x: x1, y: cy + d })) });
    } else {
      const [t, bt] = a.cy < b.cy ? [a, b] : [b, a];
      const cx = t.mx;
      const y0 = t.y + t.h,
        y1 = bt.y - 1;
      for (let y = y0; y <= y1; y++) for (let d = -1; d <= 1; d++) set(cx + d, y, 1);
      t.doors.push({ dir: 's', to: bt.id, tiles: [-1, 0, 1].map((d) => ({ x: cx + d, y: y0 })) });
      bt.doors.push({ dir: 'n', to: t.id, tiles: [-1, 0, 1].map((d) => ({ x: cx + d, y: y1 })) });
    }
  }

  // Depth from the start room (used for difficulty).
  const q = [rooms[0]];
  const seenD = new Set([0]);
  while (q.length) {
    const r = q.shift()!;
    for (const id of r.links)
      if (!seenD.has(id)) {
        seenD.add(id);
        rooms[id].depth = r.depth + 1;
        q.push(rooms[id]);
      }
  }

  // Obstacles inside rooms. Pillars become walls; crates and barrels are props.
  const pillar = (x: number, y: number, w: number, h: number) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, 2);
  };
  for (const r of rooms) {
    const { x, y, w, h, mx, my } = r;
    const prop = (kind: string, px: number, py: number) => {
      if (Math.abs(px - mx) <= 1 || Math.abs(py - my) <= 1) return; // keep door lanes clear
      if (get(px, py) !== 1 || pit[py * W + px] || r.props.some((p) => p.x === px && p.y === py)) return;
      if (get(px, py + 1) !== 1) return; // not right above a wall or pillar: it looked like the crate sat on top of it
      if (pit[(py + 1) * W + px] || pit[(py - 1) * W + px] || pit[py * W + px + 1] || pit[py * W + px - 1]) return; // not on the lip of a hole: it looked like it floated
      r.props.push({ kind, x: px, y: py });
    };
    if (r.type === 'combat' || r.type === 'bonus') {
      // shaped rooms need no pillars, but some get scattered holes. About half of the plain rooms get holes too.
      // level 2 (the Smeltery) is full of pools, level 3 (the Assembly Line) is full of belts
      const kind = ['plain', 'lava', 'belts', 'ice', 'core'][(floorNum - 1) % 5];
      const mix =
        kind === 'lava'
          ? [0, 2, 5, 5, 5, 6, 6, 6, 7, 7, 7]
          : kind === 'belts'
            ? [0, 1, 2, 4, 4, 4, 4, 4, 4, 5, 7]
            : [0, 1, 2, 3, 4, 5, 5, 6, 6, 7, 7];
      let t = r.shape !== 'rect' ? (rng() < (kind === 'lava' ? 0.8 : 0.45) ? 7 : 9) : mix[Math.floor(rng() * 11)];
      // no holes early on: level 1 only has them in its last rooms, later levels not in the first rooms
      const early = r.depth < (floorNum === 1 ? 4 : kind === 'lava' ? 2 : 3);
      if (early && t >= 5 && t <= 7) t = r.shape !== 'rect' ? 9 : Math.floor(rng() * 4);
      // layouts 5 to 7 have pits. They stay off the door lanes, the middle and the tiles next to walls.
      const hole = (px: number, py: number, pw: number, ph: number) => {
        for (let j = 0; j < ph; j++)
          for (let i = 0; i < pw; i++) {
            const tx = px + i,
              ty = py + j;
            if (tx < x + 2 || ty < y + 2 || tx > x + w - 3 || ty > y + h - 3) continue;
            if (Math.abs(tx - mx) <= 1 || Math.abs(ty - my) <= 1 || get(tx, ty) !== 1) continue;
            pit[ty * W + tx] = 1;
          }
      };
      if (h >= 9 && w >= 11) {
        if (t === 5) {
          hole(x + 2, my - 4, w - 4, 2);
          hole(x + 2, my + 3, w - 4, 2);
        } // two long gaps: roll across, or go round
        if (t === 6) {
          const a = Math.floor(w / 4);
          hole(mx - a - 1, my - 4, 3, 2);
          hole(mx + a - 1, my - 4, 3, 2);
          hole(mx - a - 1, my + 3, 3, 2);
          hole(mx + a - 1, my + 3, 3, 2);
        }
        if (t === 7)
          for (let i = 0; i < 7; i++)
            hole(x + 2 + Math.floor(rng() * (w - 5)), y + 2 + Math.floor(rng() * (h - 5)), 2, 2);
      }
      // never leave a floor tile that can only be reached by rolling: if the holes cut one off, this room gets none
      {
        const ok = (tx: number, ty: number) =>
          tx >= x && ty >= y && tx < x + w && ty < y + h && get(tx, ty) === 1 && !pit[ty * W + tx];
        const seenP = new Uint8Array(w * h),
          st = [[mx, my]];
        seenP[(my - y) * w + (mx - x)] = 1;
        while (st.length) {
          const [cx, cy] = st.pop()!;
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nx = cx + ox,
              ny = cy + oy;
            if (ok(nx, ny) && !seenP[(ny - y) * w + (nx - x)]) {
              seenP[(ny - y) * w + (nx - x)] = 1;
              st.push([nx, ny]);
            }
          }
        }
        let cut = false;
        for (let ty = y; ty < y + h && !cut; ty++)
          for (let tx = x; tx < x + w; tx++)
            if (ok(tx, ty) && !seenP[(ty - y) * w + (tx - x)]) {
              cut = true;
              break;
            }
        if (cut) for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) pit[ty * W + tx] = 0;
      }
      // Cold Storage: a few round sheets of ice per room. Only the ice is slippery, the bare floor grips.
      if (kind === 'ice') {
        const sheets = 2 + Math.floor(rng() * 3);
        for (let n = 0; n < sheets; n++) {
          const cx = x + 2 + rng() * (w - 4),
            cy = y + 2 + rng() * (h - 4),
            rx = 2 + rng() * 2.5,
            ry = 1.6 + rng() * 1.8;
          for (let ty = y; ty < y + h; ty++)
            for (let tx = x; tx < x + w; tx++)
              if (((tx + 0.5 - cx) / rx) ** 2 + ((ty + 0.5 - cy) / ry) ** 2 <= 1) ice[ty * W + tx] = 1;
        }
      }
      // layout 4 has no pillars: it gets two conveyor belts running opposite ways
      if (t === 4 && h >= 9 && w >= 10)
        r.belts = [
          { x: x + 2, y: my - 3, w: w - 4, h: 2, dx: 1 },
          { x: x + 2, y: my + 2, w: w - 4, h: 2, dx: -1 },
        ];
      const qx = Math.floor(w / 4),
        qy = Math.floor(h / 4);
      if (t === 0) {
        pillar(x + qx, y + qy, 2, 2);
        pillar(x + w - qx - 2, y + qy, 2, 2);
        pillar(x + qx, y + h - qy - 2, 2, 2);
        pillar(x + w - qx - 2, y + h - qy - 2, 2, 2);
      } else if (t === 1) {
        pillar(x + qx - 1, y + 3, 1, h - 6 > 4 ? 3 : 2);
        pillar(x + w - qx, y + h - 6, 1, 3);
        pillar(mx - 3, my - 3, 2, 1);
        pillar(mx + 2, my + 3, 2, 1);
      } else if (t === 2) {
        pillar(mx - 5, my - 3, 3, 1);
        pillar(mx + 3, my - 3, 3, 1);
        pillar(mx - 5, my + 3, 3, 1);
        pillar(mx + 3, my + 3, 3, 1);
      } else if (t === 3) {
        pillar(x + 3, y + 3, 2, 1);
        pillar(x + w - 5, y + 3, 2, 1);
        pillar(x + 3, y + h - 4, 2, 1);
        pillar(x + w - 5, y + h - 4, 2, 1);
      }
      const n = 3 + Math.floor(rng() * 6);
      for (let i = 0; i < n; i++) {
        const px = x + 1 + Math.floor(rng() * (w - 2)),
          py = y + 1 + Math.floor(rng() * (h - 2));
        prop(rng() < 0.22 ? 'barrel' : 'crate', px, py);
        if (rng() < 0.5) prop('crate', px + 1, py);
      }
    } else if (r.type === 'boss') {
      pillar(x + 5, y + 4, 2, 2);
      pillar(x + w - 7, y + 4, 2, 2);
      pillar(x + 5, y + h - 6, 2, 2);
      pillar(x + w - 7, y + h - 6, 2, 2);
    } else if (r.type === 'start' || r.type === 'shop') {
      prop('crate', x + 1, y + 1);
      prop('crate', x + w - 2, y + 1);
      prop(r.type === 'start' ? 'crate' : 'barrel', x + 1, y + h - 2);
      prop('crate', x + w - 2, y + h - 2);
    }
  }

  // Walls: every void cell within 2 tiles of a floor.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (grid[y * W + x] !== 0) continue;
      let near = false;
      for (let j = -2; j <= 2 && !near; j++)
        for (let i = -2; i <= 2; i++) {
          if (get(x + i, y + j) === 1) {
            near = true;
            break;
          }
        }
      if (near) grid[y * W + x] = 2;
    }

  // Lamps on the north wall of each room.
  for (const r of rooms) {
    const step = r.w >= 21 ? 6 : 4;
    for (let x = r.x + 2; x < r.x + r.w - 1; x += step) {
      if (Math.abs(x - r.mx) <= 2 && r.doors.some((d) => d.dir === 'n')) continue;
      if (get(x, r.y - 1) === 2 && get(x, r.y) === 1) r.lamps.push({ x, y: r.y - 1 });
    }
  }

  // ice only lies on open floor: never on a wall, a pillar or a hole
  for (let i = 0; i < W * H; i++) if (ice[i] && (grid[i] !== 1 || pit[i])) ice[i] = 0;
  return { W, H, grid, pit, ice, rooms, CW, CH, GW, GH };
}
