import { describe, expect, it } from "vitest";
import { groupStories, stem, type StoryDoc } from "./stories";

const d = (id: string, source: string, date: string, title: string, summary: string, eligible = true): StoryDoc => ({ id, source, date, title, summary, eligible });
const maersk = [
  d("m1", "Splash247", "2026-11-13T05:00:00Z", "Maersk’s cyber breach is a warning for every secondhand ship sale", "Maersk confirmed that attackers accessed a legacy system inherited through an acquisition. The case highlights cybersecurity risks associated with integrating secondhand vessels or acquired systems."),
  d("m2", "The Record", "2026-11-12T20:00:00Z", "Shipping giant Maersk says recent cyber incident affected legacy system", "Shipping giant Maersk reported a cyber incident affecting a legacy system. This event highlights ongoing cybersecurity challenges within major maritime organizations on shore."),
  d("m3", "Riviera", "2026-11-12T18:00:00Z", "Maersk confirms cyber attack on 'local legacy system'", "Maersk reported a cyber intrusion targeting a local legacy system. Investigation ongoing, no sensitive data disclosed. Impacts the company's shore-side IT environment."),
  d("m4", "Seatrade Maritime News", "2026-11-12T16:00:00Z", "Maersk hit by ransomware cyber-attack", "Danish carrier Maersk Line confirmed a security breach via a legacy platform from the acquisition of LF Logistics. The incident involved ransomware affecting the shipping company."),
  d("m5", "Marine Insight", "2026-11-12T15:00:00Z", "World’s Second-Largest Container Line Maersk Confirms Cybersecurity Incident Involving Data Theft", "Shipping company Maersk confirmed a cybersecurity incident where an attacker gained unauthorized access to a local legacy system and extracted data. The breach highlights ongoing risks to maritime corporate infrastructure."),
];
const others = [
  d("w1", "Windward blog", "2026-11-04T10:00:00Z", "Seven Shadow Fleet Tankers Spoof AIS to Hide Novorossiysk Voyages", "Sanctioned Russian shadow fleet tankers routinely manipulated AIS transmissions to hide their voyages near Novorossiysk. The vessels falsely claimed positions near the Bosphorus entrance using spoofed data."),
  d("w2", "Windward blog", "2026-11-01T10:00:00Z", "GPS Jamming in Contested Waters Demands an All-Source Operational Maritime Picture", "GPS jamming has become a routine operational challenge in contested maritime waters, impacting thousands of vessels worldwide. Windward says all-source data keeps the picture."),
  d("f1", "Marine Technology News", "2026-10-30T10:00:00Z", "Fugro Arms Survey Fleet Against GPS Jamming After $28M Earnings Hit", "Fugro reported financial losses due to GPS jamming disruptions affecting its survey fleet operations. The company is arming its survey fleet against such navigation threats."),
  d("g1", "Inside GNSS", "2026-10-21T10:00:00Z", "GNSS Interference Reshaping the Baltic Signal Environment", "Persistent GNSS interference is reshaping the signal environment on NATO's eastern flank. Ground-station data analysis reveals ongoing disruptions affecting maritime navigation systems in the Baltic."),
  d("g2", "Resilient Navigation and Timing Foundation", "2026-10-22T10:00:00Z", "Baltic ferry operators report GNSS interference near Kaliningrad", "Ferry operators in the Baltic report GNSS interference affecting navigation systems. Crews switched to radar and visual fixes."),
  d("e1", "Inside GNSS", "2026-11-11T10:00:00Z", "ESA Adds Four Galileo G2 Satellites, Funds Norwegian Work on Jamming and Spoofing Resilience", "ESA ordered four more Galileo satellites and funded work on jamming resilience."),
  d("e2", "Resilient Navigation and Timing Foundation", "2026-11-12T10:00:00Z", "Canada Opens Formal Talks on Galileo Access as Arctic GPS Accuracy Degrades", "Canada began talks on access to Galileo services as GPS accuracy degrades in the Arctic."),
];

describe("groupStories", () => {
  const all = [...maersk, ...others];
  const stories = groupStories(all, (x) => x);
  const of = (id: string) => stories.find((s) => s.items.some((i) => i.id === id))!.items.map((i) => i.id).sort();

  it("puts five outlets' reports of one company incident into one story", () => {
    expect(of("m1")).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  });
  it("keeps different stories apart: same outlet, same sea, same technology or same satellite system is not enough", () => {
    for (const id of ["w1", "w2", "f1", "g1", "g2", "e1", "e2"]) expect(of(id), id).toEqual([id]);
    expect(stories).toHaveLength(8);
  });
  it("keeps the order of the first report of each story and lets the caller pick the lead", () => {
    expect(stories[0]!.lead.id).toBe("m1");
    const led = groupStories(all, (x) => x, (g) => g.find((x) => x.id === "m5") ?? g[0]!);
    expect(led[0]).toMatchObject({ key: "m5", lead: { id: "m5" } });
    expect(led[0]!.items).toHaveLength(5);
  });
  it("still groups near-identical titles within ten days, as the Incidents page always did", () => {
    const s = groupStories([d("a", "gCaptain", "2026-11-01T00:00:00Z", "Port of Lisbon hit by ransomware attack", ""), d("b", "Splash247", "2026-11-06T00:00:00Z", "Ransomware attack hits Port of Lisbon", "")], (x) => x);
    expect(s).toHaveLength(1);
  });
  it("does not group items that are not eligible, or reports more than four days apart that only share a name", () => {
    const adv = [d("s1", "CISA", "2026-11-12T00:00:00Z", "Siemens SIMATIC S7-1500 CPU", "Siemens SIMATIC vulnerability in the web server.", false), d("s2", "CERT@VDE", "2026-11-12T00:00:00Z", "Siemens SIMATIC S7 PLCs Web Server", "Siemens SIMATIC vulnerability in the web server.", false)];
    expect(groupStories(adv, (x) => x)).toHaveLength(2);
    const late = d("m9", "gCaptain", "2026-11-25T00:00:00Z", "Maersk restores legacy system after cyber incident", "Maersk said the legacy system is back after the cyber incident.");
    expect(groupStories([...maersk, late], (x) => x).find((s) => s.items.some((i) => i.id === "m9"))!.items).toHaveLength(1);
  });
  it("groups a large burst about one organisation, but not a name that titles carry all the time", () => {
    const burst = [
      ...maersk,
      d("b1", "BleepingComputer", "2026-11-13T08:00:00Z", "Maersk confirms data breach as WhiteArmor ransomware demands $5 million", "Maersk confirmed a data breach after the WhiteArmor ransomware group demanded $5 million."),
      d("b2", "Security Affairs", "2026-11-13T09:00:00Z", "Maersk investigates legacy-system breach after WhiteArmor ransomware group claims 100GB logistics data theft", "Maersk is investigating a breach of a legacy system. The WhiteArmor ransomware group claims data theft."),
      d("b3", "Infosecurity Magazine", "2026-11-13T10:00:00Z", "Maersk Reveals Data Breach as Extortion Group Demands $5m", "Shipping company Maersk revealed a data breach. An extortion group demands payment for the stolen data."),
      d("b4", "SecurityWeek", "2026-11-13T11:00:00Z", "Maersk Confirms Data Theft Amid $5 Million Extortion Attempt", "Maersk confirmed data theft from a legacy system amid an extortion attempt."),
      d("b5", "gCaptain", "2026-11-13T12:00:00Z", "Maersk says legacy system breached in cyber incident", "Maersk said a legacy system was breached in a cyber incident; operations continue."),
    ];
    const st = groupStories(burst, (x) => x);
    expect(st).toHaveLength(1);
    expect(st[0]!.items).toHaveLength(10);
    // "Houthi" is in a title every few days for months: sharing it does not make two reports one story.
    const always = Array.from({ length: 12 }, (_, i) => d(`h${i}`, `Outlet ${i}`, new Date(Date.parse("2026-08-01T00:00:00Z") + i * 9 * 86400e3).toISOString(), `Houthi statement number ${i} on Red Sea traffic`, `The Houthi movement issued statement ${i}.`));
    const pair = [d("p1", "Splash247", "2026-11-12T00:00:00Z", "Houthi forces jam ship navigation signals", "Ships reported that Houthi forces jammed navigation signals near Hodeidah."), d("p2", "gCaptain", "2026-11-13T00:00:00Z", "Tanker reports spoofed signals; Houthi involvement unclear", "A tanker reported spoofed navigation signals; Houthi involvement is unclear.")];
    const g = groupStories([...always, ...pair], (x) => x);
    expect(g.find((x) => x.items.some((i) => i.id === "p1"))!.items).toHaveLength(1);
  });
  it("stems word forms alike", () => {
    expect([stem("confirmed"), stem("confirms"), stem("Maersk’s"), stem("cyber-attack"), stem("Cybersecurity"), stem("shipping"), stem("systems")]).toEqual(["confirm", "confirm", "maersk", "cyber", "cyber", "ship", "system"]);
  });
});
