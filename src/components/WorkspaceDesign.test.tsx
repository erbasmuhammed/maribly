import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { Route } from "@/routes/_authenticated/incidents";

vi.mock("@tanstack/react-router",()=>({
  createFileRoute:()=> (options:object)=>({options,useSearch:()=>({})}),
  Link:({children}:{children:ReactNode})=><a>{children}</a>
}));
vi.mock("@/lib/i18n",()=>({
  useI18n:()=>({lang:"en",t:(s:string)=>s}), useT:()=> (s:string)=>s, LOCALE:{en:"en-GB"}
}));
vi.mock("@/components/Headline",()=>({Headline:({title}:{title:string})=><span>{title}</span>}));
vi.mock("@/components/HistoricalArchive",()=>({HistoricalArchive:()=>null}));
vi.mock("@/components/intel/ItemList",()=>({ItemList:()=>null}));
vi.mock("@/components/Flag",()=>({EmptyState:()=>null,Skeleton:()=>null}));
vi.mock("@/lib/plain",()=>({shortSource:(s:string)=>s}));
vi.mock("@/lib/useFeed",()=>({useFeed:()=>({cards:[],components:[{id:"A",name:"Radar"}]})}));
vi.mock("@/lib/intel",()=>({
  feedClaims:()=>[],feedIncidents:()=>["Dock","Shipboard"].map((title,i)=>{
    const date=new Date(Date.now()-(i+1)*86400000).toISOString();
    const lead={item:{id:title,title,summary:"Example"}};
    return {lead,items:[lead],key:title,first:date,last:date,shore:!i,techniques:i?["T1234"]:[],
      parts:i?["A"]:[],sources:i?["Maritime journal","Station"]:["Bulletin"]};
  }),
}));
const Page=Route.options.component as ComponentType;
afterEach(()=>{cleanup();sessionStorage.removeItem("incident-window");});
it.each(["radar","T1234","station"])("filters incidents by %s and restores the list",query=>{
  render(<Page/>);
  fireEvent.change(screen.getByLabelText("Search incidents"),{target:{value:query}});
  expect(screen.queryByText("Dock")).toBeNull();
  expect(screen.getByText("Shipboard")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Reset filters"}));
  expect(screen.getByText("Dock")).toBeTruthy();
});
it("orders by distinct sources and restores date order",()=>{
  render(<Page/>);
  const titles=()=>Array.from(document.querySelectorAll(".desk-timeline summary a"),a=>a.textContent);
  expect(titles()).toEqual(["Dock","Shipboard"]);
  fireEvent.change(screen.getByLabelText("Sort"),{target:{value:"sources"}});
  expect(titles()).toEqual(["Shipboard","Dock"]);
  fireEvent.click(screen.getByRole("button",{name:"Reset filters"}));
  expect(titles()).toEqual(["Dock","Shipboard"]);
});
