import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { equipment, associate, normalizeEdition } from "./historicalArchive";

describe("Historical records",()=>{
  it("uses the complete 34-component architecture",()=>{
    const ship=JSON.parse(readFileSync("data/architecture.json","utf8"));
    expect(Object.keys(equipment)).toHaveLength(34);
    expect(Object.keys(equipment).sort()).toEqual(ship.components.map((c:{id:string})=>c.id).sort());
  });
  it("keeps reports of ship position and AIS distinct",()=>{
    expect(associate("2019_009","GPS spoofing").component_ids).toEqual(["1.3.4"]);
    expect(associate("2019_011","AIS spoofing").component_ids).toEqual(["1.3.2"]);
    expect(associate("2019_011","No equipment named").component_ids).toEqual([]);
  });
  it("does not turn a port, vendor or speculative control claim into ship evidence",()=>{
    expect(associate("2019_004","GPS failure on port cranes").component_ids).toEqual([]);
    expect(associate("2020_017","GPS supplier hit").component_ids).toEqual([]);
    expect(associate("2017_010","Alleged remote control").component_ids).toEqual([]);
    expect(associate("2022_061","Satellite communications provider").component_ids).toEqual([]);
  });
  it("does not propagate steering consequences or ECDIS to other components",()=>{
    expect(associate("1980_001","steering problems after ballast fault").component_ids).toEqual(["1.2.5"]);
    expect(associate("2020_018","ECDIS configuration").component_ids).toEqual(["1.3.1"]);
    expect(associate("2013_003","ENC error").component_ids).toEqual(["1.3.5"]);
  });
  it("rejects incomplete editions, duplicate IDs and untrusted links",()=>{
    const one={id:"2000_001",title:"2000 - Port - Test (XX)",content_html:"",url:"https://www.m-cert.fr/admiral/2000_001.html"};
    expect(()=>normalizeEdition({items:[one]})).toThrow();
    expect(()=>normalizeEdition({items:Array(473).fill(one)})).toThrow("Source record mismatch");
    expect(()=>normalizeEdition({items:Array(473).fill({...one,url:"https://example.org/"})})).toThrow("Source record mismatch");
  });
});
