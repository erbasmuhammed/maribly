import { describe,it,expect } from "vitest";
import { Vector3, PerspectiveCamera } from "three";
import { arrangePins, readerView, shipBounds } from "./readerLayout";

describe("article ship framing",()=>{
  it.each([[290,300],[600,390],[340,610],[1440,660]])("fits the hull and anchors at %i by %i",(w,h)=>{
    const anchors=[new Vector3(-3,6.05,1.45),new Vector3(5,9.8,-1)];
    for(const focus of [undefined,...anchors]){
      const {cam,target}=readerView(w,h,40,anchors,focus);
      const camera=new PerspectiveCamera(40,w/h,.1,1200);
      camera.position.copy(cam);camera.lookAt(target);camera.updateMatrixWorld();
      for(const p of [...shipBounds,...anchors]){
        const v=p.clone().project(camera);
        expect(Math.max(Math.abs(v.x),Math.abs(v.y))).toBeLessThan(.95);
      }
    }
  });
  it.each([[288,300,2],[335,310,13],[320,290,9],[1450,595,34],[530,440,34]])("separates collocated markers at %i by %i",(w,h,n)=>{
    const points=Array.from({length:n},(_,i)=>({id:String(i),x:w/2,y:h/2,width:i===0||n<=4?138:28,height:30}));
    const boxes=arrangePins(points,w,h);
    expect(boxes.has("0")).toBe(true);
    if(n<=9||w>=1400) expect(boxes.size).toBe(n);
    const rects=[...boxes.values()];
    rects.forEach((b,i)=>{
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.left+b.width).toBeLessThanOrEqual(w);
      expect(b.top+b.height).toBeLessThanOrEqual(h);
      for(const r of rects.slice(i+1)){
        expect(b.left+b.width<=r.left||r.left+r.width<=b.left||b.top+b.height<=r.top||r.top+r.height<=b.top).toBe(true);
      }
    });
  });
});
