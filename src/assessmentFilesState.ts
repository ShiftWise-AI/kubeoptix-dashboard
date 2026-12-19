export function isAssessmentFilesAccessDisabled(
  isCollectionInProgress: boolean,
  isCollectionRequestPending: boolean,
): boolean {
  return isCollectionInProgress || isCollectionRequestPending
}
