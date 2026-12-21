// UI permissions only. Database RLS and server functions independently enforce access.
import type { Component, CrosswalkRow, EquivRow, KnownThreatRow } from "./analysis";
import type { ExtractionRow, EdgeRow, Report, KbSync } from "./data";
import type { FeedItem, FeedSource } from "./feedData";
import type { KbTech } from "./feedStore";

export type MemberIndex = {
  items:FeedItem[]; sources:FeedSource[]; extractions:ExtractionRow[]; reports:Report[];
  components:Component[]; edges:EdgeRow[]; known:KnownThreatRow[]; crosswalk:CrosswalkRow[];
  equivalent:EquivRow[]; kb:KbTech[]; sync:KbSync[];
};
let mode:"pending"|"member"|"preview"|"owner"="pending";
const listeners=new Set<()=>void>();
export const subscribeAccess=(listener:()=>void)=>{
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
};
export const accessMode=()=>mode;
let index:MemberIndex|null=null;
export const memberIndex=()=>index;
export const canExport=()=>mode==="owner";
export const isMemberView=()=>mode==="member" || mode==="preview" || (mode==="pending" && previewRequested());
export function setAccess(next:typeof mode, data:MemberIndex|null=null){
  index=data;
  mode=next;
  listeners.forEach(fn=>fn());
}
export function previewRequested(){
  try{return sessionStorage.getItem("maribly:reader-preview")==="1";}catch{return false;}
}
export function preview(enabled:boolean){
  if(enabled) sessionStorage.setItem("maribly:reader-preview","1");
  else sessionStorage.removeItem("maribly:reader-preview");
  window.location.assign("/");
}
