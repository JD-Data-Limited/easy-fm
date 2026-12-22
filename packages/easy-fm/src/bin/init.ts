import chalk from 'chalk';
import inquirer from 'inquirer';
import type { Question } from 'inquirer';
import { dirname, resolve } from 'node:path';
import {
    configExists,
    type DataApiInitDatabaseAnswers,
    writeMultiDatabaseInitialization,
} from '../typegen/init.js';

export { configExists } from '../typegen/init.js';
export interface InitOptions {
    config: string;
}
interface InitPromptAnswers {
    key: string;
    transport: 'data-api' | 'otto';
    hostname: string;
    database: string;
    username?: string;
    password?: string;
    token?: string;
}

export async function initializeTypegen({ config }: InitOptions): Promise<boolean> {
    const configPath = resolve(config);
    if (await configExists(configPath)) {
        console.log(chalk.yellow(`Config already exists: ${configPath}`));
        return false;
    }
    console.log(chalk.bold.cyan('EasyFM typegen setup'));
    const { output } = await inquirer.prompt<{ output: string }>([
        {
            type: 'input',
            name: 'output',
            message: 'Generated client directory',
            default: './src/easyfm-generated',
            validate: required('Output directory'),
        },
    ]);
    const databases: DataApiInitDatabaseAnswers[] = [];
    let more = true;
    while (more) {
        const questions: Question<InitPromptAnswers>[] = [
            {
                type: 'input',
                name: 'key',
                message: 'Database client name',
                validate: (value: string) =>
                    !value.trim()
                        ? 'Client name is required'
                        : databases.some((db) => db.key === value)
                            ? 'Client name must be unique'
                            : true,
            },
            {
                type: 'select',
                name: 'transport',
                message: 'Data API transport',
                default: 'data-api',
                choices: [
                    { name: 'FileMaker Data API', value: 'data-api' },
                    { name: 'Otto', value: 'otto' },
                ],
            },
            {
                type: 'input',
                name: 'hostname',
                message: 'FileMaker host URL',
                default: 'https://',
                validate: validHost,
            },
            {
                type: 'input',
                name: 'database',
                message: 'Database filename',
                validate: required('Database filename'),
            },
            {
                type: 'input',
                name: 'username',
                message: 'Username',
                validate: required('Username'),
                when: (answers: Partial<InitPromptAnswers>) =>
                    answers.transport === 'data-api',
            },
            {
                type: 'password',
                name: 'password',
                message: 'Password',
                validate: required('Password'),
                when: (answers: Partial<InitPromptAnswers>) =>
                    answers.transport === 'data-api',
            },
            {
                type: 'password',
                name: 'token',
                message: 'Otto API key',
                validate: required('Otto API key'),
                when: (answers: Partial<InitPromptAnswers>) =>
                    answers.transport === 'otto',
            },
        ];
        const answers = await inquirer.prompt<InitPromptAnswers>(questions);
        databases.push(toInitAnswers(answers));
        const result = await inquirer.prompt<{ more: boolean }>([
            {
                type: 'confirm',
                name: 'more',
                message: 'Add another database?',
                default: false,
            },
        ]);
        more = result.more;
    }
    await writeMultiDatabaseInitialization(configPath, { output, databases });
    console.log(chalk.green(`Created ${configPath}`));
    console.log(
        chalk.green(
            `Saved database-scoped credentials in ${resolve(dirname(configPath), '.env')}`,
        ),
    );
    console.log(chalk.dim('Keep .env out of version control.'));
    return true;
}

function toInitAnswers(
    answers: InitPromptAnswers,
): DataApiInitDatabaseAnswers {
    const base = {
        key: answers.key,
        hostname: answers.hostname,
        database: answers.database,
    };
    if (answers.transport === 'otto') {
        if (!answers.token) throw new Error('Otto API key is required');
        return { ...base, transport: 'otto', token: answers.token };
    }
    if (!answers.username || !answers.password) {
        throw new Error('Username and password are required');
    }
    return {
        ...base,
        transport: 'data-api',
        username: answers.username,
        password: answers.password,
    };
}

function required(label: string) {
    return (value: string) => (value.trim() ? true : `${label} is required`);
}
function validHost(value: string) {
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:'
            ? true
            : 'Use an http:// or https:// URL';
    } catch {
        return 'Use a valid http:// or https:// URL';
    }
}
