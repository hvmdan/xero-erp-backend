export interface CsvColumn {
  key: string;
  header: string;
}

/** Escapes a single CSV field, quoting when it contains separators or quotes. */
function escapeField(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Serialises rows into an RFC 4180 CSV document (header + records). */
export function toCsv(columns: CsvColumn[], rows: Record<string, unknown>[]): string {
  const header = columns.map((column) => escapeField(column.header)).join(',');
  const body = rows.map((row) =>
    columns.map((column) => escapeField(row[column.key])).join(','),
  );
  return [header, ...body].join('\r\n');
}

/**
 * Parses a CSV document into a matrix of raw string cells. Handles quoted
 * fields, embedded commas, escaped double quotes and CRLF/LF line endings.
 */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  // Strip a UTF-8 BOM if present.
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char === '\r') {
      // Ignore; the following \n terminates the row.
    } else {
      field += char;
    }
  }
  // Flush the trailing field/row unless the document ended on a newline.
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0));
}

/** Maps parsed CSV rows onto objects keyed by the provided column definitions. */
export function csvToRecords(
  columns: CsvColumn[],
  matrix: string[][],
): { records: Record<string, string>[]; missingColumns: string[] } {
  if (!matrix.length) return { records: [], missingColumns: columns.map((c) => c.header) };
  const header = matrix[0].map((cell) => cell.trim().toLowerCase());
  const indexes = columns.map((column) => ({
    key: column.key,
    index: header.indexOf(column.header.toLowerCase()),
  }));
  const missingColumns = columns
    .filter((_column, i) => indexes[i].index === -1)
    .map((column) => column.header);
  const records = matrix.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    for (const { key, index } of indexes) {
      record[key] = index >= 0 ? (cells[index] ?? '').trim() : '';
    }
    return record;
  });
  return { records, missingColumns };
}
