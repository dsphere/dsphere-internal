/**
 * Re-export shared extraction validation for the browser extension bundle.
 */
export {
    validateExtractedTableQuality,
    validateExtractedRecordQuality,
    summarizeCrawlCoverage,
    shouldDeferToCliExtraction,
    EXTRACTION_STRATEGY,
    EXTENSION_EMIT_MAX_COLUMNS
} from '../extractor/extractionQualityGate.js';
