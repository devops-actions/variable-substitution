import { strict as assert } from 'assert';

import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// Runs the bundled action the way a workflow does and checks everything it prints, including
// debug and error output: names may be logged, values may not.
describe('Test log output', () => {
    const action = path.resolve(import.meta.dirname, '../../dist/index.js');
    const newSecret = 'FAKE-NEW-SECRET-8f3a';
    const oldSecret = 'FAKE-OLD-SECRET-27cd';
    let tempDir: string;

    const runAction = (name: string, content: string, env: Record<string, string> = {}) => {
        const file = path.join(tempDir, name);
        fs.writeFileSync(file, content);
        const result = spawnSync(process.execPath, [action], {
            encoding: 'utf8',
            env: { ...process.env, RUNNER_DEBUG: '1', INPUT_FILES: file, ...env }
        });
        assert.ifError(result.error);
        return { status: result.status, output: result.stdout + result.stderr, written: fs.readFileSync(file, 'utf8') };
    };

    const assertNoSecrets = (output: string) => {
        assert.ok(!output.includes(newSecret), `the new value is logged:\n${output}`);
        assert.ok(!output.includes(oldSecret), `the old value is logged:\n${output}`);
    };

    beforeEach(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'varsub-log-'));
    });

    afterEach(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    const env = {
        'varsubLog.text': newSecret,
        'varsubLog.count': newSecret,
        'varsubLog.enabled': newSecret,
        'varsubLog.parsed': JSON.stringify({ password: newSecret }),
        'varsubLog.fallback': newSecret
    };
    const source = {
        varsubLog: { text: oldSecret, count: 1, enabled: true, parsed: { password: oldSecret }, fallback: { password: oldSecret } }
    };

    // JSON is valid YAML too, but the action would treat it as JSON, so YAML gets its own notation
    const yamlSource = [
        'varsubLog:',
        `  text: ${oldSecret}`,
        '  count: 1',
        '  enabled: true',
        `  parsed:\n    password: ${oldSecret}`,
        `  fallback:\n    password: ${oldSecret}`
    ].join('\n');

    for (const [name, content] of [['app.json', JSON.stringify(source)], ['app.yaml', yamlSource]]) {
        it(`logs the names but not the values for every value type in ${name}`, () => {
            const { status, output, written } = runAction(name, content, env);

            assert.strictEqual(status, 0, output);
            assert.strictEqual(written.split(newSecret).length - 1, 5, 'all five values should be substituted');
            assertNoSecrets(output);
            for (const variable of Object.keys(env)) {
                assert.ok(output.includes(variable), `${variable} is not logged:\n${output}`);
            }
        });
    }

    it('logs the names but not the values for XML', () => {
        const { status, output, written } = runAction('Web.config', [
            '<?xml version="1.0" encoding="utf-8"?>',
            '<configuration>',
            '  <configSections><section name="varsubSection" /></configSections>',
            `  <varsubSection varsubLogAttribute="${oldSecret}" />`,
            `  <appSettings><add key="varsubLogSetting" value="${oldSecret}" /></appSettings>`,
            `  <applicationSettings><setting name="varsubLogChild"><value>${oldSecret}</value></setting></applicationSettings>`,
            '  <connectionStrings>',
            `    <add name="varsubLogDb" connectionString="${oldSecret}" />`,
            `    <add name="varsubLogOther" connectionString="${oldSecret}" />`,
            '  </connectionStrings>',
            '</configuration>'
        ].join('\n'), {
            varsubLogAttribute: newSecret,
            varsubLogSetting: newSecret,
            varsubLogChild: newSecret,
            varsubLogDb: newSecret,
            connectionString: newSecret
        });

        assert.strictEqual(status, 0, output);
        assert.strictEqual(written.split(newSecret).length - 1, 5, 'all five values should be substituted');
        assertNoSecrets(output);
        for (const variable of ['varsubLogAttribute', 'varsubLogSetting', 'varsubLogChild', 'varsubLogDb', 'varsubLogOther']) {
            assert.ok(output.includes(variable), `${variable} is not logged:\n${output}`);
        }
    });

    const brokenFiles: [string, string, RegExp][] = [
        ['a YAML syntax error', `password: ${oldSecret}\n bad-indent: [unclosed\n`, /YAML parse error: YAMLException at line 2, column \d+/],
        ['a YAML alias', `password: *${oldSecret}\n`, /YAML parse error: YAMLException at line 1/],
        ['a JSON syntax error', `{"password": "${oldSecret}" "next": 1}`, /JSON parse error: SyntaxError at position \d+/],
        ['a JSON token error', `${oldSecret}: [`, /JSON parse error: SyntaxError/],
        ['an XML entity', `<a b="&${oldSecret};">: [</a>`, /XML parse error: /]
    ];

    for (const [description, content, expected] of brokenFiles) {
        it(`fails without repeating file content for ${description}`, () => {
            const { status, output } = runAction('broken.yml', content);

            assert.strictEqual(status, 1, output);
            assert.match(output, /::error::.*Could not parse file/);
            assert.match(output, expected);
            assertNoSecrets(output);
        });
    }
});
