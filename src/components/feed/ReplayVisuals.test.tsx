import {describe,it,expect} from "vitest";
import {renderToStaticMarkup as render} from "react-dom/server";
import {SCENARIO_KINDS,scenarioDefinition,scenarioState,scenarioSteps,type ScenarioKind} from "@/lib/scenario";
import {scenarioExperience} from "@/lib/scenarioExperience";
import {ReplayGauge} from "./ReplayGauge";
import {ScenarioInstrument} from "./ScenarioInstrument";

const scene=(kind:ScenarioKind,time:number)=>render(<ScenarioInstrument kind={kind} time={time} branch="direct"/>);
describe("Replay visuals",()=>{
  it.each(SCENARIO_KINDS)("keeps %s in sync at every stage and on backward seeks",kind=>{
    const beats=scenarioSteps(kind,id=>id),frames=beats.map(({at},index)=>{
      const svg=scene(kind,at);
      expect(svg).toContain('data-stage="'+(index+1)+'"');
      expect(svg).not.toMatch(/NaN|Infinity|Authorized output/);
      if(scenarioExperience(kind).view==="sea"){
        const gauge=render(<ReplayGauge kind={kind} state={scenarioState(kind,at)} stage={index}/>);
        expect(gauge).toContain('data-kind="'+kind+'"');
        expect(gauge).not.toMatch(/NaN|Infinity/);
      }
      return svg;
    });
    expect(scene(kind,0)).toEqual(frames[0]);
    expect(beats.at(-1)?.at).toEqual(scenarioDefinition(kind).duration);
  });
  it("distinguishes altered inputs, rules and service queues",()=>{
    expect(scene("chart_tampering",500)).toContain("Hazard hidden");
    expect(scene("route_planner_tampering",500)).toContain("Rule changed");
    expect(scene("service_denial",500)).toContain("Missed responses");
    expect(scene("ai_resource_exhaustion",500)).toContain("GPU 1");
    expect(scene("ransomware",500)).toContain("Locked");
  });
  it("changes the delivered value and trigger on the relevant beat",()=>{
    const third=(kind:ScenarioKind)=>scenarioSteps(kind,id=>id)[2]!.at;
    expect(scene("model_backdoor",third("model_backdoor"))).not.toContain("Absent / dormant");
    expect(scene("data_tampering",third("data_tampering"))).toContain("Delivered value: 020");
    expect(scene("agent_tool_abuse",third("agent_tool_abuse"))).toContain("Pending");
  });
});
