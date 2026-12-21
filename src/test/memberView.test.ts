import { afterEach, describe, expect, it, vi } from "vitest";
import { accessMode, canExport, isMemberView, setAccess, subscribeAccess } from "@/lib/accessMode";
import type { Validated } from "@/lib/analysis";
import { projectAnalysis, gate } from "@/lib/memberView.server";

const {rpc, headers}=vi.hoisted(()=>({rpc:vi.fn(),headers:new Map<string,string>()}));
vi.mock("@/lib/db.server",()=>({serverDb:()=>({rpc})}));
vi.mock("@tanstack/react-start/server",()=>({getRequest:()=>({headers}),setResponseHeader:vi.fn()}));

describe("Shared workspace",()=>{
  afterEach(()=>{setAccess("pending"); headers.clear();rpc.mockReset();});
  it("only allows downloads in owner mode",()=>{
    expect(canExport()).toBe(false);
    setAccess("owner");
    expect(canExport()).toBe(true);
    setAccess("member");
    expect(isMemberView()).toBe(true);
    expect(canExport()).toBe(false);
  });
  it("tracks the preview across navigation and notifies the account menu when it ends",()=>{
    const changed=vi.fn();
    const stop=subscribeAccess(changed);
    setAccess("preview");
    expect(isMemberView()).toBe(true);
    expect(canExport()).toBe(false);
    expect(accessMode()).toBe("preview");
    setAccess("owner");
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    expect(canExport()).toBe(true);
  });
  it("keeps the preview read-only while checking the account again",()=>{
    vi.stubGlobal("sessionStorage",{getItem:()=> "1"});
    try {
      setAccess("pending");
      expect(isMemberView()).toBe(true);
      expect(canExport()).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
  it("limits supporting evidence to the individual article and removes internal fields",()=>{
    const v={direct_components:[{component_id:"GNSS",evidence_text:"passage",rationale:"why",raw:"private"}],
      ttps:[{id:"T1234",evidence_text:"passage",rationale:"why",debug:"private"}],
      cves:[],threat_actors:[],malware:[],affected_technologies:[],notes:"private"} as unknown as Validated;
    const index=projectAnalysis(v,false),detail=projectAnalysis(v,true);
    expect(index.direct_components[0]!.component_id).toBe("GNSS");
    expect(JSON.stringify(index)).not.toMatch(/passage|why|private/);
    expect(detail.ttps[0]!.evidence_text).toBe("passage");
    expect(JSON.stringify(detail)).not.toContain("private");
  });
  it("fails closed for missing browser context, denied accounts and database errors",async()=>{
    await expect(gate("user","navigation")).rejects.toMatchObject({status:403});
    expect(rpc).not.toHaveBeenCalled();
    headers.set("sec-fetch-site","same-origin");headers.set("sec-fetch-dest","empty");
    rpc.mockResolvedValueOnce({data:false}).mockResolvedValueOnce({data:true,error:"db"}).mockResolvedValueOnce({data:true});
    await expect(gate("user","article")).rejects.toMatchObject({status:429});
    await expect(gate("user","article")).rejects.toMatchObject({status:429});
    await expect(gate("user","article")).resolves.toBeUndefined();
    expect(rpc).toHaveBeenLastCalledWith("maribly_view_gate",{account_id:"user",scope_name:"article"});
  });
});
