import { useEffect, useState } from 'react';

type PublishedRate = { phpPerKwh:number; source:string };
type RateFeed = { latest:string; checkedAt:string; rates:Record<string,PublishedRate> };
export const moneyRate = new Intl.NumberFormat('en-PH', { style:'currency',currency:'PHP',minimumFractionDigits:2,maximumFractionDigits:4 }).format;
export const billingMonth = (month:string) => new Intl.DateTimeFormat('en-PH',{month:'long',year:'numeric',timeZone:'Asia/Manila'}).format(new Date(month+'-01T00:00:00+08:00'));
const monthPattern = /^20\d{2}-(0[1-9]|1[0-2])$/;

function asFeed(value: unknown): RateFeed {
  const candidate=value as Partial<RateFeed>|null;
  if (!candidate || typeof candidate.latest!=='string' || !monthPattern.test(candidate.latest) ||
      typeof candidate.checkedAt!=='string' || !Number.isFinite(Date.parse(candidate.checkedAt)) || !candidate.rates) throw new Error('Invalid rate feed');
  for(const [month,rate] of Object.entries(candidate.rates)) {
    if(!monthPattern.test(month)||!rate||!Number.isFinite(rate.phpPerKwh)||rate.phpPerKwh<=0||rate.phpPerKwh>100||
      typeof rate.source!=='string'||new URL(rate.source).origin!=='https://www.meralco.com.ph') throw new Error('Invalid rate');
  }
  if(!candidate.rates[candidate.latest]) throw new Error('Missing current rate');
  return candidate as RateFeed;
}

export function useMeralcoRates() {
  const [feed,setFeed]=useState<RateFeed|null>(null);
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setStatus('loading');
    const timer=window.setTimeout(()=>controller.abort('timeout'),8000);
    fetch(import.meta.env.BASE_URL+'meralco-rates.json',{cache:'no-cache',signal:controller.signal})
      .then(response=>{if(!response.ok)throw new Error('Rate feed unavailable');return response.json();})
      .then(value=>{if(!controller.signal.aborted){setFeed(asFeed(value));setStatus('ready');}})
      .catch(()=>{if(!controller.signal.aborted||controller.signal.reason==='timeout')setStatus('error');})
      .finally(()=>window.clearTimeout(timer));
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[revision]);
  return {feed,status,refresh:()=>setRevision(value=>value+1)};
}
