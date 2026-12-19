// 마을 화면 — 주민의 집과 우체통, 길, 공원이 있는 마을 한 곳. 목업 2·3번.
// 화면 배경은 마을마다 조금씩 다르지만(공장, 공사장, 밭 등) 문제의 이름이나 정답은 어디에도 적지 않는다.
import {
  THREE, Stage, PAL, rng, mat, flat, box, cyl, cone, blob, house, apartment, hall, roundTree, pineTree, bush, rock, flower,
  lampPost, bench, trafficLight, mailbox, envelope, pond, person, makeProp, slab, pyramid,
} from './kit.js';

const GY = 0.5; // 땅 윗면
const ROAD_Z = 1.7, ROAD_X = 3.6, ROAD_W = 2.4;

// 주민 네 사람까지: 집 앞 우체통 자리
const SLOTS = [
  { home: [-9.3, -3.7], box: [-7.7, -1.25], color: PAL.teal },
  { home: [-5.6, -3.4], box: [-4.05, -1.05], color: PAL.yellow },
  { home: [-1.2, -3.6], box: [0.55, -1.6], color: PAL.coral },
  { home: [8.6, -4.2], box: [5.9, -1.35], color: PAL.purple },
];

// 켠 사업의 소품이 놓일 자리. 종류에 어울리는 곳(의자는 정류장 옆, 버스와 트럭은 길 위 …)을 먼저 찾고,
// 그 마을 배경에 더 맞는 자리가 있으면 그것을 쓴다. 자리가 다 찼거나 모르는 종류면 앞마당의 빈자리에 놓는다.
const RIVER_Z = 5.6;                 // 강이 있는 마을(환경)의 강 가운데
const P = (x, z, ry = -0.15, s = 1.75) => ({ x, z, ry, s });
const SPOTS = {
  bench: [P(-0.9, -0.3, 0), P(-2.7, -0.35, 0), P(-9.0, -0.3, 0)],      // 정류장 옆, 집 앞 길가
  ramp: [P(-2.6, -0.5, 0)],                                            // 아파트 동쪽 입구
  bus: [P(-1.8, ROAD_Z + 0.55, 0, 1.6)],                               // 정류장으로 들어오는 찻길 (정류장을 가리지 않게 앞 차로)
  truck: [P(8.4, ROAD_Z + 0.55, Math.PI, 1.9)],                        // 건너편 찻길
  hall: [P(-1.4, 5.6)],
  bridge: [P(-8.6, 5.4)],
  sign: [P(-2.7, -0.35, 0), P(1.9, 3.8, 0), P(-9.0, -0.3, 0)],
  net: [P(8.2, -2.2, 0, 2.6)],
  fence: [P(7.0, 4.8, 0)],
  box: [P(6.2, -2.9), P(-0.4, 4.4)],
  shop: [P(-1.4, 5.0)],
  cooler: [P(-3.6, 4.6)],
  table: [P(-1.3, 4.9)],
  lamp: [P(-5.0, 3.8, 0), P(1.7, 3.8, 0)],
  tree: [P(-3.5, 5.2), P(-0.6, 6.4)],
  shelter: [P(-3.6, 3.9, 0)],
  person: [P(-0.4, 4.4, -0.3, 1.6), P(-6.0, -0.3, -0.5, 1.6)],
  clock: [P(1.3, -0.2, 0, 1.5), P(1.9, 3.8, 0, 1.5)],
  calendar: [P(-2.7, -0.35, 0, 1.5), P(1.9, 3.8, 0, 1.5)],
  helmet: [P(6.2, -2.9, -0.15, 1.5)],
  coins: [P(-0.4, 4.4, -0.15, 1.5)],
  sensor: [P(-1.4, 3.6, 0, 1.4)],
};
// 마을을 만든 모둠이 사업마다 고른 자리 (sim.js의 PLACES와 짝)
const PLACE_SPOTS = {
  home: [P(-6.0, -0.3, -0.5, 1.6), P(-2.7, -0.35, 0), P(-9.0, -0.3, 0)],   // 첫 주민의 집 앞부터
  stop: [P(-0.9, -0.3, 0), P(1.3, -0.2, 0), P(1.9, 3.8, 0)],
  road: [P(-1.8, ROAD_Z + 0.55, 0, 1.6), P(8.4, ROAD_Z + 0.55, Math.PI, 1.6), P(-7.5, ROAD_Z - 0.55, 0, 1.6)],
  landmark: [P(8.2, -2.2), P(6.8, -0.3), P(9.8, -0.4)],
  park: [P(-3.5, 4.4), P(-1.3, 4.3), P(-8.2, 7.4), P(-5.0, 7.4)],
  lot: [P(7.0, 4.8, 0), P(6.3, 6.6, 0)],
};
const TOPIC_SPOTS = {
  housing: {
    bench: [P(0.9, ROAD_Z - 1.9, 0, 1.3)],                                // 버스 정류장 지붕 아래
  },
  environment: {
    hall: [P(6.0, 6.9, 0)],                                            // 운동장 옆
    bridge: [P(-3.2, RIVER_Z, Math.PI / 2, 2.2)],                      // 강 위
    sign: [P(-2.7, -0.35, 0), P(6.2, -2.6, 0), P(1.9, 3.8, 0)],        // 주택가, 공장 앞, 길 건너
    sensor: [P(9.3, 3.6, 0, 1.45)],                                    // 운동장과 찻길 사이
  },
  labor: {
    net: [P(8.2, -2.2, 0, 2.6)],                                       // 짓고 있는 건물 바로 앞
    sign: [P(6.8, -0.3, 0)],                                           // 공사장 들머리
    box: [P(9.2, -0.3)],
    fence: [P(7.0, 4.8, 0)],                                           // 길 건너 빈터
    clock: [P(6.8, -0.3, 0, 1.5)],                                     // 공사장 들머리의 작업 시간표
    helmet: [P(9.2, -0.3, -0.15, 1.5)],
  },
  rural: {
    shop: [P(8.0, -1.6, 0, 1.4)],                                      // 가게 앞
    box: [P(6.1, -2.9)],
    cooler: [P(9.3, -0.5)],                                            // 창고 옆
    truck: [P(8.6, ROAD_Z + 0.55, Math.PI, 1.9)],                      // 밭 앞 찻길
    calendar: [P(6.4, -2.3, 0.15, 1.5)],                               // 가게 옆 영업일 표
    coins: [P(8.0, -1.7, -0.15, 1.4)],                                 // 가게 앞
  },
  indifference: {
    hall: [P(10.3, -1.9, -0.1)],                                       // 빈 가게 앞
    table: [P(7.9, -1.6)],
    sign: [P(10.3, -0.4, 0)],
    lamp: [P(9.0, -0.3, 0), P(6.3, -2.8, 0)],
    person: [P(9.1, -0.9, -0.3, 1.6)],                                 // 사랑방 앞
    calendar: [P(10.2, -0.3, 0, 1.4)],                                 // 사랑방 앞 당번표
    clock: [P(6.6, -0.4, 0, 1.5)],
  },
};
const PROP_SLOTS = [[-3.5, 4.5], [-1.3, 4.4], [0.9, 4.5], [-4.6, 6.4], [-2.4, 6.5], [-0.2, 6.5], [6.3, 4.3], [8.2, 4.5]].map(([x, z]) => P(x, z));

export class VillageScene extends Stage {
  constructor(container, { topic, residents, onMailbox }) {
    super(container, { fov: 30 });
    this.topic = topic;
    this.residents = residents.slice(0, 4);
    this.onMailbox = onMailbox;
    this.pickables = [];
    this.mail = {};
    this.figures = {};
    this.props = new Map();
    if (!this.ok) return;
    this.lights({ sun: [-10, 20, 13], size: 22, intensity: 2.2, hemi: 1.6 });
    this._build();
    this.frame = (w, hgt) => this._frame(w, hgt);
    this.resize();
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', (e) => {
      const id = this._residentAt(e);
      dom.style.cursor = id ? 'pointer' : '';
      this.hover = id;
    });
    dom.addEventListener('click', (e) => {
      const id = this._residentAt(e);
      if (id && this.onMailbox) this.onMailbox(id);
    });
    this.tickers.push((dt, t) => this._tick(dt, t));
  }

  _frame(w, hgt) {
    const target = new THREE.Vector3(0, 1.3, -0.3);
    const elev = (33 * Math.PI) / 180;
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const free = Math.max(0.35, 1 - this.padNow.l - this.padNow.r);
    const d = Math.max(14.2 / (half * (w / hgt) * free), 9.0 / half);
    this.camera.position.set(target.x, target.y + d * Math.sin(elev), target.z + d * Math.cos(elev));
    this.camera.lookAt(target);
  }

  _residentAt(e) {
    const hit = this.hit(e.clientX, e.clientY, this.pickables);
    return hit ? hit.object.userData.resident : null;
  }

  _build() {
    const R = rng(7 + (this.topic || '').length * 13);
    const sc = this.scene;

    // 땅
    const soil = slab(27, 18, 1.4, 1.0, PAL.soil);
    soil.position.y = -1.0;
    sc.add(soil);
    const ground = slab(27, 18, 1.4, GY, PAL.grass);
    ground.castShadow = false;
    sc.add(ground);

    // 뒷산
    for (const [x, z, r, c] of [[-2.0, -13.0, 7.8, 0x8fcf7c], [8.6, -13.4, 6.6, 0x9bd686], [-11.6, -12.4, 5.2, 0x9bd686]]) {
      const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), mat(c));
      hill.scale.y = 0.72;
      hill.position.set(x, GY - r * 0.18, z);
      hill.receiveShadow = true;
      sc.add(hill);
      for (let i = 0; i < 4; i++) {
        const a = -Math.PI / 2 + (i - 1.5) * 0.28;
        const t = pineTree(R, 0.9 + R() * 0.4);
        t.position.set(x + (i - 1.5) * r * 0.2, GY - r * 0.18 + r * 0.72 * Math.sqrt(Math.max(0, 1 - Math.pow((i - 1.5) * 0.2, 2) - 0.09)) - 0.15, z + r * 0.3);
        sc.add(t);
      }
    }

    // 길
    const roadY = GY + 0.01;
    sc.add(this._flat(27, ROAD_W, PAL.road, 0, roadY, ROAD_Z));
    sc.add(this._flat(ROAD_W, 18, PAL.road, ROAD_X, roadY + 0.002, 0));
    for (const s of [-1, 1]) {
      sc.add(this._flat(27, 0.55, PAL.sidewalk, 0, roadY + 0.03, ROAD_Z + s * (ROAD_W / 2 + 0.27), 0.06));
      sc.add(this._flat(0.55, 18, PAL.sidewalk, ROAD_X + s * (ROAD_W / 2 + 0.27), roadY + 0.03, 0, 0.06));
    }
    sc.add(this._flat(ROAD_W, ROAD_W + 1.1, PAL.road, ROAD_X, roadY + 0.07, ROAD_Z, 0.02));
    sc.add(this._flat(27, ROAD_W, PAL.road, 0, roadY + 0.071, ROAD_Z, 0.02));
    for (let x = -12.4; x < 13; x += 1.3) {
      if (Math.abs(x - ROAD_X) < 2.4) continue;
      sc.add(this._flat(0.6, 0.08, PAL.roadLine, x, roadY + 0.1, ROAD_Z, 0.01));
    }
    for (let z = -7.6; z < 8.5; z += 1.3) {
      if (Math.abs(z - ROAD_Z) < 2.4) continue;
      sc.add(this._flat(0.08, 0.6, PAL.roadLine, ROAD_X, roadY + 0.1, z, 0.01));
    }
    for (let i = -2; i <= 2; i++) {
      sc.add(this._flat(0.28, 0.75, PAL.roadLine, ROAD_X + i * 0.44, roadY + 0.1, ROAD_Z - 1.75, 0.01));
      sc.add(this._flat(0.28, 0.75, PAL.roadLine, ROAD_X + i * 0.44, roadY + 0.1, ROAD_Z + 1.75, 0.01));
      sc.add(this._flat(0.75, 0.28, PAL.roadLine, ROAD_X - 1.75, roadY + 0.1, ROAD_Z + i * 0.44, 0.01));
      sc.add(this._flat(0.75, 0.28, PAL.roadLine, ROAD_X + 1.75, roadY + 0.1, ROAD_Z + i * 0.44, 0.01));
    }
    for (const [x, z, r] of [[ROAD_X - 1.55, ROAD_Z + 1.55, 0], [ROAD_X + 1.55, ROAD_Z - 1.55, Math.PI], [ROAD_X - 1.55, ROAD_Z - 1.55, Math.PI / 2]]) {
      const tl = trafficLight(1.25);
      tl.position.set(x, GY, z);
      tl.rotation.y = r;
      sc.add(tl);
    }
    for (const [x, z] of [[-10.2, ROAD_Z + 1.55], [-3.4, ROAD_Z + 1.55], [5.6, ROAD_Z + 1.6], [10.6, ROAD_Z - 1.55], [5.5, 5.8]]) {
      const l = lampPost(1.2);
      l.position.set(x, GY, z);
      sc.add(l);
    }

    this._buildings(R);
    this._landmark(R);
    this._park(R);

    // 우체통과 주민
    this.residents.forEach((r, i) => {
      const slot = SLOTS[i];
      const g = new THREE.Group();
      const mb = mailbox(slot.color, 1.5);
      g.add(mb);
      const env = envelope(1.5);
      env.position.set(0, 1.55, 0);
      env.visible = false;
      g.add(env);
      g.position.set(slot.box[0], GY, slot.box[1]);
      g.rotation.y = 0.2;
      sc.add(g);
      const fig = person(r.look, 1.75);
      fig.position.set(slot.box[0] + 0.85, GY, slot.box[1] + 0.25);
      fig.rotation.y = -0.25;
      sc.add(fig);
      for (const o of [g, fig]) {
        o.traverse((m) => { m.userData.resident = r.id; });
        this.pickables.push(o);
      }
      this.mail[r.id] = { group: g, env, base: 1.55, anchor: new THREE.Vector3(slot.box[0] + 0.3, GY + 2.25, slot.box[1]) };
      this.figures[r.id] = { fig, hop: 0 };
    });
  }

  _flat(w, d, color, x, y, z, hgt = 0.02) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), mat(color));
    m.position.set(x, y, z);
    m.receiveShadow = true;
    return m;
  }

  _buildings(R) {
    const sc = this.scene;
    const rural = this.topic === 'rural';
    const add = (m, x, z, ry = 0) => { m.position.set(x, GY, z); m.rotation.y = ry; sc.add(m); return m; };
    if (rural) {
      add(house(PAL.teal, 2.1), SLOTS[0].home[0], SLOTS[0].home[1], 0.1);
      add(house(PAL.yellow, 2.0), SLOTS[1].home[0], SLOTS[1].home[1], -0.08);
    } else {
      add(apartment(6, PAL.teal, 1.2, 1.5, 1.3), SLOTS[0].home[0], SLOTS[0].home[1], 0.06);
      add(apartment(5, PAL.yellow, 1.2, 1.4, 1.25), SLOTS[1].home[0], SLOTS[1].home[1], -0.04);
    }
    add(house(PAL.red, 2.3), SLOTS[2].home[0], SLOTS[2].home[1], -0.12);
    // 집 앞 디딤돌
    for (let i = 0; i < 5; i++) {
      const st = cyl(0.14, 0.14, 0.04, PAL.sidewalk, -0.9 + i * 0.05, GY, -2.2 + i * 0.32, 7);
      sc.add(st);
    }
    for (const [x, z, k] of [[-11.6, -1.4, 'p'], [-7.2, -4.6, 'p'], [-3.3, -1.5, 'p'], [-2.6, -4.8, 'p'], [1.0, -4.2, 'p'], [1.4, -1.3, 'r'], [-6.2, -0.9, 'b'], [-9.3, -0.9, 'b'], [-1.6, -1.1, 'b'], [0.6, -5.4, 'r']]) {
      const m = k === 'p' ? pineTree(R, 1.2 + R() * 0.4) : k === 'r' ? roundTree(R, 1.2) : bush(R, 1.3);
      m.position.set(x, GY, z);
      sc.add(m);
    }
  }

  /** 길 건너 오른쪽 뒤편의 큰 건물 자리 — 마을마다 다르다 */
  _landmark(R) {
    const sc = this.scene;
    const at = (m, x, z, ry = 0) => { m.position.set(x, GY, z); m.rotation.y = ry; sc.add(m); return m; };
    const [hx, hz] = SLOTS[3].home;
    if (this.topic === 'environment') {
      const f = new THREE.Group();
      f.add(box(4.4, 1.6, 2.4, 0xc9d3dc));
      f.add(box(2.2, 0.9, 2.4, 0xb4c1cd, -1.1, 1.6, 0));
      for (let i = 0; i < 2; i++) f.add(pyramid(1.1, 0.5, 2.4, 0x8fa3b5, 0.55 + i * 1.1, 1.6, 0));
      for (const [x, hgt] of [[1.4, 3.6], [0.5, 3.0]]) {
        f.add(cyl(0.2, 0.26, hgt, 0xe5d5c0, x, 0, -0.5, 8));
        f.add(cyl(0.22, 0.22, 0.22, PAL.coral, x, hgt - 0.5, -0.5, 8));
      }
      for (let i = 0; i < 4; i++) f.add(box(0.5, 0.4, 0.04, PAL.window, -1.5 + i * 1.0, 0.7, 1.22));
      at(f, hx, hz - 0.2);
      this.smoke = [];
      for (let i = 0; i < 6; i++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), new THREE.MeshLambertMaterial({ color: 0xeef1f3, flatShading: true, transparent: true, opacity: 0.85 }));
        puff.userData = { x: hx + (i % 2 ? 1.4 : 0.5), z: hz - 0.7, top: i % 2 ? 3.6 : 3.0, phase: i / 6 };
        sc.add(puff);
        this.smoke.push(puff);
      }
      // 운동장
      sc.add(this._flat(4.6, 2.8, 0xf0d9a8, 9.3, GY + 0.02, 5.9, 0.03));
      sc.add(this._flat(4.2, 0.06, PAL.white, 9.3, GY + 0.05, 5.9, 0.01));
      for (const z of [4.7, 7.1]) { const goal = makeProp('fence', R); goal.position.set(9.3, GY, z); goal.scale.set(0.8, 1.2, 1); sc.add(goal); }
      const board = makeProp('sign', R); board.position.set(6.5, GY, 4.4); board.scale.setScalar(1.5); sc.add(board);
      // 강: 길 건너 공원을 가로지른다
      sc.add(this._flat(15.6, 1.15, 0x9ed6e6, -5.7, GY + 0.02, RIVER_Z, 0.03));
      sc.add(this._flat(15.6, 0.16, 0xe9dcc0, -5.7, GY + 0.03, RIVER_Z - 0.65, 0.04));
      sc.add(this._flat(15.6, 0.16, 0xe9dcc0, -5.7, GY + 0.03, RIVER_Z + 0.65, 0.04));
    } else if (this.topic === 'labor') {
      const b = new THREE.Group();
      for (let f = 0; f < 4; f++) {
        b.add(box(3.6, 0.12, 2.2, 0xd9d2c6, 0, 0.9 * f, 0));
        for (const x of [-1.7, -0.57, 0.57, 1.7]) for (const z of [-1.0, 1.0]) b.add(box(0.14, 0.9, 0.14, 0xc8c0b3, x, 0.9 * f, z));
      }
      b.add(box(3.6, 0.9, 0.06, 0xe9a26a, 0, 0.0, 1.12));
      at(b, hx - 0.4, hz + 0.2);
      const crane = new THREE.Group();
      crane.add(box(0.28, 5.6, 0.28, PAL.yellow));
      crane.add(box(4.2, 0.2, 0.22, PAL.yellow, -1.2, 5.4, 0));
      crane.add(box(0.5, 0.4, 0.4, PAL.dark, 0.9, 5.3, 0));
      crane.add(cyl(0.015, 0.015, 1.6, PAL.dark, -2.6, 3.8, 0, 4));
      crane.add(box(0.5, 0.3, 0.3, 0xb9a48a, -2.6, 3.5, 0));
      at(crane, hx + 2.6, hz - 0.5);
      for (const [x, z] of [[6.0, -1.0], [7.2, -0.9], [8.4, -1.0], [9.6, -0.9], [10.8, -1.0]]) { const fz = makeProp('fence', R); fz.position.set(x, GY, z); fz.scale.x = 0.85; sc.add(fz); }
      for (const [x, z] of [[10.9, -2.6], [11.3, -3.5]]) { const cr = makeProp('box', R); cr.position.set(x, GY, z); sc.add(cr); }
    } else if (this.topic === 'rural') {
      const shop = makeProp('shop', R);
      shop.scale.setScalar(2.4);
      at(shop, hx - 0.6, hz + 0.3);
      for (let i = 0; i < 5; i++) {
        this.scene.add(this._flat(4.2, 0.42, 0xb98c5e, 9.3, GY + 0.03, 4.5 + i * 0.62, 0.05));
        for (let j = 0; j < 8; j++) {
          const sprout = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), mat(i % 2 ? 0x7fc46a : 0x9bd686));
          sprout.position.set(7.5 + j * 0.52, GY + 0.14, 4.5 + i * 0.62);
          sprout.castShadow = true;
          this.scene.add(sprout);
        }
      }
      const barn = house(PAL.red, 1.7); at(barn, 10.6, -2.2, 0.3);
    } else if (this.topic === 'indifference') {
      at(house(PAL.blue, 1.9), hx - 1.6, hz + 0.1, 0.05);
      at(house(PAL.purple, 1.9), hx + 0.7, hz - 0.2, -0.08);
      const empty = new THREE.Group();
      empty.add(box(1.9, 1.3, 1.5, 0xddd6cb));
      empty.add(box(2.05, 0.12, 1.65, 0xb9b3aa, 0, 1.3, 0));
      empty.add(box(1.2, 0.9, 0.04, 0xa9a39a, 0, 0, 0.77));
      at(empty, hx + 3.0, hz + 0.4, -0.1);
    } else {
      at(hall(PAL.purple, 1.0), hx, hz);
      // 버스 정류장
      const stop = makeProp('shelter', R);
      stop.scale.setScalar(1.25);
      at(stop, 0.9, ROAD_Z - 1.95, 0);
      const pole = new THREE.Group();
      pole.add(cyl(0.035, 0.035, 1.5, PAL.metal, 0, 0, 0, 6));
      pole.add(cyl(0.22, 0.22, 0.05, PAL.blue, 0, 1.4, 0, 12));
      pole.children[1].rotation.x = Math.PI / 2;
      at(pole, 2.0, ROAD_Z - 1.6);
    }
  }

  _park(R) {
    const sc = this.scene;
    const env = this.topic === 'environment';
    const rural = this.topic === 'rural';
    if (!env && !rural) {
      const p = pond(R, 1.7);
      p.position.set(9.6, GY, 6.1);
      sc.add(p);
    }
    const trees = [[-12, 4.4, 'r'], [-10.4, 5.4, 'r'], [-8.6, 4.2, 'b'], [-7.5, 6.3, 'p'], [-9.4, 7.3, 'p'], [-11.6, 7.2, 'r'], [-6.2, 4.6, 'r'],
      [-5.8, 7.6, 'r'], [-3.3, 7.9, 'p'], [0.9, 7.6, 'r'], [1.6, 6.2, 'b'], [5.9, 7.3, 'p'], [6.4, 3.4, 'r'], [11.8, 3.6, 'p'], [12, -1.0, 'p'], [11.2, 0.2, 'b'], [-12.2, 0.3, 'p']];
    for (const [x, z, k] of trees) {
      if ((env || rural) && x > 5.5 && z > 3.6) continue;
      if (env && x < 2.4 && Math.abs(z - RIVER_Z) < 1.0) continue;   // 강 자리
      if (env && Math.abs(x + 3.2) < 1.3 && z > RIVER_Z) continue;   // 다리 앞을 가리는 나무
      const m = k === 'r' ? roundTree(R, 1.45 + R() * 0.5) : k === 'p' ? pineTree(R, 1.4 + R() * 0.5) : bush(R, 1.5);
      m.position.set(x, GY, z);
      sc.add(m);
    }
    const b1 = bench(1.5); b1.position.set(-6.4, GY, 3.8); sc.add(b1);
    const b2 = bench(1.5); b2.position.set(8.2, GY, 3.5); b2.rotation.y = -0.3; if (!env && !rural) sc.add(b2);
    for (let i = 0; i < 26; i++) {
      const x = (R() - 0.5) * 25, z = 3.4 + R() * 4.6;
      if (Math.abs(x - ROAD_X) < 1.8) continue;
      if (env && x < 2.4 && Math.abs(z - RIVER_Z) < 0.8) continue;
      const f = flower(R);
      f.scale.setScalar(1.6);
      f.position.set(x, GY, z);
      sc.add(f);
    }
  }

  /** 주민 이름표가 뜰 자리 */
  anchor(residentId) {
    return this.mail[residentId] ? this.mail[residentId].anchor : new THREE.Vector3(0, 3, 0);
  }

  /** 우체통 위에 새 편지 봉투를 띄운다 */
  setMail(residentId, on) {
    if (this.mail[residentId]) this.mail[residentId].env.visible = !!on;
  }

  /** 주민 인형을 한 번 폴짝 뛰게 한다 (실행했을 때) */
  hop(residentId) {
    if (this.figures[residentId]) this.figures[residentId].hop = 1;
  }

  /** 켜진 사업의 소품을 마을에 놓는다. 소품마다 이름표가 뜰 자리를 돌려준다. */
  setProps(list) {
    if (!this.ok) return [];
    const keep = new Set(list.map((p) => p.id));
    for (const [id, p] of this.props) {
      if (!keep.has(id)) { this.scene.remove(p.group); this.props.delete(id); }
    }
    const key = (s) => `${s.x},${s.z}`;
    const used = new Set([...this.props.values()].map((p) => key(p.spot)));
    const out = [];
    for (const item of list) {
      let p = this.props.get(item.id);
      if (!p) {
        // 만든 모둠이 고른 자리 → 이 마을 배경에 맞는 자리 → 종류에 어울리는 자리 → 앞마당의 빈자리
        const wish = [...(PLACE_SPOTS[item.place] || []), ...((TOPIC_SPOTS[this.topic] || {})[item.prop] || []), ...(SPOTS[item.prop] || []), ...PROP_SLOTS];
        const spot = wish.find((s) => !used.has(key(s))) || PROP_SLOTS[PROP_SLOTS.length - 1];
        used.add(key(spot));
        const group = makeProp(item.prop, rng(this.props.size + 3));
        group.scale.setScalar(0.01);
        group.position.set(spot.x, GY, spot.z);
        group.rotation.y = spot.ry;
        this.scene.add(group);
        p = { group, spot, grow: 0 };
        this.props.set(item.id, p);
      }
      out.push({ id: item.id, pos: new THREE.Vector3(p.spot.x, GY + 0.75 * p.spot.s + 1.0, p.spot.z) });
    }
    return out;
  }

  _tick(dt, t) {
    for (const [id, m] of Object.entries(this.mail)) {
      if (m.env.visible) {
        m.env.position.y = m.base + Math.sin(t * 2.4 + m.anchor.x) * 0.09;
        m.env.rotation.y = Math.sin(t * 1.3 + m.anchor.x) * 0.4;
      }
      const target = this.hover === id ? 1.12 : 1;
      m.group.scale.setScalar(m.group.scale.x + (target - m.group.scale.x) * Math.min(1, dt * 12));
    }
    for (const f of Object.values(this.figures)) {
      if (f.hop > 0) {
        f.hop = Math.max(0, f.hop - dt * 1.6);
        f.fig.position.y = GY + Math.abs(Math.sin(f.hop * Math.PI * 3)) * 0.45 * f.hop;
      }
    }
    for (const p of this.props.values()) {
      if (p.grow < 1) {
        p.grow = Math.min(1, p.grow + dt * 2.4);
        const k = p.grow;
        const s = p.spot.s * (k < 0.7 ? (k / 0.7) * 1.12 : 1.12 - ((k - 0.7) / 0.3) * 0.12);
        p.group.scale.setScalar(Math.max(0.01, s));
      }
    }
    if (this.smoke) {
      for (const puff of this.smoke) {
        const u = (t * 0.22 + puff.userData.phase) % 1;
        puff.position.set(puff.userData.x + u * 0.9, GY + puff.userData.top + 0.3 + u * 2.2, puff.userData.z);
        puff.scale.setScalar(0.6 + u * 1.3);
        puff.material.opacity = 0.85 * (1 - u);
      }
    }
  }
}
