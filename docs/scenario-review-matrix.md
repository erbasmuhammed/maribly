# Scenario review matrix

All 39 families have an explicit mechanism, trust boundary, direct consequence and timing profile. There are 22 instrument motifs and 24 optional additional-failure branches. The original GNSS worst-case collision remains part of its direct training timeline.

| # | Family | Instrument | Default view | Direct consequence | Optional branch |
|---|---|---|---|---|---|
| 1 | gnss_spoofing | position | sea | The original worst-case replay ends in contact with the oncoming vessel. | No physical escalation |
| 2 | gnss_jamming | position | sea | The vessel slows instead of pretending its last fix is current. | grounding |
| 3 | ais_spoofing | traffic | sea | A false target induces an unnecessary avoidance turn. | collision |
| 4 | ais_disruption | traffic | sea | Traffic identities become stale; the vessel reduces speed. | near_miss |
| 5 | radar_deception | radar | sea | Avoidance follows a displaced echo and makes the wrong turn. | collision |
| 6 | sensor_disruption | vision | sea | The ship enters a slower degraded mode with a visibly reduced sensing sector. | near_miss |
| 7 | sensor_spoofing | fusion | sea | The actual track bends away from the approved track. | grounding |
| 8 | communication_denial | link | sea | The vessel slows under its assumed local lost-link procedure. | No physical escalation |
| 9 | communication_interception | privacy | system | Operational messages are exposed while the vessel keeps its course. | No physical escalation |
| 10 | remote_control_takeover | helm | sea | The helm follows a different course demand. | collision |
| 11 | propulsion_tampering | engine | sea | The vessel loses headway; it does not stop instantly. | grounding |
| 12 | steering_tampering | helm | sea | The ship follows a sustained curved track. | grounding |
| 13 | chart_tampering | chart | system | The proposed route intersects an independently marked shallow area. | grounding |
| 14 | ml_evasion | vision | system | A vessel is missed in the perception output. | collision |
| 15 | model_poisoning | model | system | A newly deployed model gives systematically unsafe classifications. | near_miss |
| 16 | model_backdoor | model | system | Only the triggered input suppresses the vessel detection. | collision |
| 17 | prompt_injection | document | system | The assistant follows an injected task instead of the authorized question. | No physical escalation |
| 18 | data_tampering | pipeline | system | Decision support consumes the altered value. | near_miss |
| 19 | ransomware | queue | system | The affected workflow stops while independent local control can remain active. | stop |
| 20 | credential_compromise | identity | system | An attacker gains the assumed account scope; actuator access is not implied. | No physical escalation |
| 21 | data_exfiltration | privacy | system | Information leaves the ship's trusted environment; course and speed remain normal. | No physical escalation |
| 22 | supply_chain_compromise | update | system | An attacker-influenced update is installed; its later payload is not assumed. | No physical escalation |
| 23 | firmware_tampering | firmware | system | Controller output loses assurance without identifying an unstated payload. | near_miss |
| 24 | service_denial | queue | system | The affected service misses its response deadline. | stop |
| 25 | system_compromise | pipeline | system | The component needs validation; neither steering takeover nor data theft is invented. | No physical escalation |
| 26 | communication_spoofing | link | system | The message's authority is unverified; the receiving radio is not assumed compromised. | No physical escalation |
| 27 | control_loss | helm | sea | The vessel continues on the held course instead of responding to the operator. | grounding |
| 28 | model_extraction | privacy | system | Model knowledge is approximated outside the ship; vessel control stays unchanged. | No physical escalation |
| 29 | training_data_inference | privacy | system | Training-data privacy is at risk without claiming all records were copied. | No physical escalation |
| 30 | ai_resource_exhaustion | queue | system | An inference result arrives too late; vessel speed is not changed by an arbitrary percentage. | stop |
| 31 | rag_poisoning | document | system | Decision support recommends a false procedure that still needs independent approval. | No physical escalation |
| 32 | agent_memory_poisoning | memory | system | The wrong context persists across tasks even after the original document is gone. | No physical escalation |
| 33 | agent_tool_abuse | tools | system | A data or workflow action exceeds its approved task; controller access is separate. | No physical escalation |
| 34 | autonomous_replication | replicas | system | Unapproved replicas spread; model poisoning and exfiltration remain separate mechanisms. | No physical escalation |
| 35 | sensor_fusion_tampering | fusion | system | The fused picture disagrees with the healthy raw sensors. | collision |
| 36 | route_planner_tampering | chart | system | An unsafe route is proposed but has not yet been executed. | grounding |
| 37 | situational_awareness_tampering | alarm | system | The supervisor sees a misleadingly clear picture. | near_miss |
| 38 | collision_avoidance_tampering | radar | system | The proposed manoeuvre violates the independently approved safety margin. | collision |
| 39 | time_sync_replay | clock | system | Fusion aligns observations from different moments. | near_miss |

## Reproduce visual review

Run `node node_modules/vite/bin/vite.js --config review/vite.config.ts` and open the printed loopback URL. This isolated QA harness imports the production visual components but reads no workspace data, starts no AI requests and is not a production route. Select each family, use its timeline steps and compare direct/additional-failure branches. Gallery pages cover all 39 instrument views at a common relative replay time.

The regression suite covers every family at its phase boundaries and both branch inputs, finite motion, stable scrubbing, no unrequested physical escalation, collision/grounding contact, near-miss separation, a finite stop and stationary aftermath. Instrument views render without WebGL. UI tests check branch assumptions, family/time reset and no library AI calls.

Visual QA on 16 October 2026 inspected all 39 initial and final instrument views, with no SVG caption outside its diagram. Sea views were additionally inspected for collision, grounding and close encounters. This is illustrative geometry, not a validated ship dynamics or injury model.
