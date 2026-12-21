import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

type Fitting = [number, number, number, number, number, number, string];

/** Windows, deck edges and fittings batched into a single draw. Dimensions follow the preview hull. */
export function PreviewFittings({ dark }: { dark: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const boxes = useMemo(() => {
    const b: Fitting[] = [];
    const glass = dark ? "#274862" : "#21485c", lit = dark ? "#ffcc7c" : "#79aabb";
    const steel = "#b0c7d0", navy = "#173349";
    for (const side of [-1,1]) {
      // Accommodation, recessed window frames and the two enclosed rescue boats.
      for (let row=0; row<3; row++) for (let i=0; i<6; i++) {
        const z = (row===2 ? 1.01 : 1.11)*side;
        b.push([-4.67+i*.30,1.31+row*.54,z,.155,.145,.025,(i+2*row)%4===0 ? lit : glass]);
      }
      b.push([-4.1,2.035,1.12*side,2.39,.065,.09,steel],[-3.9,2.75,1.04*side,2.05,.05,.09,steel]);
      b.push([-4.72,1.38,1.215*side,.83,.21,.23,"#ed6e2d"],[-4.72,1.49,1.21*side,.52,.11,.21,"#ffa55a"]);
      for (const x of [-5.06,-4.38]) b.push([x,1.64,side*1.2,.036,.52,.04,steel]);
      for (let i=0;i<6;i++) b.push([-4.52+i*.29,3.07,side*1.03,.026,.26,.034,steel]);
      b.push([-3.16,3.31,1.48*side,.10,.10,.08,side>0?"#22ce9c":"#ff6446"]);
      for (let i=0;i<5;i++) b.push([-6.51+i*.21,.65,1.143*side,.105,.08,.04,glass]);
      for (let i=0;i<6;i++) b.push([-1.2+i*.95,.965+Math.max(0,i-1)**2*.008,side*.95,.91,.08,.055,steel]);
      for (const x of [-6.5,-5.95,4.76]) b.push([x,x>0?1.27:1.04,side*.76,.16,.17,.13,navy]);
      b.push([-5.34,2.92,.29*side,.25,.5,.12,navy]);
    }
    for (let i=0; i<9; i++) b.push([-2.926,3.07,-.92+i*.23,.045,.265,.022,steel]);
    for (const z of [-.6,.6]) b.push([-4.15,3.72,z,.024,.70,.024,steel]);
    b.push([-3.8,3.43,0,1.93,.058,2.23,navy],[-3.8,3.48,0,1.88,.048,2.18,steel]);
    b.push([-5.3,1.63,0,.62,1.46,.75,navy],[-5.28,3.54,0,.44,.28,.46,navy]);
    b.push([-3.1,2.83,0,.53,.085,2.92,steel],[-2.98,3.04,1.37,.24,.34,.06,steel],[-2.98,3.04,-1.37,.24,.34,.06,steel]);
    b.push([5.96,1.77,0,.045,.92,.045,steel],[5.96,2.24,0,.09,.08,.08,lit]);
    return b;
  }, [dark]);
  useLayoutEffect(() => {
    const mesh=ref.current;
    if (!mesh) return;
    const matrix=new THREE.Matrix4(), tint=new THREE.Color();
    boxes.forEach(([x,y,z,w,h,d,c],i) => {
      mesh.setMatrixAt(i, matrix.makeScale(w,h,d).setPosition(x,y,z));
      mesh.setColorAt(i, tint.set(c));
    });
    mesh.instanceMatrix.needsUpdate=true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingSphere();
  },[boxes]);
  return <instancedMesh ref={ref} args={[undefined,undefined,boxes.length]}>
    <boxGeometry /><meshStandardMaterial roughness={.58} metalness={.12}/>
  </instancedMesh>;
}

/** Canvas texture shared by all containers. Mipmapping avoids shimmer on narrow viewports. */
export function containerCladding() {
  const canvas=document.createElement("canvas");
  canvas.width=256; canvas.height=128;
  const g=canvas.getContext("2d");
  if (g) {
    g.fillStyle="#e1e4e6"; g.fillRect(0,0,256,128);
    for(let i=8;i<248;i+=14) {
      g.fillStyle="#babec1"; g.fillRect(i,6,5,116);
      g.fillStyle="#ffffff"; g.fillRect(i+5,6,3,116);
    }
    g.strokeStyle="#939a9e"; g.lineWidth=5; g.strokeRect(2,2,252,124);
    g.strokeStyle="#ffffff"; g.lineWidth=2; g.strokeRect(6,6,244,116);
    g.fillStyle="#f1f3f4"; g.fillRect(185,15,51,13);
    g.fillStyle="#7d868b"; g.fillRect(188,18,24,7);
    for(const x of [3,243]) for(const y of [2,116]) { g.fillStyle="#80878a"; g.fillRect(x,y,10,10); }
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=2;
  return texture;
}
