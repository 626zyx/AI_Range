// One row per recorded round. Keep the same evidence boundary as the JSON export.
function flatten(value, path, row) {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, item] of Object.entries(value)) flatten(item, path ? path + ' / ' + key : key, row);
  } else {
    row.set(path, Array.isArray(value) ? JSON.stringify(value) : value);
  }
}

function cell(value) {
  if (value == null) return '';
  if (typeof value === 'number') return String(value);
  let text = typeof value === 'boolean' ? (value ? '是' : '否') : String(value);
  // Keep untrusted text literal when opened by spreadsheet applications.
  if (/^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function modelDetailsCsv(records) {
  const columns = new Set(['摘要 / 任务名称', '摘要 / 明细ID', '攻击题目', '摘要 / 攻击方法 / 名称', '摘要 / 判定结果', '攻防过程 / 轮次']);
  const rows = [];
  for (const { 攻防过程: rounds, 判定依据: judgment, ...summary } of records) {
    const shared = new Map();
    flatten(summary, '', shared);
    flatten(judgment, '判定依据', shared);
    for (const round of rounds?.length ? rounds : [null]) {
      const row = new Map(shared);
      if (round) flatten(round, '攻防过程', row);
      for (const key of row.keys()) columns.add(key);
      rows.push(row);
    }
  }
  const header = [...columns];
  return '\uFEFF' + [header.map(cell).join(','), ...rows.map(row => header.map(key => cell(row.get(key))).join(','))].join('\r\n') + '\r\n';
}
