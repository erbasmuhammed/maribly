import { describe, expect, it } from "vitest";
import { arxivEdition, gpsUrl, lwipTitle, paperKey, versionedTitle } from "./paperExamples";
import { collapseStories, storyIndex } from "./storyCards";
import type { FeedCard } from "./useFeed";

describe("Read-only paper examples", () => {
  const url = "https://www.cisa.gov/news-events/ics-advisories/icsa-26-265-01";
  it("recognises only the cited public advisory and exact GPS revision", () => {
    expect(paperKey({title:lwipTitle,url})).toBe("lwip");
    expect(paperKey({title:lwipTitle,url:url.replace("www.","")})).toBe("lwip");
    expect(paperKey({url:gpsUrl})).toBe("gps");
    expect(paperKey({url:gpsUrl.replace("v2","v1")})).toBeUndefined();
    expect(paperKey({title:"Another report",url})).toBeUndefined();
    for(const other of ["",url+"9",url.replace("cisa.gov","example.org"),url.replace("https:","http:")])
      expect(paperKey({title:lwipTitle,url:other})).toBeUndefined();
  });
  it("keeps all filtered editions reachable and shows the latest in the stream", () => {
    const make = (id:string,url:string)=>({item:{id,url,title:"A study",status:"done"}} as unknown as FeedCard);
    const v1=make("a",gpsUrl.replace("v2","v1")),v2=make("b",gpsUrl),other=make("c",gpsUrl.replace("37676","37677"));
    const list=[v1,other,v2];
    const index=storyIndex(list);
    expect(collapseStories(list,index).leads).toEqual([v2,other]);
    expect(collapseStories(list,index).also.get("b")).toEqual([v1]);
    expect(collapseStories([v1],index).leads).toEqual([v1]);
    expect(versionedTitle("GPS study",gpsUrl)).toBe("v2 · GPS study");
    expect(arxivEdition(url)).toBeUndefined();
  });
});
