// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { readTile, worldSnapshot } from "./worldAis.server";

function n(x: number): number[] {
  return x < 128 ? [x] : [(x & 127) + 128, ...n(Math.floor(x / 128))];
}
const field = (tag: number, buf: number[]) => [tag * 8 + 2, ...n(buf.length), ...buf];
const str = (tag: number, s: string) => field(tag, [...new TextEncoder().encode(s)]);
function tile(source = "aishub", age = 12, kind = "vessel") {
  const values = [kind,source,age,100,6,"private ship"];
  const props = ["kind","source","age_s","cog","sog","name"];
  const feature = [8,...n(123456780), ...field(2,props.flatMap((_,i)=>[i,i])),24,1,...field(4,[9,...n(4096),...n(4096)])];
  return new Uint8Array(field(3,[
    120,2,...str(1,"vessels"),...field(2,feature),
    ...props.flatMap(p=>str(3,p)),
    ...values.flatMap(v=>field(4,typeof v==="string"?str(1,v):[40,...n(v)])),
    40,...n(4096),
  ]));
}
afterEach(()=>vi.unstubAllGlobals());

describe("Open Waters map tiles",()=>{
  it("projects both hemispheres and removes stale or ineligible reports",()=>{
    expect(readTile(tile(),0,0)[0]?.v).toEqual({lat:79.17,lon:-135,cog:100,sog:6});
    expect(readTile(tile("udp:example"),3,3)[0]?.v.lat).toBe(-79.17);
    expect(readTile(tile("digitraffic",299),0,1,2)).toEqual([]);
    expect(readTile(tile("aisstream"),1,0)).toEqual([]);
    expect(readTile(tile("kystverket",1,"aton"),0,0)).toEqual([]);
    expect(()=>readTile(tile().slice(0,-1),1,0)).toThrow();
  });
  it("accepts partial results, deduplicates and never forwards identifiers",async()=>{
    const upstream=vi.fn().mockResolvedValueOnce(new Response("",{status:503}))
      .mockImplementation(async()=>new Response(tile()));
    vi.stubGlobal("fetch",upstream);
    const result=await worldSnapshot();
    expect(result.partial).toBe(true);
    expect(result.vessels).toHaveLength(1);
    expect(JSON.stringify(result)).not.toMatch(/123456780|private ship|mmsi/);
    expect(upstream).toHaveBeenCalledTimes(16);
    for(const [url,opts] of upstream.mock.calls){
      expect(url).toMatch(/^https:\/\/ais\.openwaters\.io\/v1\/vessels\/tiles\/2\/[0-3]\/[0-3]\?kind=vessel&max_age=5m$/);
      expect(Object.keys(opts.headers)).toEqual(["User-Agent"]);
    }
  });
  it("lets the server try the backup on empty tiles",async()=>{
    vi.stubGlobal("fetch",async()=>new Response(null,{status:204}));
    await expect(worldSnapshot()).rejects.toThrow();
  });
});
