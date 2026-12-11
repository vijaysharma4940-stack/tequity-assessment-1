const fs = require('fs');
const [,, inPath, outPath] = process.argv;
const lines = fs.readFileSync(inPath, 'utf8').split('\n').filter(l => l.trim());

const esc = s => String(s);
let out = [];
let counts = { user: 0, assistant: 0, toolUse: 0, toolResult: 0, thinking: 0, other: 0 };
let first = null, last = null;

function partsOf(msg) {
  if (!msg) return [];
  const c = msg.content;
  if (typeof c === 'string') return [{ type: 'text', text: c }];
  if (Array.isArray(c)) return c;
  return [];
}

const body = [];
for (const line of lines) {
  let rec;
  try { rec = JSON.parse(line); } catch { continue; }
  if (rec.timestamp) { if (!first) first = rec.timestamp; last = rec.timestamp; }
  const role = rec.type;
  if (role !== 'user' && role !== 'assistant') { counts.other++; continue; }
  const parts = partsOf(rec.message);
  const chunks = [];
  for (const p of parts) {
    if (p.type === 'text' && p.text && p.text.trim()) {
      chunks.push(esc(p.text));
    } else if (p.type === 'thinking') {
      counts.thinking++;
      chunks.push('_[thinking block omitted — present in the raw file]_');
    } else if (p.type === 'tool_use') {
      counts.toolUse++;
      const d = (p.input && (p.input.description || p.input.command || p.input.file_path)) || '';
      chunks.push('`[tool call: ' + p.name + (d ? ' — ' + String(d).split('\n')[0].slice(0, 120) : '') + ']`');
    } else if (p.type === 'tool_result') {
      counts.toolResult++;
      chunks.push('`[tool result omitted — present in the raw file]`');
    }
  }
  if (!chunks.length) continue;
  counts[role]++;
  body.push('### ' + (role === 'user' ? 'User' : 'Claude') + (rec.timestamp ? ' — ' + rec.timestamp : '') + '\n\n' + chunks.join('\n\n'));
}

const id = inPath.split(/[\\/]/).pop().replace(/\.jsonl$/, '');
const header = [
  '# Chat transcript — session `' + id + '`',
  '',
  '**The authoritative record is [`raw/' + id + '.jsonl`](raw/' + id + '.jsonl).**',
  'This file is a readable rendering of it, provided because the raw file is single-line',
  'JSON and cannot be read as a conversation. Nothing has been removed from the',
  'submission: the raw file is complete and unedited.',
  '',
  '## What this rendering contains and omits',
  '',
  'Kept verbatim, with no editing, trimming or rewriting:',
  '',
  '- every user message, including the `system-reminder` blocks injected by the harness',
  '  rather than typed by the author;',
  '- every assistant text reply.',
  '',
  'Replaced by a one-line marker, because they are bulk payloads rather than conversation:',
  '',
  '- tool calls — the tool name and its description or command are kept, the full input is not;',
  '- tool results — file contents, command output and agent reports;',
  '- assistant thinking blocks.',
  '',
  'All three are present in full in the raw file.',
  '',
  '## Counts',
  '',
  '| item | count |',
  '|---|---|',
  '| user turns rendered | ' + counts.user + ' |',
  '| assistant turns rendered | ' + counts.assistant + ' |',
  '| tool calls marked | ' + counts.toolUse + ' |',
  '| tool results marked | ' + counts.toolResult + ' |',
  '| thinking blocks marked | ' + counts.thinking + ' |',
  '| first timestamp | ' + (first || 'n/a') + ' |',
  '| last timestamp | ' + (last || 'n/a') + ' |',
  '',
  '---',
  ''
].join('\n');

fs.writeFileSync(outPath, header + body.join('\n\n---\n\n') + '\n');
console.log(id, 'user=' + counts.user, 'assistant=' + counts.assistant, 'tools=' + counts.toolUse);
