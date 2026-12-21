import { readFileSync } from "node:fs";
import { topicFilter, topicGroup } from "@/lib/topicFilter";
import { describe, expect, it } from "vitest";
import { isPaperSource } from "@/lib/feedViews";
import { isOpenLicenceSource } from "@/lib/demo";

describe("academic sources", () => {
  it("treats arXiv and the academic category as papers", () => {
    expect(isPaperSource({ kind: "arxiv", category: "" })).toBe(true);
    expect(isPaperSource({ kind: "rss", category: "G · Academic papers" })).toBe(true);
    expect(isPaperSource({ kind: "rss", category: "Research" })).toBe(true);
    expect(isPaperSource({ kind: "rss", category: "E · General threat research" })).toBe(false);
    expect(isPaperSource(undefined)).toBe(false);
  });
  it("lets demo installs fetch arXiv metadata", () => {
    expect(isOpenLicenceSource("https://export.arxiv.org/api/query?search_query=all:maritime")).toBe(true);
  });
});

describe("Maritime publisher feeds", () => {
  it("requires a maritime subject in the mixed freight feed",()=>{
    const source={url:"https://theloadstar.com/feed/",category:"B · Maritime",kind:"rss"};
    const group=topicGroup(source)!;
    expect(topicFilter("Ransomware disrupts an air cargo operator",group).pass).toBe(false);
    expect(topicFilter("Ransomware disrupts a container terminal",group).pass).toBe(true);
  });
  it("keeps live setup and seed data aligned, scoped and free of duplicates", () => {
    const sources = JSON.parse(readFileSync("data/sources.json","utf8")) as {
      url:string; name:string; category:string; content_policy:string; kind:string; schedule_hours:number
    }[];
    const migration = readFileSync("db/migrations/20261218223000_maritime_publisher_feeds.sql","utf8");
    const additions=sources.filter(s=>migration.includes("'"+s.url+"'"));
    expect(additions).toHaveLength(12);
    for(const s of additions){
      expect(sources.filter(x=>x.url.replace(/\/$/,"")===s.url.replace(/\/$/,"") || x.name===s.name)).toHaveLength(1);
      expect(migration).toContain("('"+s.name+"','"+s.url+"',"+s.schedule_hours+",'"+s.category+"')");
      const url=new URL(s.url);
      expect([url.protocol,url.username,url.password]).toEqual(["https:","",""]);
      expect([s.kind,s.content_policy]).toEqual(["rss","summary"]);
      expect(["maritime_news","gnss_news","security_news"]).toContain(topicGroup(s));
    }
  });
});
