# easy-fm

`easy-fm` is a Node.js client for Claris FileMaker Data API.

It helps you connect Node.js code to FileMaker Server or FileMaker Cloud so you can fetch
records, run finds, edit data, work with portals, and run scripts using a typed JavaScript
or TypeScript API.

## Requirements

- Node.js `22+`
- FileMaker Data API enabled
- account with `fmrest` privilege
- at least one accessible layout

Claris Data API reference:
[`help.claris.com/en/data-api-guide/content/index.html`](https://help.claris.com/en/data-api-guide/content/index.html)

## Install

```sh
# npm
npm install @jd-data-limited/easy-fm
# pnpm
pnpm add @jd-data-limited/easy-fm
# Yarn
yarn add @jd-data-limited/easy-fm
# Bun
bun add @jd-data-limited/easy-fm
```

## Getting started

Use the local EasyFM CLI to set up credentials and generate a client from your FileMaker
schema. The setup asks for the host, database, transport (FileMaker Data API or Otto),
credentials, and output directory. It writes credentials to `.env` and creates
`easyfm.config.js`. Keep `.env` out of version control.

```sh
# npm
npm exec -- easyfm init
# pnpm
pnpm exec easyfm init
# Yarn
yarn run easyfm init
# Bun
bun run easyfm init
```

Generate the client after setup:

```sh
# npm
npm exec -- easyfm typegen
# pnpm
pnpm exec easyfm typegen
# Yarn
yarn run easyfm typegen
# Bun
bun run easyfm typegen
```

By default, typegen writes `client.js`, `client.d.ts`, and `schema.json` to
`src/easyfm-generated/`. It also creates `src/easyfm.ts`, which builds a ready-to-use
client from the connection details in `.env`. Typegen never overwrites this entrypoint,
so you can edit it if your application needs a custom setup.

Load `.env` using your application's existing environment setup, then import the
entrypoint. The database key and layout names below come from your typegen config and
FileMaker schema; use the field names returned in your generated types.

```ts
import { easyfm } from './easyfm.js';

const layout = easyfm.database.Contacts_API;
const records = await layout.records
    .list({
        portals: {},
        limit: 25,
    })
    .fetch();

for (const record of records) {
    console.log(record.fields.FirstName.value, record.fields.LastName.value);
}
```

The generated declaration file supplies the layout, field, and portal types, so editor
completion and TypeScript errors follow the schema typegen discovered. `schema.json`
contains the schema manifest. If your config defines a database key such as `crm`, access
its layouts through `easyfm.crm`; generated types also flag unknown layout and field
names.

## Important Notes

- FileMaker Data API is layout-based, so fields and portals must be available on the
  layout you use.
- Portal data is not fetched unless you request it.
- `recordId` and `modId` are internal FileMaker IDs. Avoid treating `recordId` as a
  business ID; `modId` can still be useful for change or concurrency checks.
- Date and timestamp formatting follows the host timezone rules you configure, with
  defaults chosen to better match FileMaker UI expectations.

## Documentation

> Updating from v4 to v5? Check the guide here;
> [`docs/upgrade-to-v5.md`](./docs/upgrade-to-v5.md)

Start here:

- [`docs/getting-started.md`](./docs/getting-started.md): first connection, first find,
  closing sessions
- [`docs/core-concepts.md`](./docs/core-concepts.md): host, database, layout, record,
  portal, IDs

Task guides:

- [`docs/working-with-records.md`](./docs/working-with-records.md): list, create, update,
  duplicate, delete, portal rows
- [`docs/query-recipes.md`](./docs/query-recipes.md): find requests, sorting, paging,
  script hooks
- [`docs/authentication-and-sessions.md`](./docs/authentication-and-sessions.md): auth
  modes, pooling, lifecycle
- [`docs/provider-api.md`](./docs/provider-api.md): custom transports and provider
  sessions
- [`docs/typescript-layouts.md`](./docs/typescript-layouts.md): typed layouts and stronger
  autocomplete
- [`docs/testGuide.md`](./docs/testGuide.md): local test commands

API reference:

- [`../docs-site/`](../docs-site): Fumadocs application with a native, generated TypeScript API reference

## Build Docs

From the repository root:

```sh
pnpm docs:build
```

## Test

```sh
npm test
npm run test:unit
npm run test:integration
```

Integration tests require a working FileMaker environment and credentials.
