import { displayAccess } from "./displayMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";


export const memberNavigation = createServerFn({method:"POST"})
  .middleware([displayAccess])
  .handler(async ({context})=>{
    const view=await import("./memberView.server");
    await view.gate(context.displayBucket,"navigation");
    return view.displayIndex();
  });

export const memberArticle = createServerFn({method:"POST"})
  .middleware([displayAccess])
  .inputValidator(input=>z.string().uuid().parse(input))
  .handler(async ({context,data})=>{
    const view=await import("./memberView.server");
    await view.gate(context.displayBucket,"article");
    return view.displayArticle(data);
  });

export const memberCatalog = createServerFn({method:"POST"})
  .middleware([displayAccess])
  .inputValidator(input=>z.object({q:z.string().max(120),framework:z.string().max(60)}).parse(input))
  .handler(async ({context,data})=>{
    const view=await import("./memberView.server");
    await view.gate(context.displayBucket,"catalog");
    return view.catalog(data.q,data.framework);
  });
