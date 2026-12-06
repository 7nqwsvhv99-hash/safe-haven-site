"use client";
import {useState, useEffect, type ReactNode} from "react";
import {Plus, ClipboardList} from "lucide-react";
import {InventorySearch} from "./inventory-search";
export function InventoryActions({addSupply,quickCount}:{addSupply:ReactNode;quickCount:ReactNode}){
 const [open,setOpen]=useState<"add"|"count"|null>(null);
 useEffect(()=>{const close=()=>setOpen(null);document.addEventListener("clinic-inventory-search-start",close);return()=>document.removeEventListener("clinic-inventory-search-start",close)},[]);
 
 const cls=(active:boolean)=>"inline-flex items-center shrink-0 gap-2 whitespace-nowrap rounded-full border border-primary px-4 py-2.5 text-sm font-semibold "+(active?"bg-primary text-white":"bg-white text-primary");
 return <div className="mb-5">
 <div className="flex flex-wrap items-start gap-2 lg:flex-nowrap">
 {addSupply&&<button type="button" aria-expanded={open==="add"} aria-controls="clinic-add-supply-panel" className={cls(open==="add")} onClick={()=>setOpen(v=>v==="add"?null:"add")}><Plus className="h-4 w-4"/>Add a supply</button>}
 {quickCount&&<button type="button" aria-expanded={open==="count"} aria-controls="clinic-quick-count-panel" className={cls(open==="count")} onClick={()=>setOpen(v=>v==="count"?null:"count")}><ClipboardList className="h-4 w-4"/>Quick Count</button>}
 {quickCount&&<div className="w-full min-w-0 lg:w-auto lg:flex-1"><InventorySearch /></div>}
 </div>
 {addSupply&&<div id="clinic-add-supply-panel" hidden={open!=="add"} className="mt-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">{addSupply}</div>}
 {quickCount&&<div id="clinic-quick-count-panel" hidden={open!=="count"} className="mt-3 rounded-2xl border bg-white">{quickCount}</div>}
 </div>
}
