/** A subject's PDF summary, as the server describes it to the page. */
export interface SummaryFile {
  /** Names this particular upload, so an undo can ask for it back. */
  v: string;
  /** The name the file had on the user's computer. */
  name: string;
  size: number;
}

export const MAX_PDF_BYTES = 100 * 1024 * 1024;

/** Every PDF starts with these bytes, whatever the file is called. */
export const PDF_SIGNATURE = '%PDF-';
