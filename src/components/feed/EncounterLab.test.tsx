import {describe,it,expect} from "vitest";
import {render,screen,fireEvent,within} from "@testing-library/react";
import {EncounterLab} from "./EncounterLab";
import {ScenarioInstrument} from "./ScenarioInstrument";

describe("encounter review",()=>{
  it("uses branch-aware stages and a seven-step GNSS plot",()=>{
    const v=render(<ScenarioInstrument kind="ais_spoofing" branch="escalation" time={480}/>);
    expect(screen.getByLabelText("4 / 6")).toBeInTheDocument();
    v.rerender(<ScenarioInstrument kind="gnss_spoofing" branch="direct" time={840}/>);
    expect(screen.getByLabelText("7 / 7")).toBeInTheDocument();
  });
  it.each([
    ["chart_tampering","Grounding"],
    ["time_sync_replay","Near miss"],
    ["ais_spoofing","Head-on"],
  ] as const)("opens a comparison consistent with %s", (kind,label)=>{
    render(<EncounterLab kind={kind} choice={null}/>);
    fireEvent.click(screen.getByText("Scenario builder"));
    expect(screen.getByLabelText("Encounter")).toHaveDisplayValue(label);
  });
  it("compares the same instant, stops at contact and resets for a new layout",()=>{
    render(<EncounterLab kind="ais_spoofing" choice={null}/>);
    const slider=screen.getByRole("slider",{name:"Scenario time"});
    fireEvent.change(slider,{target:{value:"504"}});
    const plots=screen.getAllByRole("article");
    expect(plots).toHaveLength(3);
    expect(within(plots[1]!).getByText("Collision")).toBeInTheDocument();
    expect(within(plots[0]!).getByText("08:24")).toBeInTheDocument();
    expect(within(plots[2]!).getByText("08:24")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Scenario builder"));
    fireEvent.change(screen.getByLabelText("Encounter"),{target:{value:"port"}});
    expect(slider).toHaveValue("0");
    fireEvent.click(screen.getByRole("button",{name:"Present"}));
    fireEvent.keyDown(document,{key:"Escape"});
    expect(screen.getByRole("button",{name:"Present"})).toBeInTheDocument();
  });
});
