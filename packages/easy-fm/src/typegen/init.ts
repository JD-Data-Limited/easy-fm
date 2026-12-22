import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

interface DataApiInitBase {
    hostname: string;
    database: string;
    output: string;
}
type DataApiInitCredential =
    | { transport: 'data-api'; username: string; password: string }
    | { transport: 'otto'; token: string }
;
export type DataApiInitAnswers = DataApiInitBase & DataApiInitCredential;
export type DataApiInitDatabaseAnswers = DataApiInitCredential & {
    key: string;
    hostname: string;
    database: string;
};
export interface MultiDatabaseInitAnswers {
    output: string;
    databases: DataApiInitDatabaseAnswers[];
}

export async function configExists(path: string) {
    try {
        await readFile(path);
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return false;
        }
        throw error;
    }
}

/** Non-interactive write step, usable by alternate setup UIs. */
export async function writeDataApiInitialization(
    config: string,
    answers: DataApiInitAnswers,
) {
    const configPath = resolve(config);
    const directory = dirname(configPath);
    const envPath = resolve(directory, '.env');
    await mkdir(directory, { recursive: true });
    const file = await open(configPath, 'wx');
    try {
        await file.writeFile(renderConfig(answers), 'utf8');
    } finally {
        await file.close();
    }
    const environment = {
        FM_HOST: answers.hostname,
        FM_DATABASE: answers.database,
        ...(answers.transport === 'otto'
            ? { FM_OTTO_TOKEN: answers.token }
            : { FM_USERNAME: answers.username, FM_PASSWORD: answers.password }),
    };
    await updateEnvironment(envPath, environment);
    await ensureEnvironmentIgnored(directory);
}

export async function writeMultiDatabaseInitialization(
    config: string,
    answers: MultiDatabaseInitAnswers,
) {
    const configPath = resolve(config);
    const directory = dirname(configPath);
    await mkdir(directory, { recursive: true });
    const file = await open(configPath, 'wx');
    try {
        await file.writeFile(renderMultiConfig(answers), 'utf8');
    } finally {
        await file.close();
    }
    const environment: Record<string, string> = {};
    for (const db of answers.databases) {
        const prefix = envPrefix(db.key);
        Object.assign(environment, {
            [`${prefix}_HOST`]: db.hostname,
            [`${prefix}_DATABASE`]: db.database,
            ...(db.transport === 'otto'
                ? { [`${prefix}_OTTO_TOKEN`]: db.token }
                : {
                    [`${prefix}_USERNAME`]: db.username,
                    [`${prefix}_PASSWORD`]: db.password,
                }),
        });
    }
    await updateEnvironment(resolve(directory, '.env'), environment);
    await ensureEnvironmentIgnored(directory);
}

export async function readEnvironment(path: string): Promise<Record<string, string>> {
    try {
        const contents = await readFile(path, 'utf8');
        return Object.fromEntries(
            contents
                .split(/\r?\n/)
                .map((line) => line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/))
                .filter((match) => match)
                .map((match) => [match![1], decodeEnvironmentValue(match![2])]),
        );
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return {};
        }
        throw error;
    }
}

function renderConfig(answers: DataApiInitAnswers) {
    const runtime = answers.transport === 'otto'
        ? "{provider: 'otto', hostnameEnv: 'FM_HOST', databaseEnv: 'FM_DATABASE', tokenEnv: 'FM_OTTO_TOKEN'}"
        : "{provider: 'data-api', hostnameEnv: 'FM_HOST', databaseEnv: 'FM_DATABASE', usernameEnv: 'FM_USERNAME', passwordEnv: 'FM_PASSWORD'}";
    const credentials = answers.transport === 'otto'
        ? "{method: 'otto', token: required('FM_OTTO_TOKEN')}"
        : "{method: 'filemaker', username: required('FM_USERNAME'), password: required('FM_PASSWORD')}";
    return `import {dataApiSchemaSource, defineTypegenConfig} from '@jd-data-limited/easy-fm/typegen'

function required (name) {
    const value = process.env[name]
    if (!value) throw new Error(\`Missing required environment variable \${name}\`)
    return value
}

export default defineTypegenConfig({
    output: ${JSON.stringify(answers.output)},
    entrypoint: './src/easyfm.ts',
    runtime: ${runtime},
    source: dataApiSchemaSource({
        hostname: required('FM_HOST'),
        database: required('FM_DATABASE'),
        credentials: ${credentials},
        externalSources: []
    })
})
`;
}

function renderMultiConfig(answers: MultiDatabaseInitAnswers) {
    const databases = answers.databases
        .map((db) => {
            const prefix = envPrefix(db.key);
            const runtime = db.transport === 'otto'
                ? `{provider: 'otto', hostnameEnv: '${prefix}_HOST', databaseEnv: '${prefix}_DATABASE', tokenEnv: '${prefix}_OTTO_TOKEN'}`
                : `{provider: 'data-api', hostnameEnv: '${prefix}_HOST', databaseEnv: '${prefix}_DATABASE', usernameEnv: '${prefix}_USERNAME', passwordEnv: '${prefix}_PASSWORD'}`;
            const credentials = db.transport === 'otto'
                ? `{method: 'otto', token: required('${prefix}_OTTO_TOKEN')}`
                : `{method: 'filemaker', username: required('${prefix}_USERNAME'), password: required('${prefix}_PASSWORD')}`;
            return `${JSON.stringify(db.key)}: {runtime: ${runtime}, source: dataApiSchemaSource({hostname: required('${prefix}_HOST'), database: required('${prefix}_DATABASE'), credentials: ${credentials}, externalSources: []})}`;
        })
        .join(',\n        ');
    return `import {dataApiSchemaSource, defineTypegenConfig} from '@jd-data-limited/easy-fm/typegen'\n\nfunction required(name) { const value = process.env[name]; if (!value) throw new Error(\`Missing required environment variable \${name}\`); return value }\n\nexport default defineTypegenConfig({output: ${JSON.stringify(answers.output)}, entrypoint: './src/easyfm.ts', databases: {\n        ${databases}\n    }})\n`;
}

function envPrefix(key: string) {
    return `FM_${key.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`;
}

async function updateEnvironment(path: string, values: Record<string, string>) {
    let contents = '';
    try {
        contents = await readFile(path, 'utf8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw error;
        }
    }
    const lines = contents ? contents.split(/\r?\n/) : [];
    for (const [name, value] of Object.entries(values)) {
        const replacement = `${name}=${JSON.stringify(value)}`;
        const index = lines.findIndex((line) => line.startsWith(`${name}=`));
        if (index >= 0) {
            lines[index] = replacement;
        } else {
            lines.push(replacement);
        }
    }
    await writeFile(
        path,
        `${lines.filter((line, index) => line || index < lines.length - 1).join('\n')}\n`,
        { encoding: 'utf8', mode: 0o600 },
    );
}

function decodeEnvironmentValue(value: string) {
    const trimmed = value.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
        try {
            return JSON.parse(trimmed) as string;
        } catch {
            return trimmed.slice(1, -1);
        }
    }
    return trimmed;
}

async function ensureEnvironmentIgnored(directory: string) {
    const path = resolve(directory, '.gitignore');
    let contents = '';
    try {
        contents = await readFile(path, 'utf8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw error;
        }
    }
    const alreadyIgnored = contents.split(/\r?\n/).some((line) => {
        const rule = line.trim();
        return (
            rule === '.env' || rule === '/.env' || rule === '.env*' || rule === '/.env*'
        );
    });
    if (alreadyIgnored) {
        return;
    }
    const prefix = contents && !contents.endsWith('\n') ? '\n' : '';
    await writeFile(path, `${contents}${prefix}.env\n`, 'utf8');
}
