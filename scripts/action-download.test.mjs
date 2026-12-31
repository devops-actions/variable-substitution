import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

const ref = process.env.ACTION_TEST_REF || 'HEAD';
const commit = execFileSync('git', [
    'rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`
], { encoding: 'utf8' }).trim();
// Inspect Git objects, not Windows checkout files or locally installed packages.
const tree = execFileSync('git', ['ls-tree', '-r', '-z', commit], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
}).split('\0');

test('the published action tree contains no symlinks that the runner must stage', () => {
    const symlinks = tree
        .filter(entry => entry.startsWith('120000 '))
        .map(entry => entry.slice(entry.indexOf('\t') + 1));

    assert.deepEqual(symlinks, [],
        `Action download regression at ${commit}: symlinks cannot be staged on Linux/macOS:\n${symlinks.join('\n')}`);
});

test('the published action tree contains the file that action.yml runs', () => {
    const actionFile = execFileSync('git', ['show', `${commit}:action.yml`], { encoding: 'utf8' });
    const main = actionFile.match(/^\s+main:\s*['"]?([^'"\s]+)/m)?.[1];

    assert.ok(main, `No main entry found in action.yml at ${commit}`);
    assert.ok(tree.some(entry => entry.startsWith('100') && entry.endsWith(`\t${main}`)),
        `action.yml runs ${main}, which is not committed at ${commit}`);
});
