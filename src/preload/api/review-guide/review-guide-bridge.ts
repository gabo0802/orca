import { ipcRenderer } from 'electron'
import type {
  ReviewGuideGenerationCancellation,
  ReviewGuideGenerationRequest
} from '../../../shared/review-guide/review-guide-types'
import type { ReviewGuideApi } from './review-guide-api'

export const reviewGuideApi: ReviewGuideApi = {
  generate: (args: ReviewGuideGenerationRequest) =>
    ipcRenderer.invoke('reviewGuide:generate', args),
  cancel: (args: ReviewGuideGenerationCancellation) =>
    ipcRenderer.invoke('reviewGuide:cancel', args)
}
