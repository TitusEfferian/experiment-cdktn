# infrastructure

A [CDK Terrain](https://cdktn.io) (CDKTN) TypeScript project, scaffolded with
`cdktn init --template=typescript` (cdktn-cli 0.25.2, local state, target `terraform`).

## Repository layout: two independent packages

This repository holds two npm packages that know nothing about each other. There are no
workspaces; each folder has its own `package.json`, and installs in one never touch the other.

| Folder            | Package            | Module system         | Dependencies / lockfile                    |
| ----------------- | ------------------ | --------------------- | ------------------------------------------ |
| `/` (repo root)   | `experiment-cdktn` | ES modules            | none (no lockfile, no `node_modules`)      |
| `infrastructure/` | `infrastructure`   | CommonJS (TypeScript) | own `package-lock.json` and `node_modules` |

Node scopes a package by its nearest `package.json`, so the root's `"type": "module"` does not
apply in here, and modules are resolved from `infrastructure/node_modules` first.

## Root application

```sh
npm install   # nothing to install today; the root has no dependencies
npm start     # node server.js -> http://localhost:3000
```

## Infrastructure (this folder)

Requires Node.js >= 22 and the Terraform CLI (>= 1.5.7) on `PATH`.

```sh
cd infrastructure
npm install        # or `npm ci` for an exact install from package-lock.json
npm run synth      # writes Terraform JSON to cdktf.out/
npm test           # jest unit tests in __tests__/
npx tsc --noEmit   # type check only
npm run get        # generate provider/module bindings into .gen/ (none configured yet)
```

`cdktn-cli` is a devDependency, so the `cdktn` binary used by the npm scripts comes from
`infrastructure/node_modules/.bin`; no global install is needed. Other CLI commands run through
`npx`, for example `npx cdktn diff`. `npx cdktn deploy` and `npx cdktn destroy` change real
infrastructure.

`npm run build` and `npm run compile` emit `.js` and `.d.ts` files next to the sources. They are
ignored by `.gitignore`, as are `node_modules/`, `cdktf.out/`, `.gen/` and local state files.

Always run npm commands for this project from inside `infrastructure/`; running them at the repo
root targets the root package instead.
