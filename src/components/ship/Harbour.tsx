import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

type Point = [number, number, number];
const tau = Math.PI * 2;
const white = "#e3e7df", red = "#be4231", metal = "#374e5c", slate = "#607889";
const cargo = ["#187d83","#d37243","#345e84","#9d4440","#e2b363","#ced6d2"];
const wrap = (x: number) => ((x + 340) % 680 + 680) % 680 - 340;

// Bake the small fittings into one indexed, vertex-coloured mesh per landmark.
// The same templates serve every beam and tower, with no external assets.
function kit() {
  const pos: number[] = [], rgb: number[] = [], faces: number[] = [];
  const cube = new THREE.BoxGeometry(), rock = new THREE.DodecahedronGeometry(1);
  const tube = new THREE.CylinderGeometry(1,1,1,12), cone = new THREE.ConeGeometry(1,1,7);
  const col = new THREE.Color(), v = new THREE.Vector3(), q = new THREE.Quaternion();
  const up = new THREE.Vector3(0,1,0), dir = new THREE.Vector3();
  function add(shape: THREE.BufferGeometry, color: string, p: Point, size: Point, rotation?: THREE.Quaternion) {
    const attr = shape.getAttribute("position"), base = pos.length / 3;
    col.set(color);
    for (let i=0; i<attr.count; i++) {
      v.fromBufferAttribute(attr,i);
      v.set(v.x * size[0], v.y * size[1], v.z * size[2]);
      if (rotation) v.applyQuaternion(rotation);
      pos.push(v.x+p[0], v.y+p[1], v.z+p[2]);
      rgb.push(col.r,col.g,col.b);
    }
    const idx=shape.index;
    for (let i=0; i<(idx?.count ?? attr.count); i++) faces.push(base+(idx ? idx.getX(i) : i));
  }
  function box(c:string,x:number,y:number,z:number,w:number,h:number,d:number) {
    add(cube,c,[x,y,z],[w,h,d]);
  }
  function post(c:string,x:number,y:number,z:number,r:number,h:number) {
    add(tube,c,[x,y,z],[r,h,r]);
  }
  function beam(c:string,a:Point,b:Point,w:number,d=w) {
    dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const length=dir.length();
    add(cube,c,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],[w,length,d],q.setFromUnitVectors(up,dir.normalize()));
  }
  function finish() {
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
    g.setIndex(faces); g.computeVertexNormals(); g.computeBoundingSphere();
    for(const shape of [cube,rock,tube,cone]) shape.dispose();
    return g;
  }
  return {box,post,beam,finish,rock,cone,add};
}

function headlandGeometry() {
  const {box,post,beam,finish,rock,cone,add}=kit();
  // Broken granite shoreline with a low saddle behind the beacon.
  for(let i=0;i<43;i++){
    const a=2.4*i,r=Math.sqrt(i/42),x=Math.cos(a)*r*15,z=Math.sin(a)*r*6;
    add(rock,["#5a696d","#89908c","#697979","#505f65"][i%4]!,[x,-.65,z],[3.3,1.35+2.7*(1-r)+.4*Math.cos(8*a),2.3]);
  }
  add(rock,"#517065",[0,.4,0],[11,2.1,4.5]);
  for(let i=0;i<22;i++){
    const x=-12+i*.48, h=1.1+1.6*(.5+.5*Math.sin(i*37)),z=-1+1.3*Math.sin(i*5);
    add(cone,i%3?"#254948":"#385b4d",[x,1.65+h*.5+.09*(x+10),z],[.68,h+.9,.68]);
  }
  // Keeper's cottage, slate roof, glazed lantern room and double gallery.
  box(white,5.5,2.55,0,4.6,2.3,2.8);
  for (const s of [-1,1]) {
    beam(red,[5.5,4.5,0],[5.5,3.55,s*1.7],5,.18);
    for (const x of [4.1,5.4,6.8]) box(metal,x,3,s*1.41,.56,.77,.07);
  }
  box(metal,6.8,4.28,.2,.4,1.5,.4);
  post(slate,0,2.27,0,2.2,1.3);
  for(let i=0;i<5;i++) post(i%2?red:white,0,3.6+1.55*i,0,1.48-.105*i,1.56);
  post(metal,0,10.72,0,1.58,.36);
  for(let i=0;i<12;i++){
    const a=tau*i/12,b=a+tau/12;
    post(metal,1.44*Math.cos(a),11.23,1.44*Math.sin(a),.045,.76);
    beam(metal,[1.44*Math.cos(a),11.6,1.44*Math.sin(a)],[1.44*Math.cos(b),11.6,1.44*Math.sin(b)],.07);
    if(!(i%2)) post(metal,.82*Math.cos(a),11.78,.82*Math.sin(a),.075,1.85);
  }
  post(metal,0,12.62,0,1.1,.19);
  add(cone,red,[0,13.2,0],[1.23,1.1,1.23]);
  post(metal,0,14,0,.06,1.25);
  return finish();
}

function terminalGeometry() {
  const {box,post,beam,finish}=kit();
  box("#586670",0,.1,-9,82,1.65,22);
  box("#c7c3ad",0,.93,-9,82,.18,22);
  for(let i=0;i<36;i++) box("#273846",-39.4+i*2.25,.25,2.1,.45,1.4,.33);
  for(let i=0;i<27;i++) for(let j=0;j<3;j++){
    const count=1+(i*19+j*7+Math.floor(i/4))%3;
    for(let k=0;k<count;k++) box(cargo[(i+2*j+5*k)%6]!,-37+i*2.3,1.48+k*.96,-5-j*1.35,2.23,.9,1.12);
  }
  for(const x of [27,33,39]) {
    post(white,x,3.8,-11,2.65,5.6);
    post(slate,x,6.6,-11,2.72,.24);
    post("#ac614c",x,5.8,-11,2.68,.34);
    post(white,x,6.9,-11,.8,.44);
  }
  for(const x of [-21,-7,7,21]){
    const c=x<0?"#da6334":"#268296";
    for(const side of [-1,1]){
      const x1=x+side*2.9,x2=x+side*1.4;
      for(const z of [-4,1]){
        box(metal,x1,1.48,z,.94,1,2.5);
        beam(c,[x1,1.9,z],[x2,11,z],.57,.66);
      }
      beam(c,[x2,10.9,-4],[x2,17,.4],.43);
      beam(c,[x2,10.9,1],[x2,17,.4],.43);
      for(const z of [-12,8,15]) beam(metal,[x2,16.9,.4],[x2,11,z],.095);
      box(c,x2,10.72,1.7,.42,.77,29);
      beam(c,[x1,2,-4],[x1,2,1],.4);
      beam(metal,[x2,10.6,7],[x2,7.3,7],.07);
    }
    box(c,x,17,.4,3.55,.6,.66);
    box(c,x,7.28,7,3.7,.38,1.2);
    box(white,x,11.95,-9,3.6,1.9,4.7);
    box(metal,x,12.15,-6.62,3.18,.68,.1);
    box("#edb349",x,10.14,7,3.7,.54,1.5);
    box(metal,x,9.5,7,1.2,.9,1.2);
  }
  for(const x of [-37,-14,0,14,37]){
    post(slate,x,4.3,1,.095,6.6);
    box(metal,x,7.58,1,1.4,.48,.41);
  }
  return finish();
}

// All rotors share a geometry. Offsets preserve the same apparent wind direction.
function rotorGeometry() {
  const {beam,finish,post}=kit();
  post(white,0,0,0,.4,.72);
  for(let n=0;n<3;n++) {
    const a=n*tau/3;
    const p=(r:number,angle:number):Point=>[r*Math.sin(angle),r*Math.cos(angle),0];
    beam(white,[0,0,0],p(2.4,a),.4,.22);
    beam(white,p(2.4,a),p(6.6,a+.055),.21,.13);
    beam(red,p(6.6,a+.055),p(7,a+.06),.19,.12);
  }
  return finish();
}

const farmSites: Point[]=[[-45,0,0],[-21,0,-12],[4,0,-3],[31,0,-15],[55,0,-1]];
function windFarm() {
  const {post,box,finish}=kit();
  for(const [x,,z] of farmSites){
    post("#d99a45",x,.68,z,.58,2.4);
    post(white,x,7.58,z,.275,11.44);
    box(white,x,13.3,z,.9,.95,1.9);
  }
  return finish();
}

function gullGeometry(){
  const {beam,finish}=kit();
  for(const s of [-1,1]){
    beam("#f1f1ea",[0,0,0],[.4*s,.14,0],.065,.16);
    beam("#354756",[.4*s,.14,0],[.83*s,.035,.15],.048,.095);
  }
  return finish();
}

// A ship-fixed coordinate system. Wrap distant scenery beyond the fog, well outside the shipping lanes.
export function Harbour({night,speed}:{night:boolean;speed:number}) {
  const island=useRef<THREE.Group>(null), quay=useRef<THREE.Group>(null), farm=useRef<THREE.Group>(null);
  const beam=useRef<THREE.Group>(null), gulls=useRef<THREE.Group>(null);
  const blades=useRef<(THREE.Mesh|null)[]>([]);
  const geo=useMemo(()=>({island:headlandGeometry(),quay:terminalGeometry(),farm:windFarm(),rotor:rotorGeometry(),gull:gullGeometry()}),[]);
  useEffect(()=>()=>{for(const g of Object.values(geo)) g.dispose();},[geo]);
  useFrame(({clock})=>{
    const t=clock.elapsedTime,d=t*speed;
    if(island.current) island.current.position.x=wrap(-72-d);
    if(quay.current) quay.current.position.x=wrap(23-d);
    if(farm.current) farm.current.position.x=wrap(-151-d);
    if(beam.current) beam.current.rotation.y=t*.66;
    blades.current.forEach((b,i)=>{if(b)b.rotation.z=i*1.67-t*1.08;});
    if(gulls.current){
      gulls.current.position.set(3+34*Math.sin(t*.066),12.8+.65*Math.cos(.32*t),-44+9*Math.cos(t*.066));
      gulls.current.rotation.z=.09*Math.sin(t*.39);
    }
  });
  return <>
    <group ref={island} position={[-72,0,-68]}>
      <mesh geometry={geo.island}><meshStandardMaterial vertexColors roughness={.91}/></mesh>
      <mesh position={[0,11.76,0]}>
        <cylinderGeometry args={[.79,.79,1.56,12]}/>
        <meshBasicMaterial color={night?"#ffe09a":"#9ccfdb"} toneMapped={false}/>
      </mesh>
      {night&&<group ref={beam} position={[0,11.8,0]}>
        <mesh rotation-z={Math.PI/2} position={[19,0,0]}>
          <coneGeometry args={[2.8,38,12,1,true]}/>
          <meshBasicMaterial color="#ffe7ad" transparent opacity={.095} depthWrite={false} blending={THREE.AdditiveBlending}/>
        </mesh>
      </group>}
    </group>
    <group ref={quay} position={[23,0,-122]}>
      <mesh geometry={geo.quay}><meshStandardMaterial vertexColors roughness={.78}/></mesh>
      {night&&[-37,-14,0,14,37].map(x=><mesh key={x} position={[x,7.55,1.24]}>
        <boxGeometry args={[1.3,.42,.13]}/><meshBasicMaterial color="#ffca79" toneMapped={false}/>
      </mesh>)}
    </group>
    <group ref={farm} position={[-151,0,-129]}>
      <mesh geometry={geo.farm}><meshStandardMaterial vertexColors /></mesh>
      {farmSites.map(([x,,z],i)=><mesh key={x} ref={obj=>{blades.current[i]=obj;}} position={[x,13.3,z+1.24]} geometry={geo.rotor}>
        <meshStandardMaterial vertexColors />
      </mesh>)}
    </group>
    {!night&&<group ref={gulls}>
      {[0,1,2,3,4].map(i=><mesh key={i} position={[i*1.55,Math.sin(i*2.7)*.53,(i%3)*1.25]} rotation-y={.25+i*.12} geometry={geo.gull} scale={.65+(i%3)*.14}>
        <meshStandardMaterial vertexColors/>
      </mesh>)}
    </group>}
  </>;
}

// Hull markings are painted once on the same curved surface as the hull.
// Reverse the longitudinal UV on the port side so lettering reads from either bank.
export function markHull(hull: THREE.BufferGeometry) {
  const pos=hull.getAttribute("position"),uv=new Float32Array(pos.count*2);
  for(let i=0;i<pos.count;i++) {
    uv[i*2]=.5+pos.getX(i)*(pos.getZ(i)<0?-1:1)/14;
    uv[i*2+1]=(pos.getY(i)+.9)/2.4;
  }
  hull.setAttribute("uv",new THREE.BufferAttribute(uv,2));
}

export function paintHull() {
  const canvas=document.createElement("canvas");
  canvas.width=2048;canvas.height=352;
  const g=canvas.getContext("2d")!;
  const enamel=g.createLinearGradient(0,0,0,352);
  enamel.addColorStop(0,"#2c6481");enamel.addColorStop(.54,"#123854");enamel.addColorStop(1,"#081e35");
  g.fillStyle=enamel;g.fillRect(0,0,2048,352);
  g.fillStyle="#a3402d";g.fillRect(0,204,2048,148);
  g.fillStyle="#102837";g.fillRect(0,194,2048,12);
  g.fillStyle="#51cbc6";g.fillRect(0,190,2048,4);
  for(const s of [-1,1]){
    g.save();
    if(s<0){g.translate(2048,0);g.scale(-1,1);}
    g.beginPath();g.moveTo(0,16);g.lineTo(244,16);g.bezierCurveTo(322,137,383,169,623,190);
    g.lineTo(0,191);g.closePath();g.fillStyle="#0a677b";g.fill();
    g.beginPath();g.moveTo(0,23);g.lineTo(182,23);g.bezierCurveTo(254,129,354,173,531,190);
    g.lineTo(0,190);g.closePath();g.fillStyle="#118d9b";g.fill();
    g.fillStyle="#eaf3f2";
    for(let i=0;i<10;i++)g.fillRect(140,106+i*9,i%2===0?19:10,3);
    for(let i=0;i<6;i++){
      g.fillStyle="#0a263b";g.beginPath();g.arc(402+i*43,111,8,0,tau);g.fill();
      g.lineWidth=2;g.strokeStyle="#7199a5";g.stroke();
    }
    g.restore();
  }
  g.strokeStyle="#58deeb";g.lineWidth=7;g.lineCap="round";g.lineJoin="round";
  g.beginPath();g.moveTo(786,156);g.lineTo(786,113);g.lineTo(820,143);g.lineTo(854,113);g.lineTo(854,156);g.stroke();
  g.lineWidth=4;g.strokeStyle="#ffffff";g.beginPath();g.moveTo(784,170);g.bezierCurveTo(806,156,833,181,856,168);g.stroke();
  g.fillStyle="#f1faf9";g.font="bold 65px Arial, sans-serif";g.textBaseline="middle";
  Array.from("MARIBLY").forEach((letter,i)=>g.fillText(letter,882+i*59,143));
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function deckFittings() {
  const {box,post,beam,finish}=kit();
  // Cable drums, fairleads, double bollards and solid anchor chain runs.
  for(const s of [-1,1]){
    for(const x of [-6.25,4.91,5.78]){
      const z=(x < 0 ? .85 : x < 5 ? .76 : .5)*s;
      const y=.92+.5*Math.pow(Math.max(0,x+.7)/7.7,2);
      box(metal,x,y+.04,z,.44,.07,.2);
      for(const dx of [-.12,.12]){
        post(slate,x+dx,y+.13,z,.057,.17);
        post("#ecb85c",x+dx,y+.23,z,.076,.035);
      }
    }
    for(const x of [-5.95,5.6]){
      const y=x<0?.96:1.28;
      post(metal,x,y+.1,s*.29,.16,.17);
      post("#d38c45",x,y+.2,s*.29,.18,.08);
      post(metal,x,y+.26,s*.29,.15,.035);
    }
    beam(metal,[5.61,1.42,.27*s],[6.36,1.43,.34*s],.044);
    // Davits cradle each lifeboat. Open walkways sit below the bridge windows.
    for(const x of [-3.88,-3.08]){
      beam(white,[x,1.12,1.08*s],[x,1.83,1.49*s],.058);
      beam(slate,[x,1.83,1.49*s],[x,1.52,1.49*s],.021);
    }
    box(white,-3.28,1.76,1.07*s,2.52,.055,.31);
    box(slate,-3.28,1.94,1.22*s,2.48,.027,.027);
    for(let n=0;n<10;n++)box(white,-4.47+n*.27,1.85,s*1.22,.025,.18,.025);
    for(const x of [-4.02,-2.62]) {
      post(white,x,3.43,s*.71,.024,.76);
      post(metal,x,3.91,s*.71,.011,.44);
    }
    for(let i=0;i<4;i++)box(slate,-5.1,1.46+i*.087,.322*s,.4,.04,.056);
    box(metal,-3.48,1.55,1.54*s,.67,.075,.03);
    for(const x of [-3.71,-3.48,-3.25])box("#e87530",x,1.55,1.556*s,.02,.1,.02);
    for(const x of [-6.6,-5.56,4.72]){
      post(slate,x,x<0?1.12:1.38,s*.92,.038,.34);
    }
  }
  box(white,-3,4.98,0,.24,.055,2.19);
  beam(slate,[-3,5,0],[-3,5.8,.7],.023);
  beam(slate,[-3,5,0],[-3,5.8,-.7],.023);
  for(const z of [-.14,.14])post(metal,-5.1,2.59,z,.1,.27);
  return finish();
}

export function Fittings({night}:{night:boolean}){
  const fittings=useMemo(deckFittings,[]);
  const windows=useMemo(()=>{
    const {box,finish}=kit();
    for(const s of [-1,1]){
      for(let j=0;j<7;j++)for(const y of [1.4,2.1]) {
        if((j+Math.floor(y))%3!==0)box("#ffc171",-4.04+j*.26,y,s*(y<2?1.069:.969),.162,.1,.008);
      }
      for(const x of [-4,-2.71])box("#ffdd9e",x,2.37,1.25*s,.125,.043,.1);
    }
    for(const z of [-.75,-.45,.45,.75])box("#f7d99b",-2.327,2.78,z,.022,.13,.21);
    return finish();
  },[]);
  useEffect(()=>()=>{fittings.dispose();windows.dispose();},[fittings,windows]);
  return <>
    <mesh geometry={fittings}><meshStandardMaterial vertexColors roughness={.63}/></mesh>
    {night&&<mesh geometry={windows}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>}
  </>;
}
