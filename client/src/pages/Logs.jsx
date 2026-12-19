import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { ChartNoAxesColumnIncreasing, Link2, SlidersHorizontal, X } from 'lucide-react'
import { useProject } from '../context/Project'
import { api, dataOf, errorOf, projectPath } from '../services/api'
import {
  Badge,
  Button,
  Card,
  copyText,
  Drawer,
  ErrorState,
  PageHeading,
  SectionHeading,
  Skeleton,
  useToast,
} from '../components/ui'
import LogDetail from '../components/logs/LogDetail'
import LogFilters, { timeFilters } from '../components/logs/LogFilters'
import LogResults from '../components/logs/LogResults'
const Volume = lazy(() => import('../components/charts/LogVolume'))
const Legend = lazy(() =>
  import('../components/charts/LogVolume').then((m) => ({ default: m.VolumeLegend })),
)
const paramNames = ['q', 'service', 'levels', 'meta', 'runId', 'jobId']
const nothing = []
export default function Logs() {
  const { project, socket, connection } = useProject()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [mobileFilters, setMobileFilters] = useState(false)
  const [chart, setChart] = useState(true)
  const rangeKey = [params.get('range'), params.get('from'), params.get('to')].join(':')
  const anchor = useMemo(() => ({ rangeKey, at: Date.now() }), [rangeKey]).at
  const filters = useMemo(
    () =>
      Object.fromEntries(
        Object.entries({
          ...Object.fromEntries(paramNames.map((key) => [key, params.get(key) || undefined])),
          ...timeFilters(params, anchor),
        }).filter(([, v]) => v !== undefined),
      ),
    [params, anchor],
  )
  const key = JSON.stringify(filters)
  const invalid = filters.from && filters.to && filters.from > filters.to
  const id = project._id
  const results = useInfiniteQuery({
    queryKey: ['logs', id, filters],
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await api.get(projectPath(id, '/logs'), {
        signal,
        params: { ...filters, cursor: pageParam },
      })
      return { entries: data.data, next: data.meta.nextCursor }
    },
    getNextPageParam: (page) => page.next,
    enabled: !invalid,
  })
  const all = params.get('range') === 'all'
  const stats = useQuery({
    queryKey: ['log-stats', id, filters, all],
    queryFn: ({ signal }) =>
      dataOf(
        api.get(projectPath(id, '/logs/stats'), {
          params: all
            ? { ...filters, from: new Date(anchor - 30 * 86_400_000).toISOString() }
            : filters,
          signal,
        }),
      ),
    enabled: chart && !invalid,
  })
  const rows = useMemo(
    () => results.data?.pages.flatMap((p) => p.entries) || nothing,
    [results.data],
  )
  const change = useCallback(
    (values, replace = false) => {
      setParams(
        (previous) => {
          if (values === null) return {}
          const updated = new URLSearchParams(previous)
          for (const [key, v] of Object.entries(values)) {
            if (v) updated.set(key, v)
            else updated.delete(key)
          }
          return updated
        },
        { replace },
      )
    },
    [setParams],
  )
  const open = useCallback((row) => change({ entry: row._id }), [change])
  const entryId = params.get('entry')
  return (
    <div className="page-stack">
      <PageHeading
        title="Logs explorer"
        description="Search service events and follow activity as it happens."
      >
        <Button
          icon={SlidersHorizontal}
          className="mobile-filters-button"
          onClick={() => setMobileFilters(true)}
        >
          Filters
        </Button>
        <Button
          icon={ChartNoAxesColumnIncreasing}
          aria-pressed={chart}
          onClick={() => setChart((v) => !v)}
        >
          Volume
        </Button>
        <Button
          icon={Link2}
          onClick={() => {
            const url = new URL(location.href)
            url.searchParams.set('project', id)
            copyText(url.href, toast)
          }}
        >
          Copy link
        </Button>
      </PageHeading>
      <Drawer open={mobileFilters} title="Log filters" onClose={() => setMobileFilters(false)}>
        {mobileFilters && (
          <>
            <LogFilters params={params} update={change} mobile />
            <div className="form-actions">
              <Button variant="primary" onClick={() => setMobileFilters(false)}>
                Done
              </Button>
            </div>
          </>
        )}
      </Drawer>
      <Card className="section log-filter-card">
        <LogFilters params={params} update={change} />
        {(filters.runId || filters.jobId) && (
          <div className="filter-context">
            <Badge tone="violet">
              {filters.runId ? 'Job run' : 'Job'} · {(filters.runId || filters.jobId).slice(-8)}
            </Badge>
            <Button
              variant="ghost"
              className="icon-only"
              icon={X}
              aria-label="Clear job filter"
              onClick={() => change({ runId: null, jobId: null })}
            />
          </div>
        )}
      </Card>
      {chart && (
        <Card className="section">
          <SectionHeading
            title="Log volume"
            description={
              stats.data
                ? stats.data.total.toLocaleString() + ' events in the chart period'
                : undefined
            }
          />
          {invalid ? null : stats.isPending ? (
            <Skeleton className="skeleton-panel" />
          ) : stats.error ? (
            <ErrorState message={errorOf(stats.error)} retry={stats.refetch} />
          ) : (
            <Suspense fallback={<Skeleton className="skeleton-panel" />}>
              <Legend />
              <Volume
                series={stats.data.series}
                interval={stats.data.interval}
                spikes={stats.data.spikes}
              />
              <div className="log-stat-grid">
                <div>
                  <h3>Top services</h3>
                  <div>
                    {stats.data.services.slice(0, 4).map((entry) => (
                      <Badge key={entry.service}>
                        {entry.service} · {entry.count}
                      </Badge>
                    ))}
                    {!stats.data.services.length && (
                      <span className="muted small">No services in this period</span>
                    )}
                  </div>
                </div>
                <div>
                  <h3>Level distribution</h3>
                  <div>
                    {Object.entries(stats.data.distribution).map(([name, n]) => (
                      <Badge
                        key={name}
                        tone={
                          {
                            debug: 'muted',
                            info: 'blue',
                            warn: 'amber',
                            error: 'red',
                            fatal: 'violet',
                          }[name]
                        }
                      >
                        {name} · {n}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </Suspense>
          )}
        </Card>
      )}
      <Card className="log-terminal">
        {invalid ? (
          <ErrorState message="Choose an end time after the start." />
        ) : (
          <>
            {results.isPending && <Skeleton className="skeleton-panel" />}
            {results.error && (
              <ErrorState message={errorOf(results.error)} retry={results.refetch} />
            )}
            <LogResults
              key={key}
              socket={socket}
              phase={connection}
              filters={filters}
              persisted={rows}
              refetch={results.refetch}
              onSelect={open}
              hasMore={results.hasNextPage}
              fetchMore={results.fetchNextPage}
              fetching={results.isFetchingNextPage}
            />
          </>
        )}
      </Card>
      <LogDetail
        id={entryId}
        projectId={id}
        onClose={() => change({ entry: null })}
        row={rows.find((row) => row._id === entryId)}
      />
    </div>
  )
}
