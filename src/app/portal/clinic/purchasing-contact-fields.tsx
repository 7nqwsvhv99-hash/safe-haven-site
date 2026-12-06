"use client";
import {useState} from "react";
type Contact={id:string;name:string;email:string;scope:string;isDefault:boolean};
export function PurchasingContactFields({categories,contacts,initialCategory,initialEmail}:{categories:string[];contacts:Contact[];initialCategory:string;initialEmail?:string}){
 const [category,setCategory]=useState(initialCategory);
 const [selection,setSelection]=useState(()=>contacts.find(p=>p.email.toLowerCase()===initialEmail?.toLowerCase()&&p.scope===(initialCategory==="Controlled Drugs"?"Controlled Drugs":"General Clinic"))?.id||"");
 const eligible=contacts.filter(p=>p.scope===(category==="Controlled Drugs"?"Controlled Drugs":"General Clinic"));
 const defaults=eligible.filter(p=>p.isDefault);
 const chosen=eligible.find(p=>p.id===selection)||(defaults.length===1?defaults[0]:undefined);
 const inputClass="mt-1 w-full rounded-xl border bg-white px-3 py-2.5";
 return <>
 <label className="text-xs font-medium">Category<select name="category" required value={category} onChange={e=>{setCategory(e.target.value);setSelection("");}} className={inputClass}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
 <label className="text-xs font-medium">Responsible for ordering<select name="purchasingContact" required value={chosen?.id||""} onChange={e=>setSelection(e.target.value)} className={inputClass}><option value="" disabled>Select authorized contact</option>{eligible.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label className="text-xs font-medium">Responsible email<input readOnly value={chosen?.email||""} className="mt-1 w-full rounded-xl border bg-slate-50 px-3 py-2.5" /></label>
 </>;
}
