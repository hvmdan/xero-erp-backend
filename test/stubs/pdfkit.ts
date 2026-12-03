/**
 * Minimal pdfkit stand-in for the e2e Jest run.
 *
 * pdfkit depends on fontkit, which ships as ESM only; Jest's CommonJS runtime
 * cannot parse it and the e2e suite never renders PDFs, so the module is mapped
 * to this stub via `moduleNameMapper` in test/jest-e2e.json.
 */
export default class PDFDocumentStub {}
