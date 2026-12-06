"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
export function InventoryCount({action,itemId,count,disabled}:{action:(data:FormData)=>Promise<void>;itemId:string;count:number|null;disabled:boolean}){
  const router=useRouter();
  const [value,setValue]=useState(count===null?"":String(count));
  const [status,setStatus]=useState("");
  const saved=useRef(count===null?"":String(count));
  const pending=useRef(false);
  const dirty=useRef(false);
  useEffect(()=>{if(!dirty.current&&!pending.current){const v=count===null?"":String(count);setValue(v);saved.current=v;}},[count]);
  async function save(){
    if(disabled||pending.current||!dirty.current)return;
    if(value.trim()===""||!Number.isFinite(Number(value))||Number(value)<0){setStatus("Enter a valid count");return;}
    if(value===saved.current){dirty.current=false;setStatus("Saved");return;}
    pending.current=true;setStatus("Saving…");
    const data=new FormData();data.set("itemId",itemId);data.set("count",value);
    try{await action(data);saved.current=value;dirty.current=false;setStatus("Saved");router.refresh();}
    catch{setStatus("Unable to save. Retry.");}
    finally{pending.current=false;}
  }
  if(disabled)return <span className="text-xs text-muted-foreground">{count??"—"} · Read only</span>;
  return <div className="flex flex-col gap-1"><label className="text-xs font-medium">Current count<input aria-label="Current count" name="count" type="number" min="0" step="0.01" value={value} disabled={status==="Saving…"} onChange={e=>{dirty.current=true;setValue(e.target.value);setStatus("Unsaved");}} onBlur={()=>void save()} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void save();}}} className="mt-1 block w-28 rounded-lg border bg-white px-3 py-2 text-sm"/></label><span role="status" className="text-xs">{status}</span>{status.startsWith("Unable")&&<button type="button" onClick={()=>void save()} className="text-xs underline">Retry</button>}</div>;
}
