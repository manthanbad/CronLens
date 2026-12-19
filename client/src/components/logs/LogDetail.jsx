import {useQuery} from '@tanstack/react-query'
import {Copy,ExternalLink} from 'lucide-react'
import {api,dataOf,errorOf,projectPath} from '../../services/api'
import {dateTime} from '../../lib/format'
import {Button,copyText,Drawer,ErrorState,Skeleton,Status,useToast} from '../ui'
export default function LogDetail({id,projectId,onClose,row}) {
  const toast=useToast()
  const log=useQuery({queryKey:['log',projectId,id],queryFn:()=>dataOf(api.get(projectPath(projectId,'/logs/'+id))),initialData:row,enabled:Boolean(id)})
  const entry=log.data
  return <Drawer open={Boolean(id)} onClose={onClose} title="Log entry">{log.isPending?<Skeleton className="skeleton-panel"/>:log.error?<ErrorState message={errorOf(log.error)} retry={log.refetch}/>:entry&&<div className="form-stack">
    <div className="inline-actions"><Status value={entry.level}/><strong>{entry.service}</strong><span className="muted small">{dateTime(entry.timestamp)}</span></div>
    <div className="drawer-copy-row"><h3>Message</h3><Button icon={Copy} onClick={()=>copyText(entry.message,toast)}>Copy</Button></div><pre className="code-block">{entry.message}</pre>
    <div className="drawer-copy-row"><h3>Metadata</h3><Button icon={Copy} onClick={()=>copyText(JSON.stringify(entry.meta||{},null,2),toast)}>Copy</Button></div><pre className="code-block">{JSON.stringify(entry.meta||{},null,2)}</pre>
    <dl className="detail-grid"><div><dt>Source</dt><dd>{entry.source}</dd></div>{entry.traceId&&<div><dt>Trace ID</dt><dd><code>{entry.traceId}</code></dd></div>}<div><dt>Entry ID</dt><dd><code>{entry._id}</code></dd></div></dl>
    {entry.source==='job'&&entry.jobRun&&<div><Button icon={ExternalLink} onClick={onClose} to={'/app/runs/'+entry.jobRun}>Open job run</Button></div>}
  </div>}</Drawer>
}
