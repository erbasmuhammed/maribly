import { download } from "./download";

// Keep the exported sRGB palette independent of CSS variables, browser zoom and dark mode.
const ink = "#112c42";
const cell: Record<string, string> = {
  covered:"#80dbc1", gap:"#ffc67d", equivalent:"#8bd9ee", quiet:"#bac9d9", none:"#edf2f6",
};
const layer: Record<string, string> = {
  "Layer 1":"#185caa", "Layer 2":"#00766f", "Layer 3":"#7351b8",
};
const accents: Record<string, string> = {
  "fill-primary":"#005e72", "fill-warning-foreground":"#865000", "fill-destructive":"#a02c27",
};

// Component labels may share the same preferred position. Only move their text,
// keeping every measured point exactly where it is on the axes.
type Bounds = {left:number; top:number; right:number; bottom:number};
function placeLabels(chart:SVGSVGElement) {
  const dots=Array.from(chart.querySelectorAll("circle[data-layer]")).map(node=>({
    node, x:Number(node.getAttribute("cx")), y:Number(node.getAttribute("cy")), r:Number(node.getAttribute("r")),
  }));
  if(!dots.length) return;
  const occupied:Bounds[]=dots.map(({x,y,r})=>({left:x-r-2,right:x+r+2,top:y-r-2,bottom:y+r+2}));
  for (const label of chart.querySelectorAll(":scope > text")) {
    const x=Number(label.getAttribute("x")),y=Number(label.getAttribute("y"));
    const w=(label.textContent?.length??0)*7.5;
    const left=label.getAttribute("text-anchor")==="end"?x-w:x;
    occupied.push({left:left-3,right:left+w+3,top:y-13,bottom:y+4});
  }
  for(const {node,x,y,r} of dots) {
    const text=node.closest("g")?.querySelector("text");
    if(!text) continue;
    const w=Math.ceil((text.textContent?.length??0)*6.3)+4;
    const side=x>595?-1:1;
    let best:Bounds|undefined, distance=Infinity;
    for(let rise=-120;rise<=120;rise+=15){
      for(const sign of [side,-side]) for(let gap=4;gap<126;gap+=12) {
        const cost=Math.hypot(gap, rise);
        if(cost>=distance) continue;
        const left=sign===1?x+r+gap:x-r-gap-w, top=y+rise-7;
        const right=left+w, bottom=top+14;
        if(left<58 || right>694 || top<25 || bottom>390) continue;
        if(occupied.some(b=>left<b.right && right>b.left && top<b.bottom && bottom>b.top)) continue;
        best={left,right,top,bottom}; distance=cost;
      }
    }
    if(!best) continue;
    occupied.push(best);
    const tx=(best.left+best.right)/2, ty=best.top+7;
    text.setAttribute("text-anchor","middle");
    text.setAttribute("x",String(tx)); text.setAttribute("y",String(ty+3.5));
    const backing=document.createElementNS(chart.namespaceURI,"rect");
    backing.setAttribute("x",String(best.left));backing.setAttribute("y",String(best.top+1));
    backing.setAttribute("width",String(w));backing.setAttribute("height","12");
    text.before(backing);
    if(distance>9){
      const line=document.createElementNS(chart.namespaceURI,"line");
      line.setAttribute("x1",String(x));line.setAttribute("y1",String(y));
      line.setAttribute("x2",String(x<tx?best.left:best.right));line.setAttribute("y2",String(ty));
      line.setAttribute("stroke-width","0.8");
      chart.insertBefore(line,chart.querySelector("g"));
    }
  }
}

export function svgString(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const box = svg.getAttribute("viewBox")?.trim().split(/[ ,]+/).map(Number);
  const width = Math.max(1, box?.[2] || svg.clientWidth);
  const height = Math.max(1, box?.[3] || svg.clientHeight);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("font-family", "Arial, Helvetica, sans-serif");
  clone.setAttribute("fill", ink);
  placeLabels(clone);
  const measure=typeof CanvasRenderingContext2D!=="undefined" ? document.createElement("canvas").getContext("2d") : null;
  for (const el of [clone, ...clone.querySelectorAll("*")]) {
    const cls = el.classList;
    const state = el.getAttribute("data-cell");
    const level = el.getAttribute("data-layer");
    if (el.localName === "text") {
      const accent = Array.from(cls).find(c => accents[c]);
      el.setAttribute("fill", accent ? accents[accent]! : ink);
      el.setAttribute("fill-opacity","1");
      el.setAttribute("opacity","1");
      el.setAttribute("font-size", el.getAttribute("font-size") || (cls.contains("text-[10px]") ? "10" : "12"));
      if (cls.contains("font-semibold")) el.setAttribute("font-weight","bold");
      const tile=el.parentElement?.querySelector(":scope > rect[data-cell]");
      if(tile && measure){
        const space=Number(tile.getAttribute("width"))-16;
        const size=Number(el.getAttribute("font-size"));
        measure.font=(el.getAttribute("font-weight") || "normal")+" "+size+"px Arial";
        const length=measure.measureText(el.textContent??"").width;
        if(length>space && space>0) el.setAttribute("font-size",String(size*space/length));
      }
    } else if (state) {
      el.setAttribute("fill", cell[state] ?? cell["none"]!);
      el.setAttribute("stroke", "#92a9ba");
    } else if (level) {
      el.setAttribute("fill", layer[level] ?? "#495c70");
      el.setAttribute("stroke","#ffffff");
      el.setAttribute("fill-opacity","0.9");
    } else if (el.localName === "rect" && !el.getAttribute("fill")?.startsWith("url(")) {
      el.setAttribute("fill", cls.contains("fill-secondary") ? "#dae9f3" : "#ffffff");
      if (cls.contains("stroke-border")) el.setAttribute("stroke","#9baebd");
    } else if (el.localName === "line") {
      el.setAttribute("stroke",el.closest("pattern") ? "#69b1c9" : "#4d667a");
      if (el.closest("pattern")) el.setAttribute("stroke-opacity","0.65");
    }
    // Inline style wins over presentation attributes, even in a standalone SVG.
    for(const attr of ["class","style","tabindex","data-layer"]) el.removeAttribute(attr);
  }
  for(const tile of clone.querySelectorAll("[data-cell]")) tile.removeAttribute("data-cell");
  const rect = document.createElementNS("http://www.w3.org/2000/svg","rect");
  rect.setAttribute("width","100%");
  rect.setAttribute("height","100%");
  rect.setAttribute("fill","#ffffff");
  clone.prepend(rect);
  return { xml: new XMLSerializer().serializeToString(clone), width, height };
}
export function exportSvg(svg: SVGSVGElement, name: string) { download(`${name}.svg`, svgString(svg).xml, "image/svg+xml"); }
export async function exportPng(svg: SVGSVGElement, name: string, scale = 3) {
  const {xml,width,height} = svgString(svg);
  // Limit memory on tall Enterprise grids without cropping any column or row.
  const factor = Math.min(scale, 16384/width, 16384/height, Math.sqrt(16000000/(width*height)));
  const img = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  try {
    img.src=url;
    await img.decode();
    const c=document.createElement("canvas");
    c.width=Math.ceil(width*factor); c.height=Math.ceil(height*factor);
    const ctx=c.getContext("2d");
    if(!ctx) return exportSvg(svg,name);
    ctx.fillStyle="#ffffff"; ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(img,0,0,c.width,c.height);
    const png=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,"image/png"));
    if(png) download(name+".png",png,"image/png");
    else exportSvg(svg,name);
  } catch { exportSvg(svg,name); }
  finally { URL.revokeObjectURL(url); }
}
