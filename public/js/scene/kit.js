// 로우폴리 장면을 만드는 부품 상자. 섬 화면과 마을 화면이 함께 쓴다.
import * as THREE from 'three';

export const PAL = {
  water: 0x7fc9d6, shallow: 0xa6dde0, foam: 0xc4ebe8,
  sand: 0xf8e4b6, sandDark: 0xdcbb8c, grass: 0xaddc82, grassDark: 0x93cf75, soil: 0xc59a6d, soilDark: 0xa87c53,
  path: 0xf3d8a2, road: 0x9599ab, roadLine: 0xfdfbf3, sidewalk: 0xf3e4c8,
  wall: 0xf5e6c8, wallB: 0xe9d6b2, trim: 0xfffaf0, window: 0x9dd0dc, door: 0xa8744e,
  red: 0xee8275, yellow: 0xf5ba4c, blue: 0x7bb4df, purple: 0xa58bd3, teal: 0x74c3aa, coral: 0xf2907f,
  trunk: 0xa8744e, leaf: 0x84c86e, leaf2: 0x6fbb68, leaf3: 0x97d27c, pine: 0x5fb089, pine2: 0x51a37e,
  rock: 0xd9cdbb, rockDark: 0xc7b9a4, white: 0xfffdf6, dark: 0x4a4f5c, metal: 0x6d7280, lamp: 0xfff3b8,
  wood: 0xc98f5d, woodDark: 0xb07a4b, pond: 0x9fd6e4, skin: 0xf6cfa8, hair: 0x5b4636, gray: 0xb9b3aa,
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mats = new Map();
export function mat(color, extra) {
  const key = color + (extra ? JSON.stringify(extra) : '');
  if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial({ color, flatShading: true, ...(extra || {}) }));
  return mats.get(key);
}
export function flat(color, extra) {
  const key = 'b' + color + (extra ? JSON.stringify(extra) : '');
  if (!mats.has(key)) mats.set(key, new THREE.MeshBasicMaterial({ color, ...(extra || {}) }));
  return mats.get(key);
}

function shade(m, cast = true, receive = true) {
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

/** 바닥(y)에 세우는 상자 */
export function box(w, hgt, d, color, x = 0, y = 0, z = 0) {
  const m = shade(new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), mat(color)));
  m.position.set(x, y + hgt / 2, z);
  return m;
}
export function cyl(rTop, rBot, hgt, color, x = 0, y = 0, z = 0, seg = 8) {
  const m = shade(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, hgt, seg), mat(color)));
  m.position.set(x, y + hgt / 2, z);
  return m;
}
export function cone(r, hgt, color, x = 0, y = 0, z = 0, seg = 6) {
  const m = shade(new THREE.Mesh(new THREE.ConeGeometry(r, hgt, seg), mat(color)));
  m.position.set(x, y + hgt / 2, z);
  return m;
}

/** 바닥이 w×d인 사각뿔 (지붕) */
export function pyramid(w, hgt, d, color, x = 0, y = 0, z = 0) {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
  geo.rotateY(Math.PI / 4);
  const m = shade(new THREE.Mesh(geo, mat(color)));
  m.scale.set(w, hgt, d);
  m.position.set(x, y + hgt / 2, z);
  return m;
}

/** 꼭짓점을 조금씩 흔들어 손으로 깎은 듯한 덩어리를 만든다 (같은 자리의 꼭짓점은 같이 움직인다) */
function lumpy(geo, amount, rand) {
  const pos = geo.attributes.position;
  const moved = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!moved.has(key)) moved.set(key, [(rand() - 0.5) * amount, (rand() - 0.5) * amount, (rand() - 0.5) * amount]);
    const d = moved.get(key);
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

export function blob(r, color, rand, detail = 1, amount = 0.22) {
  return shade(new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(r, detail), r * amount, rand), mat(color)));
}

export function roundTree(rand, s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.07 * s, 0.11 * s, 0.55 * s, PAL.trunk, 0, 0, 0, 6));
  const crown = blob(0.52 * s, [PAL.leaf, PAL.leaf2, PAL.leaf3][Math.floor(rand() * 3)], rand, 1, 0.2);
  crown.position.y = 0.95 * s;
  crown.scale.y = 1.05;
  g.add(crown);
  g.rotation.y = rand() * Math.PI;
  return g;
}

export function pineTree(rand, s = 1) {
  const g = new THREE.Group();
  const c = rand() > 0.5 ? PAL.pine : PAL.pine2;
  g.add(cyl(0.06 * s, 0.09 * s, 0.3 * s, PAL.trunk, 0, 0, 0, 6));
  g.add(cone(0.48 * s, 0.62 * s, c, 0, 0.22 * s, 0, 6));
  g.add(cone(0.37 * s, 0.56 * s, c, 0, 0.6 * s, 0, 6));
  g.add(cone(0.25 * s, 0.5 * s, c, 0, 0.98 * s, 0, 6));
  g.rotation.y = rand() * Math.PI;
  return g;
}

export function bush(rand, s = 1) {
  const b = blob(0.34 * s, rand() > 0.5 ? PAL.leaf2 : PAL.grassDark, rand, 1, 0.2);
  b.scale.set(1.25, 0.6, 1.05);
  b.position.y = 0.16 * s;
  return b;
}

export function rock(rand, s = 1) {
  const r = blob(0.2 * s, rand() > 0.5 ? PAL.rock : PAL.rockDark, rand, 0, 0.35);
  r.scale.y = 0.7;
  r.position.y = 0.08 * s;
  r.rotation.y = rand() * 3;
  return r;
}

export function flower(rand) {
  const g = new THREE.Group();
  g.add(cyl(0.012, 0.012, 0.16, PAL.leaf2, 0, 0, 0, 4));
  const c = [PAL.coral, PAL.yellow, PAL.purple, PAL.white][Math.floor(rand() * 4)];
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), mat(c));
  head.position.y = 0.19;
  g.add(head);
  return g;
}

/** 뾰족지붕 집 */
export function house(roof = PAL.red, s = 1) {
  const g = new THREE.Group();
  g.add(box(0.9 * s, 0.6 * s, 0.8 * s, PAL.wall));
  g.add(pyramid(1.1 * s, 0.56 * s, 1.0 * s, roof, 0, 0.6 * s, 0));
  g.add(box(0.17 * s, 0.3 * s, 0.03 * s, PAL.door, 0.12 * s, 0, 0.41 * s));
  g.add(box(0.2 * s, 0.17 * s, 0.03 * s, PAL.window, -0.2 * s, 0.26 * s, 0.41 * s));
  g.add(box(0.11 * s, 0.24 * s, 0.11 * s, PAL.coral, 0.2 * s, 0.82 * s, -0.08 * s));
  return g;
}

/** 아파트: floors층, 지붕 색 */
export function apartment(floors = 5, roof = PAL.teal, s = 1, w = 1.25, d = 1.05) {
  const g = new THREE.Group();
  const fh = 0.46 * s;
  const H = floors * fh;
  w *= s; d *= s;
  g.add(box(w, H, d, PAL.wall));
  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    if (f > 0) g.add(box(w + 0.05 * s, 0.035 * s, d + 0.05 * s, PAL.trim, 0, y - 0.017 * s, 0));
    if (f === 0) continue;
    for (let i = -1; i <= 1; i++) {
      g.add(box(0.2 * s, 0.22 * s, 0.03 * s, PAL.window, i * 0.36 * s, y + 0.12 * s, d / 2 + 0.005));
    }
    for (let i = -1; i <= 1; i += 2) {
      const wnd = box(0.03 * s, 0.22 * s, 0.2 * s, PAL.window, w / 2 + 0.005, y + 0.12 * s, i * 0.24 * s);
      g.add(wnd);
    }
  }
  g.add(box(w + 0.16 * s, 0.13 * s, d + 0.16 * s, roof, 0, H, 0));
  g.add(box(0.3 * s, 0.2 * s, 0.26 * s, PAL.wallB, -0.15 * s, H + 0.13 * s, 0));
  g.add(box(0.36 * s, 0.34 * s, 0.03 * s, PAL.window, 0, 0, d / 2 + 0.005));
  g.add(box(0.5 * s, 0.06 * s, 0.24 * s, roof, 0, 0.38 * s, d / 2 + 0.1 * s));
  return g;
}

/** 넓은 2층 건물(회관 · 학교) */
export function hall(roof = PAL.purple, s = 1) {
  const g = new THREE.Group();
  const w = 4.6 * s, d = 2.4 * s, hgt = 1.9 * s;
  g.add(box(w, hgt, d, 0xe9cfa8));
  g.add(box(w + 0.1 * s, 0.07 * s, d + 0.1 * s, PAL.trim, 0, 0.92 * s, 0));
  g.add(box(w + 0.3 * s, 0.14 * s, d + 0.3 * s, roof, 0, hgt, 0));
  g.add(pyramid(w + 0.1 * s, 0.85 * s, d + 0.1 * s, roof, 0, hgt + 0.14 * s, 0));
  for (let i = 0; i < 4; i++) {
    const x = (-1.5 + i) * 1.0 * s + (i > 1 ? 0.2 * s : -0.2 * s);
    for (const y of [0.25 * s, 1.15 * s]) {
      if (y < 0.5 * s && (i === 1 || i === 2)) continue;
      g.add(box(0.44 * s, 0.56 * s, 0.04 * s, PAL.window, x, y, d / 2 + 0.01));
      g.add(box(0.05 * s, 0.56 * s, 0.05 * s, PAL.trim, x, y, d / 2 + 0.02));
    }
  }
  g.add(box(0.7 * s, 0.95 * s, 0.05 * s, PAL.door, 0, 0, d / 2 + 0.01));
  g.add(box(1.3 * s, 0.1 * s, 0.5 * s, PAL.sidewalk, 0, 0, d / 2 + 0.25 * s));
  const clock = cyl(0.2 * s, 0.2 * s, 0.05 * s, PAL.trim, 0, hgt + 0.3 * s, d * 0.36, 12);
  clock.rotation.x = Math.PI / 2 - 0.5;
  g.add(clock);
  return g;
}

export function lampPost(s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.03 * s, 0.04 * s, 1.5 * s, PAL.dark, 0, 0, 0, 6));
  const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11 * s, 1), flat(PAL.lamp));
  bulb.position.y = 1.56 * s;
  g.add(bulb);
  return g;
}

export function bench(s = 1) {
  const g = new THREE.Group();
  g.add(box(0.9 * s, 0.06 * s, 0.26 * s, PAL.wood, 0, 0.22 * s, 0));
  g.add(box(0.9 * s, 0.24 * s, 0.05 * s, PAL.wood, 0, 0.3 * s, -0.13 * s));
  g.add(box(0.06 * s, 0.22 * s, 0.24 * s, PAL.woodDark, -0.36 * s, 0, 0));
  g.add(box(0.06 * s, 0.22 * s, 0.24 * s, PAL.woodDark, 0.36 * s, 0, 0));
  return g;
}

export function trafficLight(s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.03 * s, 0.03 * s, 1.3 * s, PAL.dark, 0, 0, 0, 6));
  g.add(box(0.16 * s, 0.4 * s, 0.14 * s, PAL.dark, 0, 1.2 * s, 0));
  for (const [y, c] of [[1.47, 0x5a6070], [1.35, 0x5a6070], [1.24, 0x5fe0a0]]) {
    const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045 * s, 1), flat(c));
    l.position.set(0, y * s, 0.08 * s);
    g.add(l);
  }
  return g;
}

export function mailbox(color = PAL.coral, s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.035 * s, 0.035 * s, 0.62 * s, PAL.trunk, 0, 0, 0, 6));
  g.add(box(0.34 * s, 0.24 * s, 0.24 * s, color, 0, 0.6 * s, 0));
  g.add(box(0.2 * s, 0.03 * s, 0.02 * s, PAL.dark, 0, 0.72 * s, 0.125 * s));
  g.add(box(0.03 * s, 0.16 * s, 0.03 * s, PAL.trunk, 0.2 * s, 0.7 * s, 0));
  g.add(box(0.1 * s, 0.07 * s, 0.02 * s, PAL.yellow, 0.24 * s, 0.82 * s, 0));
  return g;
}

/** 떠 있는 편지 봉투 (새 편지 표시) */
export function envelope(s = 1) {
  const g = new THREE.Group();
  g.add(box(0.3 * s, 0.2 * s, 0.03 * s, PAL.white));
  const dot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035 * s, 0), flat(0xee8275));
  dot.position.set(0, 0.1 * s, 0.03 * s);
  g.add(dot);
  g.rotation.z = 0.25;
  return g;
}

export function pond(rand, r = 1.5) {
  const g = new THREE.Group();
  const water = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 22), mat(PAL.pond));
  water.scale.z = 0.62;
  water.position.y = 0.02;
  water.receiveShadow = true;
  g.add(water);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rand() * 0.25;
    const st = rock(rand, 0.6 + rand() * 0.3);
    st.position.x = Math.cos(a) * (r + 0.08);
    st.position.z = Math.sin(a) * (r * 0.62 + 0.08);
    g.add(st);
  }
  return g;
}

/** 주민 인형. look: wheelchair | elder | parent | worker | shopkeeper | office */
export function person(look = '', s = 1) {
  const g = new THREE.Group();
  const shirt = { wheelchair: 0x7bb4df, elder: 0xb7a4d8, parent: 0xf2907f, worker: 0xf5ba4c, shopkeeper: 0x74c3aa, office: 0x6d7c99 }[look] || 0x8fc6e8;
  const hair = look === 'elder' ? 0xdad5cd : PAL.hair;
  const body = (seated) => {
    const p = new THREE.Group();
    p.add(cyl(0.1 * s, 0.13 * s, (seated ? 0.26 : 0.36) * s, shirt, 0, 0, 0, 8));
    const head = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.115 * s, 1), mat(PAL.skin)));
    head.position.y = (seated ? 0.38 : 0.48) * s;
    p.add(head);
    const cap = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.12 * s, 1, 0, Math.PI * 2), mat(hair)));
    cap.scale.set(1, 0.62, 1);
    cap.position.y = (seated ? 0.44 : 0.54) * s;
    p.add(cap);
    return p;
  };
  if (look === 'wheelchair') {
    const b = body(true);
    b.position.y = 0.2 * s;
    g.add(b);
    g.add(box(0.3 * s, 0.05 * s, 0.26 * s, PAL.dark, 0, 0.17 * s, 0.02 * s));
    g.add(box(0.3 * s, 0.26 * s, 0.04 * s, PAL.dark, 0, 0.2 * s, -0.12 * s));
    for (const x of [-0.17, 0.17]) {
      const wheel = shade(new THREE.Mesh(new THREE.TorusGeometry(0.15 * s, 0.028 * s, 6, 14), mat(PAL.metal)));
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(x * s, 0.17 * s, -0.02 * s);
      g.add(wheel);
    }
    g.add(box(0.2 * s, 0.05 * s, 0.14 * s, shirt, 0, 0.2 * s, 0.14 * s));
  } else {
    g.add(cyl(0.11 * s, 0.11 * s, 0.14 * s, PAL.dark, 0, 0, 0, 8));
    const b = body(false);
    b.position.y = 0.12 * s;
    g.add(b);
    if (look === 'elder') g.add(cyl(0.015 * s, 0.015 * s, 0.4 * s, PAL.woodDark, 0.17 * s, 0, 0.06 * s, 5));
    if (look === 'worker') {
      const helmet = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.13 * s, 1), mat(0xf7d038)));
      helmet.scale.y = 0.6;
      helmet.position.y = 0.69 * s;
      g.add(helmet);
    }
    if (look === 'shopkeeper') g.add(box(0.17 * s, 0.24 * s, 0.03 * s, PAL.white, 0, 0.14 * s, 0.11 * s));
    if (look === 'parent') {
      const kid = new THREE.Group();
      kid.add(cyl(0.07 * s, 0.09 * s, 0.24 * s, 0xf5ba4c, 0, 0, 0, 8));
      const kh = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.09 * s, 1), mat(PAL.skin)));
      kh.position.y = 0.32 * s;
      kid.add(kh);
      const ball = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.07 * s, 1), mat(PAL.white)));
      ball.position.set(0.14 * s, 0.07 * s, 0.08 * s);
      kid.add(ball);
      kid.position.set(0.26 * s, 0, 0.05 * s);
      g.add(kid);
    }
  }
  return g;
}

/** 사업을 켜면 마을에 놓이는 소품 */
export function makeProp(type, rand) {
  const g = new THREE.Group();
  switch (type) {
    case 'bench': g.add(bench(1.1)); break;
    case 'ramp': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.7, 0); shape.lineTo(0.7, 0); shape.lineTo(0.7, 0.42); shape.closePath();
      const wedge = shade(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }), mat(PAL.sidewalk)));
      wedge.position.z = -0.25;
      g.add(wedge);
      g.add(box(0.05, 0.3, 0.05, PAL.metal, -0.6, 0.02, 0.27));
      g.add(box(0.05, 0.3, 0.05, PAL.metal, 0.62, 0.44, 0.27));
      const rail = box(1.36, 0.04, 0.04, PAL.metal, 0, 0.5, 0.27);
      rail.rotation.z = Math.atan2(0.42, 1.4);
      g.add(rail);
      break;
    }
    case 'bus': {
      g.add(box(1.5, 0.62, 0.62, PAL.teal, 0, 0.14, 0));
      g.add(box(1.3, 0.24, 0.64, PAL.window, 0, 0.44, 0));
      g.add(box(1.52, 0.06, 0.64, PAL.trim, 0, 0.72, 0));
      for (const x of [-0.45, 0.45]) for (const z of [-0.3, 0.3]) {
        const wheel = cyl(0.13, 0.13, 0.08, PAL.dark, x, 0, z, 10);
        wheel.rotation.x = Math.PI / 2; wheel.position.y = 0.13;
        g.add(wheel);
      }
      break;
    }
    case 'hall': {
      g.add(box(1.3, 0.75, 0.95, PAL.wall));
      g.add(box(1.45, 0.1, 1.1, PAL.purple, 0, 0.75, 0));
      g.add(box(0.3, 0.45, 0.03, PAL.door, 0, 0, 0.48));
      g.add(box(0.24, 0.2, 0.03, PAL.window, -0.4, 0.34, 0.48));
      g.add(box(0.24, 0.2, 0.03, PAL.window, 0.4, 0.34, 0.48));
      break;
    }
    case 'bridge': {
      for (let i = -3; i <= 3; i++) g.add(box(0.2, 0.06, 0.6, PAL.wood, i * 0.22, 0.28 - Math.abs(i) * 0.05, 0));
      for (const z of [-0.3, 0.3]) g.add(box(1.5, 0.05, 0.04, PAL.woodDark, 0, 0.5, z));
      for (const x of [-0.7, 0.7]) for (const z of [-0.3, 0.3]) g.add(box(0.06, 0.52, 0.06, PAL.woodDark, x, 0, z));
      break;
    }
    case 'sign': {
      g.add(cyl(0.035, 0.035, 0.9, PAL.metal, 0, 0, 0, 6));
      g.add(box(0.72, 0.42, 0.06, PAL.dark, 0, 0.78, 0));
      g.add(box(0.6, 0.3, 0.02, 0x8fe0b8, 0, 0.84, 0.04));
      break;
    }
    case 'net': {
      for (const x of [-0.6, 0.6]) for (const z of [-0.35, 0.35]) g.add(cyl(0.025, 0.025, 0.95, PAL.metal, x, 0, z, 5));
      const net = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, 0.8), mat(0x74c3aa, { transparent: true, opacity: 0.7 }));
      net.position.y = 0.95; net.rotation.z = 0.08;
      g.add(net);
      break;
    }
    case 'fence': {
      for (let i = -2; i <= 2; i++) g.add(box(0.06, 0.4, 0.06, PAL.yellow, i * 0.32, 0, 0));
      g.add(box(1.4, 0.06, 0.04, PAL.dark, 0, 0.3, 0));
      g.add(box(1.4, 0.06, 0.04, PAL.dark, 0, 0.14, 0));
      break;
    }
    case 'shop': {
      g.add(box(1.1, 0.6, 0.7, PAL.wall));
      g.add(box(1.2, 0.08, 0.5, PAL.red, 0, 0.6, 0.3));
      g.add(box(1.2, 0.08, 0.5, PAL.trim, 0, 0.66, -0.1));
      g.add(box(0.9, 0.2, 0.12, PAL.wood, 0, 0.1, 0.42));
      break;
    }
    case 'cooler': {
      g.add(box(0.8, 0.7, 0.55, PAL.white));
      g.add(box(0.82, 0.1, 0.57, PAL.blue, 0, 0.7, 0));
      g.add(box(0.05, 0.3, 0.03, PAL.metal, 0.25, 0.25, 0.29));
      break;
    }
    case 'truck': {
      g.add(box(0.5, 0.5, 0.6, PAL.blue, 0.5, 0.14, 0));
      g.add(box(0.3, 0.2, 0.62, PAL.window, 0.55, 0.4, 0));
      g.add(box(0.9, 0.3, 0.6, PAL.wood, -0.25, 0.14, 0));
      for (const x of [-0.45, 0.5]) for (const z of [-0.3, 0.3]) {
        const wheel = cyl(0.12, 0.12, 0.08, PAL.dark, x, 0, z, 10);
        wheel.rotation.x = Math.PI / 2; wheel.position.y = 0.12;
        g.add(wheel);
      }
      break;
    }
    case 'table': {
      g.add(cyl(0.5, 0.5, 0.06, PAL.wood, 0, 0.36, 0, 10));
      g.add(cyl(0.05, 0.07, 0.36, PAL.woodDark, 0, 0, 0, 6));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.6;
        g.add(cyl(0.11, 0.11, 0.2, [PAL.coral, PAL.teal, PAL.yellow, PAL.purple][i], Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68, 8));
      }
      break;
    }
    case 'lamp': g.add(lampPost(1.05)); break;
    case 'person': {   // 관리인, 찾아온 이웃처럼 '사람'이 더해지는 사업
      g.add(person('', 0.95));
      g.add(cyl(0.125, 0.14, 0.14, PAL.teal, 0, 0.2, 0, 8));   // 조끼
      break;
    }
    case 'clock': {    // 시각이나 시간표를 바꾸는 사업
      g.add(cyl(0.04, 0.055, 0.72, PAL.dark, 0, 0, 0, 6));
      const rim = cyl(0.34, 0.34, 0.07, PAL.dark, 0, 0, 0, 18);
      rim.rotation.x = Math.PI / 2; rim.position.set(0, 0.98, -0.035);
      g.add(rim);
      const face = cyl(0.28, 0.28, 0.09, PAL.white, 0, 0, 0, 18);
      face.rotation.x = Math.PI / 2; face.position.set(0, 0.98, -0.035);
      g.add(face);
      g.add(box(0.035, 0.2, 0.02, PAL.dark, 0, 0.98, 0.02));
      g.add(box(0.15, 0.035, 0.02, PAL.coral, 0.075, 0.965, 0.02));
      break;
    }
    case 'calendar': { // 요일을 정하거나 당번을 나누는 사업
      for (const x of [-0.3, 0.3]) g.add(box(0.05, 0.5, 0.05, PAL.woodDark, x, 0, 0));
      g.add(box(0.82, 0.62, 0.06, PAL.white, 0, 0.42, 0));
      g.add(box(0.82, 0.14, 0.08, PAL.coral, 0, 0.9, 0));
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        const on = (r === 0 && c !== 1) || (r === 1 && c === 1);
        g.add(box(0.2, 0.16, 0.02, on ? PAL.teal : 0xe4ddd0, -0.25 + c * 0.25, 0.68 - r * 0.2, 0.035));
      }
      break;
    }
    case 'helmet': {   // 안전모 같은 보호구를 나눠 주는 사업
      g.add(box(0.8, 0.3, 0.5, PAL.wood));
      g.add(box(0.84, 0.05, 0.54, PAL.woodDark, 0, 0.3, 0));
      for (const [x, y, z] of [[-0.22, 0.35, 0.04], [0.22, 0.35, 0.04], [0, 0.5, -0.02]]) {
        const hm = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), mat(0xf7d038)));
        hm.scale.y = 0.62;
        hm.position.set(x, y + 0.06, z);
        g.add(hm);
        g.add(box(0.3, 0.03, 0.12, 0xf7d038, x, y, z + 0.14));
      }
      break;
    }
    case 'coins': {    // 돈이나 도토리로 돕는 사업
      const sack = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mat(0xdcbb8c)));
      sack.scale.y = 0.9;
      sack.position.set(-0.18, 0.27, 0);
      g.add(sack);
      g.add(cyl(0.07, 0.13, 0.12, PAL.woodDark, -0.18, 0.5, 0, 8));
      for (let i = 0; i < 4; i++) g.add(cyl(0.15, 0.15, 0.05, i % 2 ? 0xf7d038 : PAL.yellow, 0.34, i * 0.055, 0.12, 12));
      for (let i = 0; i < 2; i++) g.add(cyl(0.15, 0.15, 0.05, i % 2 ? 0xf7d038 : PAL.yellow, 0.42, i * 0.055, -0.22, 12));
      break;
    }
    case 'sensor': {   // 측정하는 곳을 늘리는 사업 (두 곳이 더해진다)
      for (const x of [-0.75, 0.75]) {
        g.add(cyl(0.03, 0.04, 0.8, PAL.metal, x, 0, 0, 6));
        g.add(box(0.26, 0.3, 0.22, PAL.white, x, 0.78, 0));
        g.add(box(0.28, 0.03, 0.24, PAL.gray, x, 0.86, 0));
        g.add(box(0.28, 0.03, 0.24, PAL.gray, x, 0.96, 0));
        const dome = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 1), mat(PAL.blue)));
        dome.position.set(x, 1.14, 0);
        g.add(dome);
      }
      break;
    }
    case 'tree': {
      for (const [x, z, sc] of [[-0.45, 0.1, 0.85], [0.1, -0.2, 1.05], [0.55, 0.2, 0.8]]) {
        const t = pineTree(rand, sc);
        t.position.set(x, 0, z);
        g.add(t);
      }
      break;
    }
    case 'shelter': {
      for (const x of [-0.55, 0.55]) g.add(cyl(0.03, 0.03, 0.9, PAL.metal, x, 0, -0.2, 6));
      g.add(box(1.4, 0.06, 0.7, PAL.teal, 0, 0.9, 0));
      g.add(box(1.2, 0.5, 0.03, PAL.window, 0, 0.3, -0.22));
      break;
    }
    default: {
      g.add(box(0.5, 0.4, 0.5, PAL.wood));
      g.add(box(0.36, 0.3, 0.36, PAL.woodDark, 0.1, 0.4, -0.05));
    }
  }
  return g;
}

/** 길처럼 평평한 띠를 만든다. points: [[x,z], …] */
export function ribbon(points, width, color, y) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
  const n = Math.max(12, points.length * 12);
  const pos = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n);
    const t = curve.getTangent(i / n);
    const nx = -t.z, nz = t.x;
    const len = Math.hypot(nx, nz) || 1;
    pos.push(p.x + (nx / len) * width / 2, y, p.z + (nz / len) * width / 2, p.x - (nx / len) * width / 2, y, p.z - (nz / len) * width / 2);
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

/** 모서리가 둥근 판 (마을 자리 바닥) */
export function slab(w, d, r, hgt, color) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: hgt, bevelEnabled: false, curveSegments: 5 });
  geo.rotateX(-Math.PI / 2);
  return shade(new THREE.Mesh(geo, mat(color)), true, true);
}

/** 닫힌 곡선 모양을 두께 있는 땅으로 (섬) */
export function landmass(points, depth, color, bevel = 0.25) {
  const s = new THREE.Shape();
  points.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel * 0.8, bevelSegments: 2, curveSegments: 4 });
  geo.rotateX(-Math.PI / 2);
  return shade(new THREE.Mesh(geo, mat(color)), false, true);
}

// ───────────────────────── 무대 ─────────────────────────

export class Stage {
  constructor(container, { fov = 30 } = {}) {
    this.container = container;
    this.labels = [];
    this.tickers = [];
    this.ok = true;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      this.ok = false;
      return;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    container.prepend(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.5, 400);
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    // 옆 패널이 열리면 남은 자리에 장면이 다 들어오도록 줄이고 옆으로 민다 (화면 너비 대비 비율)
    this.pad = { l: 0, r: 0 };
    this.padNow = { l: 0, r: 0 };
    this.shift = 0;
    this._loop = this._loop.bind(this);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.raf = requestAnimationFrame(this._loop);
  }

  lights({ sun = [-9, 18, 10], size = 24, intensity = 2.3, hemi = 1.55 } = {}) {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xf0dfc4, hemi));
    const d = new THREE.DirectionalLight(0xfff3e0, intensity);
    d.position.set(...sun);
    d.castShadow = true;
    d.shadow.mapSize.set(2048, 2048);
    const c = d.shadow.camera;
    c.left = -size; c.right = size; c.top = size; c.bottom = -size; c.near = 1; c.far = 80;
    d.shadow.bias = -0.0006;
    d.shadow.normalBias = 0.04;
    d.shadow.radius = 5;
    d.shadow.intensity = 0.55;
    this.scene.add(d);
    this.sun = d;
  }

  /** el을 3차원 위치 pos 위에 띄운다. anchor: 'bottom'(말풍선 꼬리 쪽) | 'center' | 'topleft' */
  addLabel(el, pos, anchor = 'bottom') {
    this.labels.push({ el, pos: pos.clone ? pos.clone() : new THREE.Vector3(...pos), anchor });
    return el;
  }

  removeLabel(el) {
    this.labels = this.labels.filter((l) => l.el !== el);
    el.remove();
  }

  resize() {
    if (!this.ok) return;
    const w = Math.max(1, this.container.clientWidth);
    const hgt = Math.max(1, this.container.clientHeight);
    this.w = w; this.h = hgt;
    this.renderer.setSize(w, hgt, false);
    this.camera.aspect = w / hgt;
    if (this.frame) this.frame(w, hgt);
    this._applyShift();
    this.camera.updateProjectionMatrix();
  }

  _applyShift() {
    if (Math.abs(this.shift) < 0.0005) this.camera.clearViewOffset();
    else this.camera.setViewOffset(this.w, this.h, this.shift * this.w, 0, this.w, this.h);
  }

  _loop() {
    this.raf = requestAnimationFrame(this._loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    if (Math.abs(this.pad.l - this.padNow.l) > 0.0005 || Math.abs(this.pad.r - this.padNow.r) > 0.0005) {
      const k = Math.min(1, dt * 8);
      this.padNow.l += (this.pad.l - this.padNow.l) * k;
      this.padNow.r += (this.pad.r - this.padNow.r) * k;
      this.shift = (this.padNow.r - this.padNow.l) / 2;
      if (this.frame) this.frame(this.w, this.h);
      this._applyShift();
      this.camera.updateProjectionMatrix();
    }
    for (const fn of this.tickers) fn(dt, t);
    this.renderer.render(this.scene, this.camera);
    this._placeLabels();
  }

  project(pos) {
    const v = pos.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, behind: v.z > 1 };
  }

  _placeLabels() {
    this._frames = (this._frames || 0) + 1;
    const measure = this._frames % 15 === 1;
    const bubbles = [];
    for (const l of this.labels) {
      const p = this.project(l.pos);
      if (measure || !l.w) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
      l.px = p.x; l.x = p.x; l.y = p.y;
      if (l.anchor === 'bottom' && l.w) bubbles.push(l);
    }
    // 말풍선끼리 겹치면 먼저 옆으로 벌리고, 그래도 겹치면(좁은 화면) 위쪽 것을 위로 올린다
    const clampX = (l) => Math.min(Math.max(l.x, l.w / 2 + 6), Math.max(l.w / 2 + 6, this.w - l.w / 2 - 6));
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (let a = 0; a < bubbles.length; a++) {
        for (let b = a + 1; b < bubbles.length; b++) {
          const m = bubbles[a]; const n = bubbles[b];
          const ox = (m.w + n.w) / 2 + 6 - Math.abs(n.x - m.x);
          const oy = (m.h + n.h) / 2 + 6 - Math.abs((m.y - m.h / 2) - (n.y - n.h / 2));
          if (ox <= 0 || oy <= 0) continue;
          moved = true;
          if (pass < 3 && ox <= oy * 2.5) {
            const dir = n.x >= m.x ? 1 : -1;
            m.x -= (ox / 2) * dir; n.x += (ox / 2) * dir;
          } else {
            (m.y <= n.y ? m : n).y -= oy;
          }
        }
      }
      for (const l of bubbles) l.x = clampX(l);
      if (!moved) break;
    }
    for (const l of this.labels) {
      const x = l.anchor !== 'topleft' && l.w ? clampX(l) : l.x;
      const shift = l.anchor === 'bottom' ? 'translate(-50%, calc(-100% - 10px))' : l.anchor === 'center' ? 'translate(-50%, -50%)' : '';
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${l.y.toFixed(1)}px) ${shift}`;
      if (l.anchor === 'bottom') {
        const lim = Math.max(0, l.w / 2 - 22);
        const tail = Math.round(Math.min(lim, Math.max(-lim, l.px - x)));
        if (tail !== l.tail) { l.tail = tail; l.el.style.setProperty('--tail', `${tail}px`); }
      }
    }
  }

  /** 화면 좌표에서 가장 먼저 닿는 물체 */
  hit(clientX, clientY, objects) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hits = this.raycaster.intersectObjects(objects, true);
    return hits.length ? hits[0] : null;
  }

  dispose() {
    if (!this.ok) return;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export { THREE };
