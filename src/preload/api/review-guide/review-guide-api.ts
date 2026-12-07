import type {
  ReviewGuideGenerationCancellation,
  ReviewGuideGenerationRequest,
  ReviewGuideGenerationResult
} from '../../../shared/review-guide/review-guide-types'

export type ReviewGuideApi = {
  generate: (args: ReviewGuideGenerationRequest) => Promise<ReviewGuideGenerationResult>
  cancel: (args: ReviewGuideGenerationCancellation) => Promise<void>
}
