// One-way operational snapshot. Never writes to the ClinicDay controlled-drug ledger.
const CD='app3AcoD2G64aMsEz', SH='app2vpch2JJVrP9pu';
const ITEMS='tblTFVIVoeyafVC4b', TX='tbldEaUyR21Ys7wyi';
const SOURCES=[
 {table:'tble4M2ef40cJ7UzM',id:'rechlkPABvTQaQ6ug',size:10,name:'Ketamine, 10 mL'},
 {table:'tbla6fxUT3oE40ZEX',id:'recHLFRCL4ws6A8NM',size:50,name:'Butorphanol - 50 mL'}
];
const MARKER='ClinicDay controlled drug reserve snapshot (system-maintained; not a physical transaction).';
const round=n=>Math.round(n*100)/100;
export function summarizeBottles(rows,size,today){
 if(!rows.length)throw Error('Empty source inventory; refusing to infer zero');
 let unopened=0,opened=0,openedVolume=0,total=0;
 for(const {fields:f} of rows){
  const status=f['Bottle Status'];
  if(status==='Depleted')continue;
  if(!['Opened','Unopened'].includes(status))throw Error('Unexpected bottle status');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f['Expiration Date']||''))throw Error('Missing bottle expiration');
  if(f['Bottle Size (mL)']!==size)throw Error('Unexpected bottle size; review purchasing units');
  const balance=f['Current Bottle Balance (mL)'];
  if(typeof balance!=='number'||!Number.isFinite(balance)||balance<0||balance>size+0.005)throw Error('Invalid live bottle balance');
  if(status==='Unopened'&&Math.abs(balance-size)>0.005)throw Error('Unopened bottle balance differs from bottle size');
  if(f['Expiration Date']<today||balance<=0)continue;
  if(status==='Unopened')unopened++;else {opened++;openedVolume+=balance;}
  total+=balance;
 }
 return {unopened,opened,openedVolume:round(openedVolume),total:round(total)};
}
export function snapshotAdjustment(reserve,manualBalance){
 if(!Number.isFinite(manualBalance))throw Error('Invalid operational history balance');
 const delta=round(reserve-manualBalance);
 return {'Transaction Type':delta>=0?'Adjustment +':'Adjustment -','Quantity Change':Math.abs(delta)};
}
async function request(base,table,method='GET',payload,query=''){
 if(!process.env.AIRTABLE_ACCESS_TOKEN)throw Error('Airtable token missing');
 const response=await fetch('https://api.airtable.com/v0/'+base+'/'+table+query,{method,headers:{Authorization:'Bearer '+process.env.AIRTABLE_ACCESS_TOKEN,'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})});
 if(!response.ok)throw Error('Airtable '+method+' '+table+' '+response.status);
 return response.json();
}
async function list(base,table,fields,filter){
 const records=[];let offset;
 do{
  const p=new URLSearchParams({pageSize:'100'});
  for(const field of fields)p.append('fields[]',field);
  if(filter)p.set('filterByFormula',filter);
  if(offset)p.set('offset',offset);
  const body=await request(base,table,'GET',undefined,'?'+p);
  if(!Array.isArray(body.records))throw Error('Invalid source response');
  records.push(...body.records);offset=body.offset;
 }while(offset);
 return records;
}
export async function syncControlledDrugInventory(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const snapshots=[];
 // Read and validate both sources before modifying any destination.
 for(const source of SOURCES){
  const rows=await list(CD,source.table,['Bottle Status','Bottle Size (mL)','Current Bottle Balance (mL)','Expiration Date']);
  snapshots.push({...source,...summarizeBottles(rows,source.size,today)});
 }
 const items=await list(SH,ITEMS,['Item Name','Area','Category','Active','Current Quantity','Inventory Transactions']);
 const tx=await list(SH,TX,['Item','Transaction Type','Quantity Change','Notes']);
 for(const snapshot of snapshots){
  const item=items.find(r=>r.id===snapshot.id);
  if(!item||item.fields.Area!=='Clinic'||item.fields.Category!=='Controlled Drugs'||!item.fields.Active||item.fields['Item Name']!==snapshot.name)throw Error('Controlled inventory mapping changed');
  const linked=tx.filter(r=>(r.fields.Item||[]).includes(item.id));
  const matching=linked.filter(r=>r.fields.Notes===MARKER);
  if(matching.length!==1)throw Error('Expected exactly one pre-created snapshot adjustment');
  if(linked.some(r=>r.fields.Item.length!==1))throw Error('Unexpected shared inventory transaction');
  const signed=r=>{
   const q=r.fields['Quantity Change'];
   if(typeof q!=='number'||!Number.isFinite(q))throw Error('Invalid inventory transaction quantity');
   return ['Received','Adjustment +'].includes(r.fields['Transaction Type'])?Math.abs(q):-Math.abs(q);
  };
  const balance=linked.filter(r=>r.id!==matching[0].id).reduce((n,r)=>n+signed(r),0);
  const fields=snapshotAdjustment(snapshot.unopened,balance);
  if(Object.entries(fields).some(([k,v])=>matching[0].fields[k]!==v)){
   await request(SH,TX,'PATCH',{records:[{id:matching[0].id,fields}]});
  }
  // Confirm actual destination rollup before claiming a successful synchronization.
  const live=await request(SH,ITEMS+'/'+item.id);
  if(live.fields['Current Quantity']!==snapshot.unopened)throw Error('Inventory rollup has not reconciled');
  await request(SH,ITEMS,'PATCH',{records:[{id:item.id,fields:{
   'ClinicDay Opened Bottles':snapshot.opened,'ClinicDay Opened Volume (mL)':snapshot.openedVolume,
   'ClinicDay Total Volume (mL)':snapshot.total,'ClinicDay Drug Sync At':new Date().toISOString()
  }}]});
 }
 return {ok:true,items:snapshots.length};
}
export default async ()=>{await syncControlledDrugInventory();};
export const config={schedule:'*/15 * * * *'};
