"use client";
import TasksSection from '../../components/crm/TasksSection';
import type { CRMTask } from '@/lib/api';
if (typeof window !== 'undefined') {
  const original = window.fetch.bind(window); const mode = new URLSearchParams(window.location.search).get('mode') || 'populated';
  const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate()+offset); date.setHours(0,0,0,0); return date.toISOString(); };
  let records: CRMTask[] = mode === 'empty' ? [] : [
    {id:9201,tenant_id:1,title:'Prepare the rate card',description:'Confirm weight slabs and destination coverage for the proposal.',lead_id:9301,lead_name:'Preview Logistics',assigned_user_name:'Preview owner',priority:'urgent',status:'pending',due_date:day(-2),created_at:day(-3)},
    {id:9202,tenant_id:1,title:'Review the sales proposal',description:'A longer description checks wrapping and keeps context readable on compact screens.',lead_id:9302,lead_name:'Sample Exports',priority:'high',status:'pending',due_date:day(0),created_at:day(-2)},
    {id:9203,tenant_id:1,title:'Prepare onboarding checklist',priority:'medium',status:'pending',due_date:day(2),created_at:day(-1)},
    {id:9204,tenant_id:1,title:'Research destination requirements',priority:'low',status:'pending',due_date:null,created_at:day(-1)},
    {id:9205,tenant_id:1,title:'Verify proposal documents',priority:'medium',status:'completed',due_date:day(-1),completed_at:new Date().toISOString().replace(/Z$/,''),created_at:day(-3)}
  ];
  const leads = [{id:9301,full_name:'Preview Logistics'},{id:9302,full_name:'Sample Exports'}]; let nextId=9400; let listAttempts=0;let lookupAttempts=0;
  window.fetch = async (input, init) => {
    const url = new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url, window.location.origin);
    if (!window.location.pathname.includes('zz-tasks-preview')) return original(input,init);
    const method=init?.method || (input instanceof Request?input.method:'GET');const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    if (url.pathname.startsWith('/api/crm/tasks')) {
      if(mode==='loading'||(mode==='slow'&&method!=='GET')) await new Promise(resolve=>setTimeout(resolve,mode==='loading'?15000:5000));
      if((mode==='error'&&method==='GET'&&listAttempts++===0)||(mode==='write-error'&&method!=='GET')) return reply({detail:'Preview request failed. Please retry.'},503);
      if(method==='GET')return reply(records);
      const id=Number(url.pathname.split('/').at(-1));const payload:Partial<CRMTask>=typeof init?.body==='string'?JSON.parse(init.body):{};
      if(method==='PATCH'){ records=records.map(task=>task.id===id?{...task,...payload,completed_at:payload.status==='completed'?new Date().toISOString():task.completed_at}:task);return reply(records.find(task=>task.id===id)); }
      if(method==='DELETE'){records=records.filter(task=>task.id!==id);return reply({success:true});}
      if(method==='POST'){const created:CRMTask={id:nextId++,tenant_id:1,title:'',status:'pending',priority:'medium',created_at:day(0),...payload,lead_name:leads.find(lead=>lead.id===payload.lead_id)?.full_name};records.push(created);return reply(created);}
    }
    if(url.pathname==='/api/crm/leads')return mode==='partial'&&lookupAttempts++===0?reply({detail:'Preview lead lookup failed.'},503):reply(leads);
    if(method!=='GET')return reply({detail:'Non-preview writes blocked.'},403);
    return original(input,init);
  };
}
export default TasksSection;
