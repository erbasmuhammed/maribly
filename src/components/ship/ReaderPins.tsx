import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { arrangePins, type Anchor } from "./readerLayout";
import type { Placement, ShipNode } from "./layout";
import type { ShipIntel } from "./ShipScene";

export type PinHost = RefObject<HTMLDivElement | null>;
export function readerNodes(nodes:ShipNode[],intel:ShipIntel|null|undefined,mode:"related"|"all",range?:{start:number;count:number}) {
  const eligible=nodes.filter(n=>mode==="all"||intel?.litDirect.has(n.id)||(intel?.showInferred&&intel.inferred.has(n.id)));
  return range ? eligible.slice(range.start,range.start+range.count) : eligible;
}
export function ReaderPins({host,nodes,intel,select,selected,offset}:{
  offset:number;
  host:PinHost;nodes:ShipNode[];intel:ShipIntel;selected:string|null;select:((id:string)=>void)|undefined;
}) {
  return <div ref={host} className="story-pins">
    {nodes.map((n,i)=>{
      const direct=intel.litDirect.has(n.id);
      const color=intel.mentioned?.has(n.id)?"#8bd9ff":direct?"#ff9863":intel.inferred.has(n.id)&&intel.showInferred?"#ffd265":"#c3d6e0";
      const full=selected===n.id||nodes.length<=4;
      return <div key={n.id} data-pin={n.id} style={{color}}>
        <i aria-hidden/><span aria-hidden/>
        <button type="button" aria-label={n.name} aria-pressed={selected===n.id} title={n.name}
          onClick={()=>select?.(n.id)}>{full?n.name:offset+i+1}</button>
      </div>;
    })}
  </div>;
}

/** Update only the small DOM overlay, without React state updates during orbit. */
export function PinProjection({host,ship,all,selected}:{
  host:PinHost;ship:RefObject<Group|null>;all:Map<string,Placement>;selected:string|null;
}) {
  const vec=useMemo(()=>new Vector3(),[]);
  const clock=useRef(0);
  useFrame(({camera,size},dt)=>{
    const root=host.current, hull=ship.current;
    if(!root||!hull)return;
    clock.current+=dt;
    if(clock.current<1/35)return;
    clock.current=0;
    hull.updateWorldMatrix(true,false);
    const elements=Array.from(root.children) as HTMLElement[];
    const anchors:Anchor[]=[];
    const byId=new Map<string,Anchor>();
    for(const el of elements){
      const id=el.dataset["pin"]!;
      const loc=all.get(id);
      if(!loc)continue;
      vec.copy(loc.pos).applyMatrix4(hull.matrixWorld).project(camera);
      if(vec.z>1||vec.z< -1)continue;
      const button=el.lastElementChild as HTMLElement;
      const anchor={id,x:(vec.x+1)*size.width/2,y:(1-vec.y)*size.height/2,width:button.offsetWidth,height:button.offsetHeight};
      byId.set(id,anchor);
      if(id===selected)anchors.unshift(anchor);else anchors.push(anchor);
    }
    const layout=arrangePins(anchors,size.width,size.height);
    for(const el of elements){
      const id=el.dataset["pin"]!, point=byId.get(id), box=layout.get(id);
      el.style.opacity=point?"1":"0";
      if(!point) { (el.lastElementChild as HTMLElement).style.visibility="hidden"; continue; }
      const dot=el.children[0] as HTMLElement,line=el.children[1] as HTMLElement,label=el.children[2] as HTMLElement;
      dot.style.transform="translate("+point.x+"px,"+point.y+"px)";
      label.style.visibility=line.style.visibility=box?"visible":"hidden";
      if(!box)continue;
      label.style.transform="translate("+box.left+"px,"+box.top+"px)";
      const dx=box.left+box.width/2-point.x,dy=box.top+box.height/2-point.y;
      line.style.width=Math.hypot(dx,dy)+"px";
      line.style.transform="translate("+point.x+"px,"+point.y+"px) rotate("+Math.atan2(dy,dx)+"rad)";
    }
  });
  return null;
}
