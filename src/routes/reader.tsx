import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";

// Preserve old reader bookmarks while using the same workspace as the owner.
export const Route=createFileRoute("/reader")({
  validateSearch:z.object({article:z.string().uuid().optional().catch(undefined)}),
  beforeLoad:({search})=>{
    if(search.article)throw redirect({to:"/news/$id",params:{id:search.article},search:{},replace:true});
    throw redirect({to:"/feed",replace:true});
  }
});
