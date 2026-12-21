import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner, verifiedSession } from "./editor-middleware";

const page = z.number().int().min(0).max(10000);
const limited = z.object({ limited: z.literal(true) });

export const sendMessage = createServerFn({method:"POST"})
  .middleware([verifiedSession])
  .inputValidator(input=>z.object({subject:z.string().trim().min(2).max(100),body:z.string().trim().min(10).max(2000)}).parse(input))
  .handler(async ({context,data})=>{
    const { serverDb } = await import("./db.server");
    const result=await serverDb().rpc("maribly_member_action",{
      account_id:context.userId,operation:"contact",topic:data.subject,message:data.body,
    });
    if(result.error) throw new Error("Message unavailable");
    return z.union([limited,z.literal(true)]).parse(result.data);
  });

export const inbox = createServerFn({method:"POST"})
  .middleware([requireOwner])
  .inputValidator(input=>page.parse(input))
  .handler(async ({context,data})=>{
    const { serverDb } = await import("./db.server");
    const result=await serverDb().rpc("maribly_member_action",{
      account_id:context.userId,operation:"inbox",page_no:data,
    });
    if(result.error) throw new Error("Inbox unavailable");
    return z.array(z.object({id:z.number(),subject:z.string(),body:z.string(),created_at:z.string(),seen:z.boolean(),email:z.string().nullable()})).parse(result.data);
  });

export const markSeen = createServerFn({method:"POST"})
  .middleware([requireOwner])
  .inputValidator(input=>z.number().int().positive().parse(input))
  .handler(async ({context,data})=>{
    const { serverDb } = await import("./db.server");
    const result=await serverDb().rpc("maribly_member_action",{
      account_id:context.userId,operation:"seen",entry_id:data,
    });
    if(result.error || result.data!==true) throw new Error("Message unavailable");
    return true;
  });
