import { normalizeHandle } from './handles';

export interface BlockedRow {
  screen_name: string;
  id: string;
  name?: string;
}

function escapeCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv(rows: BlockedRow[]): string {
  const lines = ['screen_name,id,name'];
  for (const row of rows) {
    lines.push([row.screen_name, row.id, row.name ?? ''].map(escapeCell).join(','));
  }
  return lines.join('\n');
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === undefined) continue;
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

export interface ImportRows {
  ids: string[];
  handles: string[];
}

function handleFromCell(cell: string): string | null {
  const trimmed = cell.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([^/?#]+)/i);
  return normalizeHandle(urlMatch?.[1] ?? trimmed);
}

/** Parses a CSV of either `screen_name,id,name` or one handle/id per line. */
export function parseImportCsv(text: string): ImportRows {
  const ids = new Set<string>();
  const handles = new Set<string>();
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (!lines.length) return { ids: [], handles: [] };

  const first = splitCsvLine(lines[0]!).map((c) => c.trim().toLowerCase());
  const idCol = first.findIndex((c) => ['id', 'user_id', 'id_str', 'rest_id'].includes(c));
  const handleCol = first.findIndex((c) =>
    ['screen_name', 'handle', 'username', 'user', 'account'].includes(c),
  );
  const hasHeader = idCol !== -1 || handleCol !== -1;
  const dataLines = hasHeader ? lines.slice(1) : lines;

  for (const line of dataLines) {
    const cells = splitCsvLine(line);

    if (hasHeader) {
      const idCell = idCol >= 0 ? cells[idCol]?.trim() : undefined;
      const handleCell = handleCol >= 0 ? cells[handleCol]?.trim() : undefined;
      if (idCell && /^\d+$/.test(idCell)) ids.add(idCell);
      if (handleCell) {
        const handle = handleFromCell(handleCell);
        if (handle) handles.add(handle);
      }
      continue;
    }

    for (const cell of cells) {
      const value = cell.trim();
      if (!value) continue;
      if (/^\d{5,}$/.test(value)) {
        ids.add(value);
        break;
      }
      const handle = handleFromCell(value);
      if (handle) {
        handles.add(handle);
        break;
      }
    }
  }

  return { ids: [...ids], handles: [...handles] };
}
