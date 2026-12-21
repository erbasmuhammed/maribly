import { Vector3, MathUtils } from "three";

export type Anchor = {id:string; x:number; y:number; width:number; height:number};
type Rect = {left:number; top:number; width:number; height:number};
const overlaps = (a:Rect,b:Rect) => a.left < b.left+b.width+5 && b.left < a.left+a.width+5 &&
  a.top < b.top+b.height+5 && b.top < a.top+a.height+5;

/** Use actual rendered dimensions in canvas layout pixels, independently of CSS zoom.
 * Prefer short leaders, then search clear rows near the edges. Never force a collision. */
export function arrangePins(points:Anchor[], width:number, height:number) {
  const result = new Map<string, Rect>();
  const occupied:Rect[] = points.map(p=>({left:p.x-6,top:p.y-6,width:12,height:12}));
  for (const p of points) {
    if(p.x<0||p.y<0||p.x>width||p.y>height||p.width>width-16) continue;
    const left = Math.max(8,Math.min(width-p.width-8,p.x-p.width/2));
    const edges = [8,width-p.width-8];
    if(p.x>width/2) edges.reverse();
    const candidates = [[left,p.y-p.height-25],[left,p.y+25],
      [p.x+28,p.y-p.height/2],[p.x-p.width-28,p.y-p.height/2]];
    // Search increasingly wide rings before using an edge. A crowded mast should
    // not produce leader lines running all the way across a wide monitor.
    const direction=p.x>width/2?1:-1;
    const cx=p.x-p.width/2, cy=p.y-p.height/2;
    for(let ring=1;ring<=5;ring++) {
      const dx=ring*(p.width+8),dy=ring*(p.height+8);
      for(const side of [direction,-direction]) {
        candidates.push([cx+side*dx,cy-dy],[cx+side*dx,cy+dy]);
        if(ring>1)candidates.push([cx+side*dx,cy],[cx,cy+side*dy],
          [cx+side*dx,cy-dy/2],[cx+side*dx,cy+dy/2]);
      }
    }
    for (let d=0;d<height;d+=p.height+7) for(const side of edges) {
      const row = Math.max(9,Math.min(height-p.height-9,p.y-p.height/2));
      candidates.push([side,row-d],[side,row+d]);
    }
    for (const [x=0,y=0] of candidates) {
      const rect = {left:Math.round(x),top:Math.round(y),width:p.width,height:p.height};
      if(rect.left<7||rect.top<7||rect.left+p.width>width-7||rect.top+p.height>height-7||occupied.some(q=>overlaps(q,rect))) continue;
      occupied.push(rect);result.set(p.id,rect);break;
    }
  }
  return result;
}

// Hull (including stern gear), superstructure and mast. Add the actual highlighted
// node positions rather than fitting the unused upper tiers on every article.
export const shipBounds = [
  [-8.45,7.45,-1.65,2.1,1.9],[-4.8,-1.8,2,6.85,1.65]
].flatMap(([x0=0,x1=0,y0=0,y1=0,beam=0])=>
  [x0,x1].flatMap(x=>[y0,y1].flatMap(y=>[-beam,beam].map(z=>new Vector3(x,y,z)))));

export function readerView(width:number,height:number,fov:number,anchors:Vector3[],focus?:Vector3) {
  const bounds = [...shipBounds,...anchors];
  const high = Math.max(6.85,...anchors.map(v=>v.y));
  const target = new Vector3(-.5,(high-1.6)/2,0);
  if(focus) target.lerp(focus,.12);
  const direction = new Vector3(focus ? .38 : .51,focus ? .32 : .4,1).normalize();
  const right = new Vector3().crossVectors(new Vector3(0,1,0),direction).normalize();
  const up = new Vector3().crossVectors(direction,right).normalize();
  const vertical = Math.tan(MathUtils.degToRad(fov*.5));
  const horizontal = vertical * Math.max(width,1)/Math.max(height,1);
  let distance = 0;
  for (const p of bounds) {
    const v=p.clone().sub(target);
    const depth=v.dot(direction);
    distance=Math.max(distance,depth+Math.max(Math.abs(v.dot(right))/horizontal,Math.abs(v.dot(up))/vertical)/(focus ? .91 : .88));
  }
  return {target,cam:target.clone().addScaledVector(direction,distance)};
}
