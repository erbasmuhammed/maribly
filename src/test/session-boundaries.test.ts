// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifySupabaseRequest } from "@/integrations/supabase/request-auth.server";

const { claims, factors } = vi.hoisted(()=>({claims:vi.fn(), factors:vi.fn()}));
vi.mock("@supabase/supabase-js",()=>({createClient:()=>({auth:{getClaims:claims}})}));
vi.mock("@/integrations/supabase/client.server",()=>({
  supabaseAdmin:{auth:{admin:{mfa:{listFactors:factors}}}}
}));
const local = new Request("https://example.test/",{headers:{authorization:"Bearer local.test.only"}});
beforeEach(()=>{
  vi.stubEnv("SUPABASE_URL","https://example.test");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","test");
  claims.mockResolvedValue({data:{claims:{sub:"fixture",aal:"aal1"}}});
});
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
describe("Session checks without a live account",()=>{
  it("requires authentication",async()=>{
    await expect(verifySupabaseRequest(undefined)).rejects.toMatchObject({status:401});
    expect(claims).not.toHaveBeenCalled();
  });
  it("stops a request when the factor service is unavailable",async()=>{
    claims.mockResolvedValueOnce({data:{claims:{sub:"unavailable",aal:"aal1"}}});
    factors.mockResolvedValue({data:null,error:new Error("offline")});
    await expect(verifySupabaseRequest(local)).rejects.toThrow("Unable to verify");
  });
  it("does not interpret missing factor data as an unenrolled account",async()=>{
    factors.mockResolvedValue({data:{},error:null});
    await expect(verifySupabaseRequest(local,true)).rejects.toThrow("Unable to verify");
  });
  it("checks again for protected calls after enrolment",async()=>{
    factors.mockResolvedValueOnce({data:{factors:[]}}).mockResolvedValueOnce({data:{factors:[{status:"verified"}]}});
    await expect(verifySupabaseRequest(local,true)).resolves.toMatchObject({userId:"fixture"});
    await expect(verifySupabaseRequest(local,true)).rejects.toMatchObject({status:403});
    expect(factors).toHaveBeenCalledTimes(2);
  });
  it("accepts a verified second step without a factor lookup",async()=>{
    claims.mockResolvedValue({data:{claims:{sub:"fixture",aal:"aal2"}}});
    await expect(verifySupabaseRequest(local,true)).resolves.toMatchObject({userId:"fixture"});
    expect(factors).not.toHaveBeenCalled();
  });
});
