import assert from 'assert';
import { describe, it } from 'node:test';
import { execSync } from 'child_process';

const execPath = process.execPath.includes(' ') ? `"${process.execPath}"` : process.execPath;

describe('ecmarkup#cli', { timeout: 4000 }, () => {
  it('exits cleanly on success', () => {
    execSync(`${execPath} ./bin/ecmarkup.js test/baselines/sources/example.html`, {
      encoding: 'utf8',
    });
  });

  it('exits cleanly on warning', () => {
    execSync(`${execPath} ./bin/ecmarkup.js test/baselines/sources/duplicate-ids.html`, {
      encoding: 'utf8',
      stdio: 'ignore',
    });
  });

  it('exits with an error on error', () => {
    assert.throws(() => {
      execSync(`${execPath} ./bin/ecmarkup.js test/baselines/sources/malformed.bad.html`, {
        encoding: 'utf8',
        stdio: 'ignore',
      });
    });
  });

  it('exits with an error on warning when using --strict', () => {
    assert.throws(() => {
      execSync(`${execPath} ./bin/ecmarkup.js --strict test/baselines/sources/duplicate-ids.html`, {
        encoding: 'utf8',
        stdio: 'ignore',
      });
    });
  });

  it('minifies by default and --no-minify disables it', () => {
    const minified = execSync(`${execPath} ./bin/ecmarkup.js test/baselines/sources/example.html`, {
      encoding: 'utf8',
    });
    const unminified = execSync(
      `${execPath} ./bin/ecmarkup.js --no-minify test/baselines/sources/example.html`,
      { encoding: 'utf8' },
    );
    assert(
      minified.length < unminified.length,
      `Expected minified (${minified.length}) to be smaller than unminified (${unminified.length})`,
    );
  });

  it('--virtualize exits cleanly and logs stub output', () => {
    const result = execSync(
      `${execPath} ./bin/ecmarkup.js --virtualize test/baselines/sources/example.html`,
      { encoding: 'utf8' },
    );
    assert(result.includes('[virtualize] stub'), 'Expected virtualize stub log in stdout');
    assert(result.includes('generated file(s)'), 'Expected file summary in stdout');
    assert(
      result.includes('no transformations applied'),
      'Expected stub to report no transformations',
    );
  });

  it('--virtualize produces the same HTML output as without it', () => {
    const without = execSync(
      `${execPath} ./bin/ecmarkup.js test/baselines/sources/example.html`,
      { encoding: 'utf8' },
    );
    const withFlag = execSync(
      `${execPath} ./bin/ecmarkup.js --virtualize test/baselines/sources/example.html`,
      { encoding: 'utf8' },
    );
    const htmlWithout = without.replace(/\[virtualize\].*\n/g, '');
    const htmlWith = withFlag.replace(/\[virtualize\].*\n/g, '');
    assert.strictEqual(htmlWith, htmlWithout, 'Stub should not alter HTML output');
  });
});

describe('emu-format --check', { timeout: 4000 }, () => {
  it('exits cleanly if the file needs no formatting', () => {
    execSync(`${execPath} ./bin/emu-format.js --check test/format-good.html`, {
      encoding: 'utf8',
    });
  });

  it('exits with an error if the file needs formatting', () => {
    assert.throws(() => {
      execSync(`${execPath} ./bin/emu-format.js --check test/format-bad.html`, {
        encoding: 'utf8',
      });
    });
  });

  it('exits with an error if any files in the list need formatting', () => {
    assert.throws(() => {
      execSync(
        `${execPath} ./bin/emu-format.js --check test/format-good.html test/format-bad.html`,
        {
          encoding: 'utf8',
        },
      );
    });
  });
});
