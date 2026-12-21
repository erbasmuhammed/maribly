const DAY=86400_000;
export function incidentPeriod<T extends {date:string}>(all:readonly T[], end:number, days:number, step:number){
  const start=end-days*DAY;
  const cutoff=start+(end-start)*Math.max(0,Math.min(1,step/12));
  const now:T[]=[], previous:T[]=[], bins=Array<number>(12).fill(0);
  for(const item of all){
    const time=Date.parse(item.date);
    if(time>=start&&time<=end){
      const index=Math.min(11,Math.floor(12*(time-start)/(days*DAY)));
      bins[index]=bins[index]!+1;
      if(step>0 && time<=cutoff)now.push(item);
    }else if(time>=start-days*DAY&&time<start) previous.push(item);
  }
  return {start,cutoff,now,previous,bins};
}
