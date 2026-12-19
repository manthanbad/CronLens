import {forwardRef,useMemo,useRef,useEffect,useState} from 'react'
import {FixedSizeList} from 'react-window'
import {ArrowDown,Pause,Play,Radio,Terminal} from 'lucide-react'
import {useLiveLogs} from '../../hooks/useLiveLogs'
import {Button,EmptyState,Status} from '../ui'
const timestamp=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
function LogRow({index,style,data}) {
  const entry=data.rows[index]
  return <div style={style} role="listitem" className="log-row-slot">
    <button type="button" className={'log-row '+(entry.receivedAt>Date.now()-1700?'log-row-in':'')} onClick={()=>data.onSelect(entry)}>
      <time dateTime={entry.timestamp} title={new Date(entry.timestamp).toLocaleString()}>{timestamp.format(new Date(entry.timestamp))}</time><Status value={entry.level}/><span className="log-service">{entry.service}</span><span className="log-message" title={entry.message}>{entry.message}</span>
    </button>
  </div>
}
const keyRow=(index,data)=>data.rows[index]._id
const VirtualLogList=forwardRef(function VirtualLogList(props,ref){return <div {...props} ref={ref} role="list" aria-label="Log entries"/>})
export default function LogResults({socket,phase,filters,persisted,refetch,onSelect,hasMore,fetchMore,fetching}) {
  const live=useLiveLogs({socket,filters,persisted,refetch})
  const list=useRef(null)
  const [compact,setCompact]=useState(()=>window.matchMedia('(max-width: 639px)').matches)
  useEffect(()=>{
    const media=window.matchMedia('(max-width: 639px)')
    const update=()=>setCompact(media.matches)
    media.addEventListener('change',update)
    return ()=>media.removeEventListener('change',update)
  },[])
  const data=useMemo(()=>({rows:live.rows,onSelect}),[live.rows,onSelect])
  const rowHeight=compact?68:46
  return <>
    <div className="log-stream-heading"><div><Terminal size={17}/><h2>Log stream</h2><span className="muted small">{live.rows.length.toLocaleString()} loaded</span></div>
      <Button icon={live.paused?Play:Pause} onClick={live.changePaused}>{live.paused?'Resume tail':'Pause tail'}</Button>
    </div>
    <div className="log-stream-meta"><span><Radio size={13}/>{live.paused?'Tail paused':phase==='online'?'Listening for new logs':'Waiting for connection'}</span>
      {live.pending>0&&<Button variant="primary" icon={ArrowDown} onClick={()=>{list.current?.scrollTo(0);live.load()}}>{live.pending.toLocaleString()} new {live.pending===1?'log':'logs'}</Button>}
    </div>
    {live.rows.length?<><div className="log-column-labels" aria-hidden="true"><span>Time</span><span>Level</span><span>Service</span><span>Message</span></div>
      <FixedSizeList ref={list} innerElementType={VirtualLogList} className="log-list" height={Math.min(500,live.rows.length*rowHeight)} width="100%" itemSize={rowHeight} itemCount={live.rows.length} itemKey={keyRow} itemData={data} onScroll={live.onScroll} overscanCount={5}>{LogRow}</FixedSizeList></>:
      <EmptyState icon={Terminal} title="No matching logs" description="Change the filters or send a log with a project API key."/>}
    {hasMore&&<div className="stream-footer"><Button onClick={()=>fetchMore()} busy={fetching}>Load older logs</Button></div>}
  </>
}
