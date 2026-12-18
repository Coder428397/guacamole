// 섬 화면 — 다섯 마을 자리(A~E)가 놓인 섬. 목업 1번.
import {
  THREE, Stage, PAL, rng, mat, flat, box, cyl, cone, house, apartment, roundTree, pineTree, bush, rock, flower, ribbon, slab, landmass,
} from './kit.js';
import { ZONE_COLOR } from '../ui.js';

// 마을 자리 바닥의 가운데
export const ZONE_POS = {
  A: [-6.6, -4.3], B: [-7.6, 0.7], C: [0.0, 1.4], D: [6.0, -0.9], E: [1.4, -5.1],
};
const ZW = 5.0, ZD = 3.4;

function islandOutline(scale = 1, n = 72) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + 0.06 * Math.sin(2 * a + 0.7) + 0.045 * Math.sin(3 * a + 2.1) + 0.03 * Math.sin(5 * a + 0.3) + 0.02 * Math.sin(7 * a + 1.3);
    pts.push([Math.cos(a) * 15.6 * r * scale + 0.4, Math.sin(a) * 10.4 * r * scale + 0.6]);
  }
  return pts;
}

function insideOutline(x, z, scale) {
  const a = Math.atan2((z - 0.6) / 10.4, (x - 0.4) / 15.6);
  const r = 1 + 0.06 * Math.sin(2 * a + 0.7) + 0.045 * Math.sin(3 * a + 2.1) + 0.03 * Math.sin(5 * a + 0.3) + 0.02 * Math.sin(7 * a + 1.3);
  const ex = (x - 0.4) / (15.6 * r * scale), ez = (z - 0.6) / (10.4 * r * scale);
  return ex * ex + ez * ez < 1;
}

const ROOFS = [PAL.red, PAL.yellow, PAL.blue, PAL.purple, PAL.teal];

// 마을 자리마다 건물 놓는 방식: [종류, x, z, 지붕색 번호, 크기]
const LAYOUT = {
  A: [['h', -1.3, -0.6, 0], ['h', 1.2, -0.7, 1], ['h', -1.4, 0.75, 3], ['h', -0.1, 0.8, 2], ['t', 0.1, -0.7], ['t', 1.5, 0.6], ['t', 0.9, 0.9]],
  B: [['h', -1.5, -0.7, 4], ['h', 0.1, -0.8, 1], ['a', -0.3, 0.35, 1, 4], ['h', -1.6, 0.7, 2], ['t', 1.3, -0.5], ['t', 1.7, -0.2], ['t', 1.4, 0.8], ['t', 1.8, 0.95]],
  C: [['h', -1.4, -0.65, 1], ['h', 0, -0.7, 3], ['h', 1.4, -0.65, 2], ['h', -1.4, 0.75, 0], ['h', 0, 0.8, 4], ['h', 1.4, 0.75, 1]],
  D: [['h', -1.5, -0.6, 3], ['a', 0.1, -0.75, 4, 4], ['h', 1.5, -0.5, 0], ['h', -1.4, 0.75, 4], ['a', 0.2, 0.55, 2, 5], ['t', 1.3, 0.7], ['t', 1.7, 0.95]],
  E: [['h', -1.5, -0.7, 2], ['a', 0.1, -0.2, 0, 5], ['h', 1.5, -0.7, 4], ['h', -1.4, 0.75, 1], ['h', 1.5, 0.75, 2], ['t', -0.5, -0.9]],
};

export class IslandScene extends Stage {
  constructor(container, { onHover, onPick }) {
    super(container, { fov: 30 });
    this.onHover = onHover;
    this.onPick = onPick;
    this.zoneGroups = {};
    this.hovered = null;
    if (!this.ok) return;
    this.lights({ sun: [-12, 22, 12], size: 26, intensity: 2.2, hemi: 1.6 });
    this._build();
    this.frame = (w, hgt) => this._frame(w, hgt);
    this.resize();
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', (e) => this._move(e));
    dom.addEventListener('pointerleave', () => this._setHover(null));
    dom.addEventListener('click', (e) => {
      const z = this._zoneAt(e);
      if (z) this.onPick && this.onPick(z);
      else this.onPick && this.onPick(null);
    });
    this.tickers.push((dt, t) => this._tick(dt, t));
  }

  _frame(w, hgt) {
    const target = new THREE.Vector3(0.5, 0, 1.6);
    const elev = (50 * Math.PI) / 180;
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const needW = 20.5 / (half * (w / hgt));
    const needH = 12.6 / half;
    const d = Math.max(needW, needH);
    this.camera.position.set(target.x, target.y + d * Math.sin(elev), target.z + d * Math.cos(elev));
    this.camera.lookAt(target);
  }

  _build() {
    const R = rng(11);
    const sc = this.scene;

    // 바다
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), flat(PAL.water));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.62;
    sc.add(sea);
    const shallow = landmass(islandOutline(1.17), 0.02, PAL.shallow, 0);
    shallow.material = flat(PAL.shallow);
    shallow.position.y = -0.6;
    sc.add(shallow);
    const foam = landmass(islandOutline(1.085), 0.02, PAL.foam, 0);
    foam.material = flat(PAL.foam, { transparent: true, opacity: 0.55 });
    foam.position.y = -0.58;
    sc.add(foam);

    // 모래와 풀밭
    const sandLow = landmass(islandOutline(1.012), 0.3, PAL.sandDark, 0.12);
    sandLow.position.y = -0.62;
    sc.add(sandLow);
    const sand = landmass(islandOutline(1), 0.42, PAL.sand, 0.2);
    sand.position.y = -0.42;
    sc.add(sand);
    const grass = landmass(islandOutline(0.915), 0.2, PAL.grass, 0.14);
    grass.position.y = 0.02;
    sc.add(grass);
    const GY = 0.34; // 풀밭 윗면 높이

    // 길
    const z = ZONE_POS;
    const paths = [
      [[z.A[0] + 1.2, z.A[1] + 1.4], [-3.4, -1.4], [z.C[0] - 1.2, z.C[1] - 1.3]],
      [[z.B[0] + 1.8, z.B[1] - 1.3], [-4.4, -2.0], [z.A[0] + 0.4, z.A[1] + 1.4]],
      [[z.E[0] - 0.4, z.E[1] + 1.4], [0.9, -2.0], [z.C[0] + 0.5, z.C[1] - 1.4]],
      [[z.D[0] - 1.6, z.D[1] - 1.3], [3.2, -3.2], [z.E[0] + 1.6, z.E[1] + 1.2]],
      [[z.C[0] + 1.8, z.C[1] + 1.3], [4.4, 3.6], [6.6, 6.2], [7.3, 8.9]],
      [[z.D[0] - 0.6, z.D[1] + 1.4], [4.3, 2.0], [4.4, 3.6]],
    ];
    this.pathPts = [];
    for (const p of paths) {
      sc.add(ribbon(p, 0.85, PAL.path, GY + 0.012));
      const curve = new THREE.CatmullRomCurve3(p.map(([x, zz]) => new THREE.Vector3(x, 0, zz)));
      for (let i = 0; i <= 20; i++) this.pathPts.push(curve.getPoint(i / 20));
    }

    // 마을 자리
    for (const key of Object.keys(ZONE_POS)) {
      const g = new THREE.Group();
      const col = ZONE_COLOR[key];
      const edge = slab(ZW + 0.12, ZD + 0.12, 0.42, 0.1, new THREE.Color(col.main).getHex());
      g.add(edge);
      const top = slab(ZW, ZD, 0.38, 0.2, col.hex);
      top.position.y = 0.06;
      g.add(top);
      const Rz = rng(key.charCodeAt(0) * 7);
      for (const [kind, x, zz, c, f] of LAYOUT[key]) {
        let m;
        if (kind === 'h') { m = house(ROOFS[c], 1.05); m.rotation.y = (Rz() - 0.5) * 0.5; }
        else if (kind === 'a') { m = apartment(f, ROOFS[c], 0.7, 1.15, 1.0); m.rotation.y = (Rz() - 0.5) * 0.25; }
        else { m = Rz() > 0.4 ? roundTree(Rz, 0.62) : pineTree(Rz, 0.66); }
        m.position.set(x * 1.1, 0.26, zz * 1.1);
        g.add(m);
      }
      g.position.set(z[key][0], GY, z[key][1]);
      g.userData.zone = key;
      g.userData.baseY = GY;
      g.traverse((o) => { o.userData.zone = key; });
      sc.add(g);
      this.zoneGroups[key] = g;
    }

    // 나무 · 덤불 · 꽃
    const free = (x, zz, pad) => {
      if (!insideOutline(x, zz, 0.86)) return false;
      for (const k of Object.keys(z)) if (Math.abs(x - z[k][0]) < ZW / 2 + pad && Math.abs(zz - z[k][1]) < ZD / 2 + pad) return false;
      for (const p of this.pathPts) if (Math.hypot(p.x - x, p.z - zz) < 0.85) return false;
      if (Math.hypot(x - 11.3, zz + 3.9) < 1.7) return false;
      return true;
    };
    let placed = 0;
    for (let i = 0; i < 900 && placed < 78; i++) {
      const x = (R() - 0.5) * 30 + 0.4, zz = (R() - 0.5) * 20 + 0.6;
      if (!free(x, zz, 0.45)) continue;
      const k = R();
      const m = k < 0.42 ? roundTree(R, 0.75 + R() * 0.5) : k < 0.74 ? pineTree(R, 0.8 + R() * 0.5) : bush(R, 0.9 + R() * 0.5);
      m.position.set(x, GY, zz);
      sc.add(m);
      placed++;
    }
    for (let i = 0; i < 400 && placed < 78 + 34; i++) {
      const x = (R() - 0.5) * 30, zz = (R() - 0.5) * 20;
      if (!free(x, zz, 0.2)) continue;
      const f = flower(R);
      f.position.set(x, GY, zz);
      sc.add(f);
      placed++;
    }
    // 바닷가 돌
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2;
      const o = islandOutline(0.975, 72)[Math.floor((a / (Math.PI * 2)) * 72) % 72];
      const st = rock(R, 1.1 + R() * 0.9);
      st.position.set(o[0], 0.0, o[1]);
      sc.add(st);
    }

    // 등대
    const lh = new THREE.Group();
    lh.add(cyl(1.15, 1.3, 0.3, PAL.sand, 0, 0, 0, 12));
    const bands = [PAL.coral, PAL.white, PAL.coral, PAL.white];
    let y = 0.3, rr = 0.66;
    for (const c of bands) { lh.add(cyl(rr - 0.07, rr, 0.72, c, 0, y, 0, 10)); y += 0.72; rr -= 0.07; }
    lh.add(cyl(0.5, 0.5, 0.1, PAL.white, 0, y, 0, 10));
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.36, 10), flat(0xffe37a));
    glow.position.y = y + 0.28;
    lh.add(glow);
    lh.add(cone(0.56, 0.5, PAL.coral, 0, y + 0.46, 0, 8));
    lh.position.set(11.3, GY, -3.9);
    sc.add(lh);

    // 선착장과 배
    const dock = new THREE.Group();
    for (let i = 0; i < 9; i++) dock.add(box(1.5, 0.1, 0.36, i % 2 ? PAL.wood : 0xd29a68, 0, 0, i * 0.4));
    for (const [x, zz] of [[-0.65, 0.2], [0.65, 0.2], [-0.65, 3.2], [0.65, 3.2]]) dock.add(cyl(0.08, 0.08, 0.7, PAL.woodDark, x, -0.6, zz, 6));
    dock.position.set(7.5, 0.02, 9.1);
    dock.rotation.y = -0.05;
    sc.add(dock);
    this.dockTip = new THREE.Vector3(7.6, 0.3, 11.4);

    const boat = new THREE.Group();
    boat.add(box(1.9, 0.26, 0.86, PAL.coral, 0, 0, 0));
    boat.add(box(1.7, 0.1, 0.7, PAL.white, 0, 0.26, 0));
    boat.add(cyl(0.03, 0.03, 1.0, PAL.woodDark, 0.2, 0.3, 0, 5));
    const sail = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.24, 0.45, 0, 0.24, 1.25, 0, -0.5, 0.45, 0], 3)), mat(0xd8cdb0, { side: THREE.DoubleSide }));
    sail.geometry.computeVertexNormals();
    boat.add(sail);
    boat.position.set(10.2, -0.5, 10.6);
    boat.rotation.y = 0.5;
    sc.add(boat);
    this.boat = boat;
  }

  /** 마을 이름표가 뜰 자리 */
  labelPos(zone) {
    const [x, z] = ZONE_POS[zone];
    return new THREE.Vector3(x, 1.9, z - 1.45);
  }

  cardPos(zone) {
    const [x, z] = ZONE_POS[zone];
    return new THREE.Vector3(x + ZW / 2 + 0.2, 0.4, z + 0.9);
  }

  _zoneAt(e) {
    const hit = this.hit(e.clientX, e.clientY, Object.values(this.zoneGroups));
    return hit ? hit.object.userData.zone : null;
  }

  _move(e) {
    this._setHover(this._zoneAt(e));
  }

  _setHover(zone) {
    if (zone === this.hovered) return;
    this.hovered = zone;
    this.renderer.domElement.style.cursor = zone ? 'pointer' : '';
    if (this.onHover) this.onHover(zone);
  }

  /** 밖에서(이름표에 마우스를 올렸을 때) 들뜬 마을 자리를 정한다 */
  lift(zone) {
    this.lifted = zone;
  }

  _tick(dt, t) {
    for (const [key, g] of Object.entries(this.zoneGroups)) {
      const up = key === this.hovered || key === this.lifted ? 0.26 : 0;
      g.position.y += (g.userData.baseY + up - g.position.y) * Math.min(1, dt * 10);
    }
    if (this.boat) {
      this.boat.position.y = -0.5 + Math.sin(t * 1.4) * 0.035;
      this.boat.rotation.z = Math.sin(t * 1.1) * 0.035;
    }
  }
}
