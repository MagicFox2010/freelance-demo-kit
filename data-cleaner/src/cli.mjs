#!/usr/bin/env node
import { readFile, stat, mkdir, open, unlink, rmdir } from 'node:fs/promises';
import { resolve, extname, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { cleanData, parseJsonStrict, serializeCsv, DataError } from './cleaner.mjs';

const MAX_BYTES = 10 * 1024 * 1024;
const HELP = `Offline data cleaner — AI-assisted portfolio demonstration

node src/cli.mjs --input <file.csv|file.json> --config <config.json> --out-dir <new-directory>

The output directory must not exist; its parent must exist. Input is never modified.
Creates cleaned.csv OR cleaned.json, audit.json, and rejected.json.
Exit codes: 0 = all rows accepted; 2 = completed with rejected rows; 1 = fatal error.
No network, dependencies, credentials, spreadsheet formulas, or financial validation.
`;

function parseArgs(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) return null;
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i], value = args[i + 1];
    if (!['--input', '--config', '--out-dir'].includes(name) || !value || value.startsWith('--')) {
      throw new DataError('Expected --input, --config, and --out-dir. Use --help.');
    }
    if (Object.hasOwn(options, name)) throw new DataError(`Repeated option: ${name}`);
    options[name] = value;
  }
  if (Object.keys(options).length !== 3) throw new DataError('All three options are required. Use --help.');
  return options;
}

async function readUtf8(path) {
  const info = await stat(path);
  if (!info.isFile()) throw new DataError(`Not a regular file: ${path}`);
  if (info.size > MAX_BYTES) throw new DataError(`File exceeds the 10 MiB limit: ${path}`);
  const bytes = await readFile(path);
  if (bytes.length > MAX_BYTES) throw new DataError(`File exceeds the 10 MiB limit: ${path}`);
  // Leave BOM handling to the parsers so CLI and library remove exactly one.
  try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), bytes }; }
  catch { throw new DataError(`Invalid UTF-8: ${path}`); }
}

export async function main(args = process.argv.slice(2)) {
  let output;
  const createdFiles = [];
  try {
    const options = parseArgs(args);
    if (!options) { process.stdout.write(HELP); return 0; }
    const input = resolve(options['--input']);
    const configPath = resolve(options['--config']);
    const target = resolve(options['--out-dir']);
    const format = extname(input).slice(1).toLowerCase();
    if (!['csv', 'json'].includes(format)) throw new DataError('Input extension must be .csv or .json.');
    const inputFile = await readUtf8(input);
    const configFile = await readUtf8(configPath);
    const result = cleanData(inputFile.text, format, parseJsonStrict(configFile.text));
    result.audit.input = { filename: basename(input), bytes: inputFile.bytes.length,
      sha256: createHash('sha256').update(inputFile.bytes).digest('hex') };
    result.audit.configSha256 = createHash('sha256').update(configFile.bytes).digest('hex');
    const json = (value) => JSON.stringify(value, null, 2) + '\n';
    const payloads = [
      [`cleaned.${format}`, format === 'csv' ? serializeCsv(result.cleaned, result.audit.columns) : json(result.cleaned)],
      ['rejected.json', json(result.rejected)],
      ['audit.json', json(result.audit)],
    ];
    // mkdir is exclusive: existing directories (including symlinks) are never reused.
    await mkdir(target);
    output = target;
    for (const [name, content] of payloads) {
      const path = join(target, name);
      // Track possible partial writes for cleanup, but never remove a pre-existing file.
      const handle = await open(path, 'wx');
      createdFiles.push(path);
      try { await handle.writeFile(content, 'utf8'); }
      finally { await handle.close(); }
    }
    const counts = result.audit.counts;
    process.stdout.write(`Accepted ${counts.acceptedRows}/${counts.inputRows}; rejected ${counts.rejectedRows} (${counts.duplicateRows} duplicates).\nOutput: ${target}\n`);
    return counts.rejectedRows ? 2 : 0;
  } catch (error) {
    if (output) {
      for (const file of createdFiles) await unlink(file).catch(() => {});
      // Nonrecursive removal protects any unexpected files added by another process.
      await rmdir(output).catch(() => {});
    }
    process.stderr.write(`Data cleaner: ${error.message}\n`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
