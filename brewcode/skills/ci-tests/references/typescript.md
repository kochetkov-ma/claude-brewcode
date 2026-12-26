# TypeScript and JavaScript: install, types, lint, monorepo

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. Test runners and frameworks: `js-tests.md`.
Versions: `curl -s https://registry.npmjs.org/<pkg>/latest | jq '{version, peerDependencies}'` (scoped name: `@a%2Fb`).

## 1. Read first

| Fact | Where |
|---|---|
| package manager | `packageManager` / `devEngines.packageManager` in `package.json`, else the lockfile. `.yarnrc.yml` = Yarn berry (package `@yarnpkg/cli`; `yarn` in the registry is 1.x) |
| monorepo | `pnpm-workspace.yaml`, `workspaces`, `turbo.json*`, `nx.json` |
| work done twice | types checked by `next build`, `nest build`, `ts-jest`, `vue-tsc` AND a `typecheck` job; a build in every shard; coverage in every job |

**Cache folder trap:** `npm ci` deletes `node_modules` first. A tool cache under `node_modules/.cache` or `node_modules/.vitest-cache` that is restored before the install is gone. Put caches into an ignored `.cache/` in the project, or restore after the install.

## 2. Upgrade gates: only if the prompt asks for new versions

- **TypeScript 7 is stable, but no drop-in for tools that import the compiler.** On the check date `typescript-eslint` stopped below 6.1, `ts-jest` below 7, `@astrojs/check` at 6, and `@nestjs/cli` brought its own 6.0. Read `peerDependencies` again.
  - Side by side: `"typescript": "npm:@typescript/typescript6@<v>"` for the tools plus `"@typescript/native": "npm:typescript@<v>"` for `tsc`. The first alone leaves only `tsc6`.
  - 7 rejects `target: es5`, `moduleResolution: node`/`node10`, `baseUrl`; `types` defaults to `[]`, so `node` or `jest` globals vanish until listed. Repair this under 6.0 first.
- **npm 12 blocks install scripts of dependencies**, `allow-git` and `allow-remote` default to `none`, unknown CLI flags are errors. Sign: green `npm ci`, then esbuild, sharp or a native module is missing. Repair: `npm install-scripts approve` (writes `allowScripts` to the root `package.json`), `npm rebuild`. Approve only packages you looked at.
- pnpm stops with `ERR_PNPM_IGNORED_BUILDS` on unreviewed build scripts: map `allowBuilds:` in `pnpm-workspace.yaml`. Never `strictDepBuilds: false` to get green.
- Vitest 5: section 1 of `js-tests.md`.

## 3. Install: a fixed cost of every job

1. Fewer jobs before a faster install: jobs whose work is shorter than their setup become one job, with lint, types and unit tests side by side.
2. Frozen: `npm ci`; `pnpm install --frozen-lockfile` (automatic in CI); `yarn install --immutable`; `bun ci` (`bun install` does not freeze by itself).
3. Cache the store of the package manager. `actions/setup-node` caches by itself ONLY for npm, and only if `packageManager` or `devEngines.packageManager` names npm; else `cache: npm|pnpm|yarn`. Monorepo: `cache-dependency-path: '**/package-lock.json'`.
4. Worth one measurement: cache `node_modules` with key OS + arch + Node version + lockfile hash, no `restore-keys`, and SKIP the install on an exact hit. Output of install scripts that lies elsewhere (Prisma client, browsers) is missing then.
5. pnpm: its docs do not promise that a store cache is faster: compare restore + install with a plain install. `pnpm cache path` holds the lockfile verification log, the dominant cost once the store is warm: cache it too. `trustLockfile: true` skips that check: only in closed repositories, and only with a yes.
6. pnpm: no Corepack (a shim on every call). `pnpm/setup` with `cache: true` installs pnpm, Node and dependencies in one step, but needs pnpm 11 or newer. Older: `pnpm/action-setup`, then `actions/setup-node` with `cache: pnpm`, then the install.
7. Only what the job needs: `pnpm install --filter <pkg>...`, `yarn workspaces focus <pkg>`, `npm ci --omit=dev` for the image. Docker: `pnpm fetch` before `COPY . .`, then `pnpm install --offline`.

Check: the log shows a cache hit; restore + install + save of three runs on one lockfile is below the plain install.

## 4. Type check

| Lever | Detail |
|---|---|
| once | keep ONE full check. `typescript.ignoreBuildErrors` and the like only if a separate `tsc` job is a required check |
| native `tsc` (7) | Microsoft reports about 10x. Try `npx -p typescript@<7.x> tsc --noEmit` and compare the errors before changing anything |
| cores | `--checkers N` (default 4) and `--builders N` for `-b` multiply and cost memory. Small runner: `--checkers 1` or `--singleThreaded`. Another number can bring up order-dependent errors: same value locally and in CI |
| `incremental` in CI | works after a fresh checkout: it compares content, not dates (measured with 7.1) |
| project references | `composite` + `tsc -b`: pays with several packages, else extra output |
| `isolatedDeclarations` | other tools write `.d.ts` without the checker: for library monorepos where every build waits for `^build`. Costs explicit types on exports |
| `skipLibCheck: true` | cheap if missing. In a library it also skips your own `.d.ts` files |
| slow types | `tsc --extendedDiagnostics`, `tsc --generateTrace <dir>` |

```json
{ "compilerOptions": { "incremental": true, "noEmit": true, "tsBuildInfoFile": ".cache/tsc/app.tsbuildinfo" } }
```
Key: `tsc-<hash of lockfile and tsconfig*.json>-<sha>`, `restore-keys` = the same without the sha; the lockfile hash keeps a file of another TypeScript version out. With `tsc -b` cache `dist` AND the tsbuildinfo files together.

## 5. Lint and format

- **`eslint --cache` alone is useless after a checkout:** it compares file dates. `eslint --cache --cache-strategy content --cache-location .cache/eslint/` (the slash at the end makes it a folder), and store the folder.
- **Never `--cache` with type-aware rules:** ESLint does not track dependencies between files, results get stale. Split: a cached run without typed rules, an uncached run with them.
- Typed rules cost about one more type check: `projectService: true`, a narrow `include`.
- `--concurrency auto` (default `off`): every worker loads config, plugins and, with typed rules, its own program. Only for big repositories, measured.
- Slow rules: `TIMING=1 npx eslint .`, or `--stats --format json`. The first typed rule is charged for the whole type check.
- Oxlint: can run before ESLint, which keeps only the missing rules; start with `npx @oxlint/migrate`. `--type-aware` needs `oxlint-tsgolint` (not all typed rules) and a tsconfig that TypeScript 7 accepts; `--type-check` can replace the `tsc` job. Monorepo: build the `.d.ts` of dependencies first.
- Biome: `biome ci .`; pull request `--changed --since=origin/main`. Rule domains `project` and `types` make it scan the whole project with dependencies: the usual reason for "Biome is slow".
- Prettier as its own command, not as an ESLint rule.
- A new linter is a changed gate: list the rules that no longer run.

## 6. Turborepo, Nx, pnpm

- `turbo run lint typecheck test --affected` needs history: checkout with `fetch-depth: 0` and `filter: blob:none`. **Too shallow -> everything counts as changed, without an error.** Other base: `TURBO_SCM_BASE`.
- It selects whole packages; `futureFlags.affectedUsingTaskInputs: true` selects by task `inputs`, so a README edit runs no tests.
- Skip even the install: a first job with `turbo query affected --packages web --exit-code`: 1 = affected, 0 = not, 2 = error. Treat 2 as affected.
- `test` with `dependsOn: ["^build"]` is often needless when packages are imported as source: a task `"transit": { "dependsOn": ["^transit"] }` keeps the hash right and lets tests start at once.
- One Vitest run at the root = no cache per package. A `test` script per package = cached, but coverage must be merged.
- Why a miss: `turbo run test --dry=json`, `--summarize`; timeline: `--profile`. A variable that a task reads but does not declare: false HIT in loose mode, missing value in strict mode (default).
- Remote cache: pull requests read only (`--cache=local:rw,remote:r`), signed (`remoteCache.signature`). Without a service: `actions/cache` on `.turbo`.
- Nx: `nx affected -t lint test build` with `nrwl/nx-set-shas`: base = last GREEN commit of main. With "previous commit" the packages of a red push are never tested again. Atomizer (one task per spec file) needs Nx Cloud.
- **`@nx/s3-cache`, `gcs-cache`, `azure-cache`, `shared-fs-cache` are deprecated: cache poisoning, CVE-2025-36852, not repairable.** The same flaw sits in every cache that pull requests write and `main` reads.
- pnpm alone: `pnpm --filter "...[origin/main]" test`.
- Everything runs on `main` or nightly, whatever the selection says.

## 7. Not measured

From the mechanism only: merged jobs, cached `node_modules`, gain of `--concurrency`. Speed factors of `tsc` 7 and type-aware Oxlint are the vendors' numbers: measure here.
