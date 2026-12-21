// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startReaderSession, endReaderSession, rememberVersions, previousVersions, versionWriter } from "./readerVersions";
import type { ExtractionRow } from "./data";

let stored = "";
const rows = [{id:"row-1", report_id:"example", updated_at:"v1", app_version:"v3", validated:{ttps:[]}, propagation:[]}] as unknown as ExtractionRow[];
beforeEach(()=>{
  stored="";
  vi.stubGlobal("sessionStorage",{
    setItem:(_:string,s:string)=>{stored=s;},getItem:()=>stored,removeItem:()=>{stored="";},
  });
  startReaderSession("account","session-one");
});
afterEach(()=>{endReaderSession();vi.unstubAllGlobals();});

describe("tab-local reader versions",()=>{
  it("round trips only the display projection, never raw output or credentials",async()=>{
    await rememberVersions([{...rows[0]!,raw:"discard",content:"discard"} as ExtractionRow],1);
    expect(stored.length).toBeGreaterThan(20);
    expect(stored).not.toMatch(/row-1|session-one|example|account/);
    startReaderSession("account","session-one");
    expect(await previousVersions(2)).toEqual(rows);
    expect(await previousVersions(300001)).toBeUndefined();
    expect(stored).toBe("");
  });
  it("does not reuse another account, another session or a modified snapshot",async()=>{
    await rememberVersions(rows);
    startReaderSession("other","session-one");
    expect(await previousVersions()).toBeUndefined();
    startReaderSession("account","rotated");
    expect(await previousVersions()).toBeUndefined();
    startReaderSession("account","session-one");
    const [ts,iv,cipher]=JSON.parse(stored);
    stored=JSON.stringify([ts-1,iv,cipher]);
    expect(await previousVersions()).toBeUndefined();
  });
  it("cancels outstanding writes and clears on logout",async()=>{
    const writer=versionWriter();
    const pending=rememberVersions(rows);
    endReaderSession();
    await pending;
    await rememberVersions(rows);
    startReaderSession("other","another");
    writer(rows);
    expect(stored).toBe("");
    expect(await previousVersions()).toBeUndefined();
  });
});
