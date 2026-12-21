import { download } from "./download";

// Embed a locally rendered A4 sheet so the user's installed fonts cover all interface languages.
// The print stylesheet provides the selectable text alternative.
export function packagePdf(jpeg:Uint8Array,width:number,height:number, landscape=false){
  const blocks:Uint8Array[]=[];
  const offsets=[0];
  let length=0;
  const append=(a:Uint8Array)=>{blocks.push(a); length+=a.length;};
  const text=(s:string)=>append(new TextEncoder().encode(s));
  const object=(s:string)=>{offsets.push(length);text(offsets.length-1+" 0 obj\n"+s+"\nendobj\n");};
  text("%PDF-1.4\n%âãÏÓ\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
  const page=landscape?"842 595":"595 842";
  object("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+page+"] /Resources << /XObject << /PageImage 5 0 R >> >> /Contents 4 0 R >>");
  const paint="q "+(landscape?"842 0 0 595":"595 0 0 842")+" 0 0 cm /PageImage Do Q\n";
  object("<< /Length "+paint.length+" >>\nstream\n"+paint+"endstream");
  offsets.push(length);
  text("5 0 obj\n<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /Width "+width+" /Height "+height+" /BitsPerComponent 8 /Filter /DCTDecode /Length "+jpeg.length+" >>\nstream\n");
  append(jpeg);text("\nendstream\nendobj\n");
  const start=length;
  text("xref\n0 6\n0000000000 65535 f \n");
  for(const n of offsets.slice(1))text(String(n).padStart(10,"0")+" 00000 n \n");
  text("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n");
  const bytes=new Uint8Array(length);
  let pos=0; for(const b of blocks){bytes.set(b,pos);pos+=b.length;}
  return bytes.buffer;
}
type Digest={period:string;heading:string;stats:string;note:string;rows:{headline:string;meta:string;action:string;urgent:boolean}[]};
export function weeklyPdf(d:Digest){
  const c=document.createElement("canvas");
  c.width=1785;c.height=2526;
  const ctx=c.getContext("2d");
  if(!ctx){window.print();return;}
  ctx.scale(3,3);
  const rect=(x:number,y:number,w:number,h:number,fill:string)=>{ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);};
  const label=(s:string,x:number,y:number,size:number,color:string,bold=false,width=515,lines=1)=>{
    ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif";ctx.fillStyle=color;
    let rest=s.replace(/\s+/g," ").trim().slice(0,2000);
    for(let i=0;i<lines&&rest;i++){
      let row=rest;
      if(ctx.measureText(rest).width>width){
        let l=0,h=rest.length;
        while(h-l>1){const m=(l+h)>>1;if(ctx.measureText(rest.slice(0,m)+"…").width>width)h=m;else l=m;}
        const n=rest.lastIndexOf(" ",l);
        row=rest.slice(0,n>l*.55?n:l);
      }
      rest=rest.slice(row.length).trim();
      ctx.fillText(row+(rest&&i===lines-1?"…":""),x,y+i*(size+3),width);
    }
  };
  const navy="#102b42",teal="#005765",slate="#29435a";
  rect(0,0,595,842,"#ffffff");rect(38,118,519,2,teal);
  label("MARIBLY    /    "+d.period,38,33,11,teal,true);
  label(d.heading,38,70,25,navy,true);
  label(d.stats,38,98,11,slate);
  d.rows.slice(0,5).forEach((r,i)=>{
    const y=151+i*122;
    rect(38,y,3,95,r.urgent?"#da633f":"#1d9196");
    label("0"+(i+1)+"    "+r.meta,53,y+10,10,teal,true,494);
    label(r.headline,53,y+33,13,navy,true,494,2);
    label(r.action,53,y+70,11,slate,false,494,2);
    rect(38,y+107,519,.55,"#ccdae3");
  });
  rect(38,773,519,.8,"#9fb5c2");label(d.note,38,792,10,slate,false,513,2);
  label("maribly.com   /   01",38,825,10,teal,true);
  const raw=atob(c.toDataURL("image/jpeg",.95).split(",")[1]!);
  const pdf=packagePdf(Uint8Array.from(raw,x=>x.charCodeAt(0)),c.width,c.height);
  download("weekly-brief.pdf",pdf,"application/pdf");
}
