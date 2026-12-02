import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const excludedDirectories = new Set(['node_modules', 'generated']);

function listJavaScriptFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return excludedDirectories.has(entry.name) ? [] : listJavaScriptFiles(entryPath);
    }
    return entry.isFile() && entry.name.endsWith('.js') ? [entryPath] : [];
  });
}

function relativeModuleSpecifiers(source) {
  const specifiers = [];
  const patterns = [
    /\b(?:import|export)\s+(?:[^'\"]*?\s+from\s+)?['\"](\.{1,2}\/[^'\"]+)['\"]/gs,
    /\b(?:import|require)\s*\(\s*['\"](\.{1,2}\/[^'\"]+)['\"]\s*\)/g,
  ];

  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specifiers.push(match[1]);
  }
  return specifiers;
}

function exactCaseError(importer, specifier) {
  const cleanSpecifier = specifier.split(/[?#]/, 1)[0];
  const segments = cleanSpecifier.split('/');
  let currentDirectory = path.dirname(importer);

  for (const segment of segments) {
    if (segment === '.') continue;
    if (segment === '..') {
      currentDirectory = path.dirname(currentDirectory);
      continue;
    }

    const entries = readdirSync(currentDirectory);
    if (!entries.includes(segment)) {
      const actual = entries.find((entry) => entry.toLowerCase() === segment.toLowerCase());
      const importerPath = path.relative(backendRoot, importer).replaceAll('\\', '/');
      return actual
        ? `${importerPath}: ${specifier} uses "${segment}" but disk has "${actual}"`
        : `${importerPath}: ${specifier} does not exist`;
    }

    currentDirectory = path.join(currentDirectory, segment);
  }

  return statSync(currentDirectory).isFile() ? null : `${specifier} does not resolve to a file`;
}

test('relative backend module imports match on-disk filename casing', () => {
  const errors = [];
  for (const file of listJavaScriptFiles(backendRoot)) {
    const source = readFileSync(file, 'utf8');
    for (const specifier of relativeModuleSpecifiers(source)) {
      const error = exactCaseError(file, specifier);
      if (error) errors.push(error);
    }
  }

  assert.deepEqual(errors, []);
});

test('backend module filenames use lower camel case', () => {
  const invalidFilenames = listJavaScriptFiles(backendRoot)
    .map((file) => path.relative(backendRoot, file).replaceAll('\\', '/'))
    .filter((file) => {
      const filename = path.basename(file, '.js').replace(/\.test$/, '');
      return !/^[a-z][A-Za-z0-9]*$/.test(filename);
    });

  assert.deepEqual(invalidFilenames, []);
});
