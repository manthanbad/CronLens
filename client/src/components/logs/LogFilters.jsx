import {useEffect,useRef,useState} from 'react'
import {Search,SlidersHorizontal} from 'lucide-react'
import {useDebounce} from '../../hooks/useDebounce'
import {Button,Input} from '../ui'
export const logLevels=['debug','info','warn','error','fatal']
export const ranges={hour:3_600_000,day:86_400_000,week:604_800_000}
export function timeFilters(params,anchor) {
  const range=params.get('range')||'hour'
  const isRun=params.has('runId')||params.has('jobId')
  let from
  let to
  if(range==='custom') {
    from=asISO(params.get('from'))
    to=asISO(params.get('to'))
  } else if(!(isRun&&!params.has('range'))&&range!=='all') from=new Date(anchor-(ranges[range]||ranges.hour)).toISOString()
  return {from,to}
}
function asISO(value){return value&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():undefined}
function localInput(value){
  if(!value||!/(Z|[+-]\d\d:\d\d)$/.test(value)) return value
  const time=new Date(value)
  if(!Number.isFinite(time.getTime())) return ''
  return new Date(time.getTime()-time.getTimezoneOffset()*60_000).toISOString().slice(0,16)
}
export default function LogFilters({params,update,mobile=false}) {
  const validLevels=(params.get('levels')||'').split(',').filter(s=>logLevels.includes(s))
  const [search,setSearch]=useState(params.get('q')||'')
  const [service,setService]=useState(params.get('service')||'')
  const [meta,setMeta]=useState(params.get('meta')||'')
  const last=useRef({search,service,meta})
  const draft=useDebounce(search)
  const serviceDraft=useDebounce(service)
  const metaDraft=useDebounce(meta)
  const urlSearch=params.get('q')||'',urlService=params.get('service')||'',urlMeta=params.get('meta')||''
  const metaError=meta.trim()&&!/^[a-zA-Z_][\w-]{0,63}:\s*\S/.test(meta.trim())?'Use key:value.':undefined
  const to=params.get('to')||'',from=params.get('from')||''
  useEffect(()=>{setSearch(urlSearch);setService(urlService);setMeta(urlMeta);last.current={search:urlSearch,service:urlService,meta:urlMeta}},[urlSearch,urlService,urlMeta])
  useEffect(()=>{
    const change={}
    if(draft===search&&last.current.search!==draft) change.q=draft.trim()
    if(serviceDraft===service&&last.current.service!==serviceDraft) change.service=serviceDraft.trim()
    if(metaDraft===meta&&last.current.meta!==metaDraft&&!metaError) change.meta=metaDraft.trim()
    if(Object.keys(change).length){last.current={search:draft,service:serviceDraft,meta:metaDraft};update(change,true)}
  },[draft,search,serviceDraft,service,metaDraft,meta,metaError,update])
  return <div className={'log-filters '+(mobile?'mobile-log-filters':'desktop-log-filters')}>
    <div className="log-filter-row"><div className="log-search"><Search size={16}/><Input aria-label="Search log messages" placeholder="Search log messages…" value={search} maxLength={160} onChange={e=>setSearch(e.target.value)}/></div>
      <Input aria-label="Time range" as="select" value={params.get('range')||(params.has('runId')||params.has('jobId')?'all':'hour')} onChange={e=>update({range:e.target.value})}>
        <option value="hour">Last hour</option><option value="day">Last 24 hours</option><option value="week">Last 7 days</option><option value="all">All retained</option><option value="custom">Custom range</option>
      </Input>
      <Input aria-label="Service filter" placeholder="Service name" value={service} maxLength={100} onChange={e=>setService(e.target.value)}/>
      <Input aria-label="Metadata filter" placeholder="key:value" value={meta} maxLength={200} error={metaError} onChange={e=>setMeta(e.target.value)}/>
    </div>
    {params.get('range')==='custom'&&<div className="log-filter-row custom-range"><Input type="datetime-local" label="From" value={localInput(from)} onChange={e=>update({from:e.target.value})}/><Input type="datetime-local" label="To" value={localInput(to)} onChange={e=>update({to:e.target.value})} error={from&&to&&Date.parse(from)>Date.parse(to)?'Choose an end time after the start.':undefined}/></div>}
    <div className="level-filters" aria-label="Log levels">{logLevels.map(level=><Button key={level} aria-pressed={validLevels.includes(level)} className={'level-filter level-'+level} variant="ghost" onClick={()=>update({levels:(validLevels.includes(level)?validLevels.filter(v=>v!==level):[...validLevels,level]).join(',')})}><i className="status-dot"/>{level}</Button>)}{Boolean(params.size)&&<Button variant="ghost" icon={SlidersHorizontal} onClick={()=>update(null)}>Reset filters</Button>}</div>
  </div>
}
