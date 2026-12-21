import { displayAccess } from "./displayMiddleware";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "./editor-middleware";

const filters=z.object({
  page:z.number().int().min(0).max(100),
  component:z.string().regex(/^(all|linked|none|[1-3]\.\d(?:\.\d)?)$/),
  year:z.number().int().min(1980).max(2024).nullable(),
  q:z.string().max(64)
}).strict();

export const archivePage = createServerFn({method:"POST"})
  .middleware([displayAccess])
  .inputValidator(input=>filters.parse(input))
  .handler(async ({context,data})=>{
    const {gate}=await import("./memberView.server");
    await gate(context.displayBucket,"catalog");
    const {readPage}=await import("./historicalArchive.server");
    return readPage(data);
  });

export const importAdmiral = createServerFn({method:"POST"})
  .middleware([requireOwner])
  .handler(async ({context})=>{
    const {gate}=await import("./memberView.server");
    await gate(context.userId,"navigation");
    const {importEdition}=await import("./historicalArchive.server");
    return importEdition();
  });
