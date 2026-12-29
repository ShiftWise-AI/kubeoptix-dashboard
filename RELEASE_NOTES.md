# Release Notes

## Unreleased

### Added

- Added the configured LLM provider logo and model to the Analyzer analysis-method card, with an accessible text fallback.
- Added provider selection, credential management, model discovery, and connection testing for OpenAI, Gemini, Anthropic, and xAI.

### Changed

- Prepared namespace collection status updates for a Harvester API that reports per-namespace progress; unavailable status is shown until that API is available.
- Filtered specialized models from discovery results and clarified that connection tests may incur provider charges.
- Redesigned the Reports screen to group reports with their appendices and assets, support individual ZIP downloads, separate metadata editing from report-content editing, and preserve report files when saving versions.
- Enlarged the Machine Learning and LLM icons in the Analyzer analysis-method cards while preserving their proportions and responsive layout.

### Fixed

- Fixed the historical snapshot preview showing no report content: the version archive is now requested with an accepted media type, the report is read from it, and API errors are no longer masked.
- Standardized document version labels as 1.0, 2.0, and subsequent major versions across the reports interface, including legacy versions.
