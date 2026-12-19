import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, dataOf, errorOf, projectPath } from '../services/api'
import { useToast } from '../components/ui'
export const useJobs = (id) =>
  useQuery({ queryKey: ['jobs', id], queryFn: () => dataOf(api.get(projectPath(id, '/jobs'))) })
export const useJob = (id, jobId) =>
  useQuery({
    queryKey: ['job', id, jobId],
    queryFn: () => dataOf(api.get(projectPath(id, '/jobs/' + jobId))),
    enabled: Boolean(jobId),
  })
export function useJobAction(projectId) {
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: ({ job, action }) => {
      const url = projectPath(projectId, '/jobs/' + job._id)
      const requests = {
        run: () => api.post(url + '/run', {}),
        duplicate: () => api.post(url + '/duplicate', {}),
        remove: () => api.delete(url),
        toggle: () =>
          api.patch(url + '/status', { status: job.status === 'active' ? 'paused' : 'active' }),
      }
      return dataOf(requests[action]())
    },
    onSuccess: (_data, { job, action }) => {
      for (const queryKey of [
        ['jobs', projectId],
        ['job', projectId, job._id],
        ['runs', projectId, job._id],
        ['dashboard', projectId],
      ])
        client.invalidateQueries({ queryKey })
      toast(
        {
          run: 'Execution queued',
          duplicate: 'Paused copy created',
          remove: 'Job deleted',
          toggle: job.status === 'active' ? 'Job paused' : 'Job resumed',
        }[action],
      )
    },
    onError: (error) => toast(errorOf(error), 'red'),
  })
}
