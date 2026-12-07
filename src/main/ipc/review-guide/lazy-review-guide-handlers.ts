import type { Store } from '../../persistence/loading-store/store'
import type { CommitMessageAgentEnvironmentResolvers } from '../../text-generation/execution/commit-message-agent-environment'
import { addFanoutListener } from '../../runtime/events/event-listener-fanout'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'

const REVIEW_GUIDE_IPC_CHANNELS = ['reviewGuide:generate', 'reviewGuide:cancel'] as const

export function registerLazyReviewGuideHandlers(
  store: Store,
  agentEnvironment?: CommitMessageAgentEnvironmentResolvers
): void {
  registerLazyIpcHandleGroup(REVIEW_GUIDE_IPC_CHANNELS, async (ipc) => {
    const { CancelReviewGuideArgs, cancelReviewGuideRequest, generateReviewGuideRequest } =
      await import('../../review-guide/review-guide-requests')
    ipc.handle('reviewGuide:generate', async (event, args: unknown) => {
      const owner = `window:${event.sender.id}`
      const releaseDestroyed = addFanoutListener(event.sender, 'destroyed', () =>
        cancelReviewGuideRequest(owner)
      )
      try {
        return await generateReviewGuideRequest({ store, agentEnvironment }, owner, args)
      } finally {
        releaseDestroyed()
      }
    })
    ipc.handle('reviewGuide:cancel', (event, args: unknown) => {
      cancelReviewGuideRequest(
        `window:${event.sender.id}`,
        CancelReviewGuideArgs.parse(args).requestId
      )
    })
  })
}
