import {beforeEach,expect,it,vi} from "vitest";
import {refreshExtractions,type ExtractionRow} from "./data";
const mock=vi.hoisted(()=>({index:vi.fn(),fetch:vi.fn()}));
vi.mock("@/integrations/supabase/client",()=>({supabase:{from:()=>({select:()=>({order(){return this;},range:mock.index,in:mock.fetch})})}}));
const old={id:"old",updated_at:"v1"} as ExtractionRow;
beforeEach(()=>{vi.clearAllMocks();});
it("does not restore rows missing from the server or redownload stable rows",async()=>{
  mock.index.mockResolvedValue({data:[old],error:null});
  const result=await refreshExtractions([old,{...old,id:"removed"}]);
  expect(result).toEqual([old]);
  expect(mock.fetch).not.toHaveBeenCalled();
});
it("restores server ordering and refreshes changed versions",async()=>{
  const changed={...old,updated_at:"v2"},added={...old,id:"new"};
  mock.index.mockResolvedValue({data:[added,changed],error:null});
  mock.fetch.mockResolvedValue({data:[changed,added],error:null});
  expect(await refreshExtractions([old])).toEqual([added,changed]);
  expect(mock.fetch).toHaveBeenCalledWith("id",["new","old"]);
});
it("fails closed if the index fails",async()=>{
  mock.index.mockResolvedValue({data:null,error:{message:"unavailable"}});
  await expect(refreshExtractions([old])).rejects.toThrow("unavailable");
});