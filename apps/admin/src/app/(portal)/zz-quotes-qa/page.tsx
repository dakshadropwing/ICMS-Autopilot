'use client';
import { Suspense, useState } from 'react';
import { notFound } from 'next/navigation';
import { crmApi, type CRMQuotation, type CRMLead } from '@/lib/api';
import QuotationsSection from '../components/crm/QuotationsSection';

const lead: CRMLead = { id: 71, tenant_id: 1, full_name: 'Priya Rao', phone: '9876543210', company_name: 'North Studio', source: 'Web', pipeline_stage: 'Qualified', status: 'active', priority: 'high', lead_score: 80, score_category: 'Hot', created_at: '2026-10-02T10:00:00', updated_at: '2026-10-02T10:00:00' };
const base: CRMQuotation = { id: 1, tenant_id: 1, quote_number: 'QA-001', lead_id: 71, origin_country: 'India', destination_country: 'Canada', actual_weight: 2.5, length: 20, width: 15, height: 10, chargeable_weight: 2.5, category: 'Document & Parcels', courier_name: 'DHL', service_name: 'Express', estimated_days: '3–5 days', base_rate: 3000, fuel_surcharge: 300, gst_amount: 594, insurance_amount: 0, discount_amount: 0, final_total: 3894, currency: 'INR', status: 'requested', converted_shipment_id: null, created_at: '2026-10-05T10:00:00', notes: 'Customer requested a rate review.' };
let rows: CRMQuotation[] = Array.from({length:12}, (_,i) => ({...base, id:i+1, quote_number:`QA-${String(i+1).padStart(3,'0')}`, status: ['requested','sent','accepted','rejected'][i%4] as any, converted_shipment_id: i===6 ? 900 : null, created_at:`2026-10-${String(i+1).padStart(2,'0')}T10:00:00`}));
let mode='populated';
let log = (_value: string) => {};
crmApi.listQuotes = async () => { if(mode==='loading') await new Promise(r=>setTimeout(r,4000)); if(mode==='error') throw Error('Quotation service unavailable — QA'); return mode==='empty' ? [] : rows; };
crmApi.listLeads = async () => {if(mode==='partial') throw Error('Lead lookup unavailable — QA');return [lead];};
crmApi.getQuoteBreakdown = async (id) => {if(mode==='breakdown') throw Error('Pricing unavailable — QA');return {quote_id:id,quote_number:'QA',status:'requested',destination_country:'Canada',actual_weight:2.5,volumetric_weight:.6,chargeable_weight:2.5,courier_name:'DHL',service_name:'Express',estimated_days:'3–5 days',vendor_base_cost:2000,fuel_surcharge:300,gst_amount:414,special_surcharges:0,total_vendor_cost:2714,gross_margin_percentage:30.3,gross_margin_amount:1180,requires_ceo_approval:false,margin_floor_status:'SAFE',pickup_executive_payout:50,subtotal_before_discount:3894,discount_amount:0,final_customer_price:3894,currency:'INR'};};
crmApi.createQuote = async (data) => {log(JSON.stringify(data));const q: CRMQuotation={...base,...data,id:100,quote_number:'QA-NEW'};rows=[q,...rows];return q;};
crmApi.updateQuote = async (id,data) => {log(JSON.stringify(data));const q: CRMQuotation={...(rows.find(r=>r.id===id)??base),...data};rows=rows.map(r=>r.id===id?q:r);return q;};
crmApi.updateQuoteStatus = async (id,data) => {log(JSON.stringify(data));const q: CRMQuotation={...(rows.find(r=>r.id===id)??base),...data};rows=rows.map(r=>r.id===id?q:r);return q;};
crmApi.deleteQuote = async (id) => {if(mode==='mutation') throw Error('Delete failed — QA');rows=rows.filter(r=>r.id!==id);return {success:true,message:'Deleted'};};
crmApi.acceptQuote = async (id,data) => {log(JSON.stringify(data));return {success:true,booking_number:'QA-BOOKED',shipment_id:999};};
export default function Page(){if(process.env.NODE_ENV==='production')notFound();const [scenario,setScenario]=useState('populated');const [audit,setAudit]=useState('');log=setAudit;return <><div className="mb-12 flex flex-wrap gap-3"><label>QA scenario <select value={scenario} onChange={e=>{mode=e.target.value;setScenario(mode);}}>{['populated','empty','error','partial','loading','breakdown','mutation'].map(x=><option key={x}>{x}</option>)}</select></label><output className="break-all text-xs" aria-label="QA last request">{audit}</output></div><Suspense><QuotationsSection key={scenario}/></Suspense></>;}
