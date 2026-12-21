// Shared low-poly hull + superstructure geometry for the full Ship scene and the dashboard preview.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const LEN = 14, HALF = LEN / 2, BEAM = 1.25;
const halfBeam = (t: number) => (t < 0.62 ? BEAM * (0.86 + 0.14 * Math.min(1, t / 0.2)) : BEAM * Math.pow(Math.max(0, 1 - Math.pow((t - 0.62) / 0.38, 1.7)), 0.62));
const deckY = (t: number) => 0.92 + 0.5 * Math.pow(Math.max(0, t - 0.45) / 0.55, 2);
const keelY = (t: number) => (t < 0.06 ? -0.45 - (t / 0.06) * 0.37 : t > 0.82 ? -0.82 + ((t - 0.82) / 0.18) * 0.7 : -0.82);

export function buildHull() {
  const S = 48, M = 14; const pos: number[] = []; const idx: number[] = [];
  const sheer: THREE.Vector3[][] = [[], []]; const keel: THREE.Vector3[] = [];
  for (let i = 0; i <= S; i++) {
    const t = i / S, x = -HALF + LEN * t, b = Math.max(halfBeam(t), 0.001), d = deckY(t), k = keelY(t);
    for (let j = 0; j <= M; j++) {
      const phi = (Math.PI * j) / M; const s = Math.sin(phi);
      const flare = 1 + 0.12 * Math.max(0, t - 0.6) * (1 - s); // flared bow near the deck
      const z = -b * Math.cos(phi) * Math.pow(Math.abs(Math.cos(phi)), -0.25 * s) * flare;
      const y = d - (d - k) * Math.pow(s, 0.3);
      pos.push(x, y, Number.isFinite(z) ? z : 0);
      if (j === 0) sheer[0]!.push(new THREE.Vector3(x, y, z)); if (j === M) sheer[1]!.push(new THREE.Vector3(x, y, z)); if (j === M / 2) keel.push(new THREE.Vector3(x, y, 0));
    }
  }
  for (let i = 0; i < S; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  // transom (stern) cap
  const c0 = pos.length / 3; pos.push(-HALF, (deckY(0) + keelY(0)) / 2, 0);
  for (let j = 0; j < M; j++) idx.push(c0, j + 1, j);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // deck surface
  const dp: number[] = []; const di: number[] = [];
  for (let i = 0; i <= S; i++) { const a = sheer[0]![i]!, b = sheer[1]![i]!; dp.push(a.x, a.y - 0.02, a.z, b.x, b.y - 0.02, b.z); if (i < S) di.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const deck = new THREE.BufferGeometry(); deck.setAttribute("position", new THREE.Float32BufferAttribute(dp, 3)); deck.setIndex(di); deck.computeVertexNormals();
  // railings: rail line + posts, 0.22 above the sheer
  const rail: number[] = [];
  for (const side of sheer) for (let i = 0; i < side.length; i++) {
    const a = side[i]!, n = side[i + 1];
    if (n) rail.push(a.x, a.y + 0.22, a.z * 0.97, n.x, n.y + 0.22, n.z * 0.97);
    if (i % 3 === 0 && i < side.length - 2) rail.push(a.x, a.y, a.z * 0.97, a.x, a.y + 0.22, a.z * 0.97);
  }
  const railG = new THREE.BufferGeometry(); railG.setAttribute("position", new THREE.Float32BufferAttribute(rail, 3));
  return { hull: g, deck, rail: railG, lines: [sheer[0]!, sheer[1]!, keel] };
}


export function buildTop() {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); parts.push(g); };
  const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, rx = 0) => { const g = new THREE.CylinderGeometry(rt, rb, h, 10); if (rx) g.rotateX(rx); g.translate(x, y, z); parts.push(g); };
  box(2.4, 0.8, 2.1, -3.3, 1.3, 0); // level 1
  box(2.0, 0.7, 1.9, -3.25, 2.05, 0); // level 2
  box(1.9, 0.62, 2.7, -3.3, 2.71, 0); // bridge with wings
  box(1.6, 0.06, 2.0, -3.3, 3.04, 0); // roof
  cyl(0.05, 0.08, 3.2, -3, 4.65, 0); // mast
  cyl(0.025, 0.025, 2.0, -3, 5.0, 0, Math.PI / 2); // lower yard
  cyl(0.025, 0.025, 1.5, -3, 5.8, 0, Math.PI / 2); // upper yard
  for (const [x, z] of [[-2.7, 0.95], [-4.2, 0.95], [-3.4, -1.0]] as const) cyl(0.015, 0.015, 0.55, x, 3.3, z);
  cyl(0.28, 0.36, 1.6, -5.1, 1.75, 0); // funnel
  const dome = new THREE.SphereGeometry(0.3, 14, 10); dome.translate(-3.9, 3.38, 0); parts.push(dome);
  for (const x of [-0.6, 0.4, 1.4, 2.4]) for (const z of [-0.36, 0.36]) box(0.85, 0.42, 0.62, x, 1.15, z); // containers
  const rudder = new THREE.BoxGeometry(0.55, 0.85, 0.06); rudder.translate(-7.7, -0.35, 0); parts.push(rudder);
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { g.deleteAttribute("uv"); return g; }))!;
}


/** The same vessel as `buildTop`, split by paint for scenes that show it solid rather than as a glass model:
 * white upperworks, dark windows, the funnel band (painted in the caller's accent colour), steel masts and a few
 * deck containers. Positions follow `buildTop`, so both scenes show one ship. */
export function buildLivery(kind="Container ship") {
  const groups: Record<"white" | "dark" | "accent" | "steel" | "boxA" | "boxB" | "boxC", THREE.BufferGeometry[]> = { white: [], dark: [], accent: [], steel: [], boxA: [], boxB: [], boxC: [] };
  const box = (to: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); to.push(g); };
  const cyl = (to: THREE.BufferGeometry[], rt: number, rb: number, h: number, x: number, y: number, z: number, rx = 0) => { const g = new THREE.CylinderGeometry(rt, rb, h, 12); if (rx) g.rotateX(rx); g.translate(x, y, z); to.push(g); };
  const { white, dark, accent, steel } = groups;
  box(white, 2.4, 0.8, 2.1, -3.3, 1.3, 0); box(white, 2.0, 0.7, 1.9, -3.25, 2.05, 0); box(white, 1.9, 0.62, 2.7, -3.3, 2.71, 0); box(white, 1.6, 0.06, 2.0, -3.3, 3.04, 0);
  box(dark, 1.93, 0.22, 2.73, -3.3, 2.78, 0); box(dark, 2.03, 0.16, 1.93, -3.25, 2.1, 0); box(dark, 2.43, 0.16, 2.13, -3.3, 1.4, 0); // window bands
  cyl(steel, 0.05, 0.08, 3.2, -3, 4.65, 0); cyl(steel, 0.025, 0.025, 2.0, -3, 5.0, 0, Math.PI / 2); cyl(steel, 0.025, 0.025, 1.5, -3, 5.8, 0, Math.PI / 2);
  cyl(steel, 0.04, 0.05, 1.6, 5.3, 2.0, 0); // foremast
  cyl(dark, 0.28, 0.36, 1.6, -5.1, 1.75, 0); cyl(accent, 0.33, 0.35, 0.34, -5.1, 2.12, 0); // funnel and its band
  const dome = new THREE.SphereGeometry(0.3, 14, 10); dome.translate(-3.9, 3.38, 0); white.push(dome);
  const stacks = [groups.boxA, groups.boxB, groups.boxC];
  const level=(x:number)=>deckY((x+HALF)/LEN);
  if(kind==="Tanker"){
    for(const z of [-.38,-.16,.16,.38])for(let n=0;n<6;n++){
      const x=-1.05+n*.94;
      const pipe=new THREE.CylinderGeometry(.036,.036,.97,10);
      pipe.rotateZ(Math.PI/2);pipe.rotateZ(Math.atan(level(x+.47)-level(x-.47)));
      pipe.translate(x,level(x)+.24,z);steel.push(pipe);
      cyl(dark,.05,.05,.24,x,level(x)+.12,z);
    }
    for(const x of [-1,.3,1.6,2.9,4.2])for(const s of [-1,1]){
      cyl(steel,.21,.23,.14,x,level(x)+.066,s*.73);
      cyl(accent,.19,.19,.035,x,level(x)+.15,s*.73);
    }
    for(const x of [1,1.32]){box(steel,.09,.09,2.25,x,1.32,0);for(const s of [-1,1])cyl(accent,.1,.1,.48,x,1.24,s*1.08);}
  }else if(kind==="Bulk carrier"){
    for(const x of [-.96,.6,2.16,3.72]){
      const y=level(x);
      box(dark,1.28,.24,1.84,x,y+.10,0);
      box(steel,1.35,.11,1.9,x,y+.26,0);
      for(let j=-3;j<=3;j++)box(white,.025,.025,1.8,x+.18*j,y+.32,0);
    }
    for(const x of [-.18,1.38,2.94]){
      const y=level(x);
      cyl(white,.105,.15,1,x,y+.5,0);
      box(accent,.4,.32,.28,x,y+1,0);
      const boom=new THREE.BoxGeometry(1.34,.105,.105);boom.rotateZ(-.43);boom.translate(x+.58,y+.78,0);accent.push(boom);
      box(steel,.025,.22,.025,x+1.16,y+.43,0);
    }
  }else{
    [-1.12,-.16,.8,1.76,2.72,3.68].forEach((x,i)=>{
      for(let row=-1;row<=1;row++)for(let tier=0;tier<(i===5?1:i===0||row===0?3:2);tier++){
        const y=level(x+.4)+.21+tier*.427, z=row*.63;
        const to=stacks[(i+row+4+tier*2)%3]!;
        box(to,.9,.41,.59,x,y,z);
        if(row)for(let k=-3;k<=3;k++)box(to,.019,.37,.017,x+.11*k,y,z+row*.296);
      }
    });
  }
  for(const s of [-1,1]){
    for(let n=0;n<21;n++){
      const x=-5.85+n*.55,t=(x+7)/14;
      const z=halfBeam(t)*s;
      cyl(steel,.011,.011,.165,x,level(x)+.08,z);
      if(n<20){
        const x2=x+.55,z2=halfBeam((x2+7)/14)*s;
        const start=new THREE.Vector3(x,level(x)+.159,z),end=new THREE.Vector3(x2,level(x2)+.159,z2);
        const rail=new THREE.CylinderGeometry(.011,.011,end.distanceTo(start),6);
        rail.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),end.clone().sub(start).normalize()));
        rail.translate(...start.lerp(end,.5).toArray());steel.push(rail);
      }
    }
  }
  const rudder = new THREE.BoxGeometry(0.55, 0.85, 0.06); rudder.translate(-7.7, -0.35, 0); dark.push(rudder);
  // Bridge glazing, open rail stanchions and the paired lifeboats are merged by material.
  for(let i=-4;i<=4;i++) box(white,.024,.25,.034,-2.324,2.78,i*.30);
  for(const s of [-1,1]){
    for(let i=0;i<6;i++) box(white,.03,.24,.025,-4.12+i*.32,2.78,1.37*s);
    for(let i=0;i<9;i++) cyl(steel,.014,.014,.16,-4.2+i*.23,3.105,1.20*s);
    box(steel,1.88,.022,.022,-3.28,3.185,1.20*s);
    const boat=new THREE.SphereGeometry(.24,12,8);
    boat.scale(2.4,.74,.94); boat.translate(-3.48,1.45,s*1.35);accent.push(boat);
    for(const x of [-3.88,-3.08]) box(steel,.04,.5,.04,x,1.27,s*1.28);
    cyl(steel,.035,.04,.34,4.42,1.36,.55*s);
    cyl(white,.06,.06,.06,4.42,1.54,.55*s);
  }
  const merge = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => { x.deleteAttribute("uv"); return x; }))!; for (const x of list) x.dispose(); return g; };
  return { white: merge(groups.white), dark: merge(groups.dark), accent: merge(groups.accent), steel: merge(groups.steel), boxes: stacks.filter(s=>s.length>0).map(merge) };
}
