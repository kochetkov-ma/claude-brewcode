# Ownership and receipts

## Select the owner before the write

- Reuse the owner already chosen for this BrewPage origin, workspace and target. OAuth tokens, browser sessions and code exchange stay in the MCP client. REST fits only when it supports the selected owner proof or the requested unsigned operation.
- Explicit account intent needs a compatible MCP connection and `requireAccount: true`. Present the host's Connect instructions or first-party consent when offered. An unavailable, unapproved or cancelled connection leaves the operation pending. Never replay or claim a finished anonymous publication during connection.
- An explicit new anonymous owner needs a route with neither bearer nor a saved or selected owner token. Setting `requireAccount` to false does not select that route.
- Otherwise reuse the workspace's one selected protected anonymous owner when the route supports it. If legacy history has several owners, ask once using nonsecret labels and use the chosen record. Keep legacy rows and previous publications.
- Use proof only at the matching first-party API origin. An owner token can create more publications and manage those it owns, a private management link reaches its own item, and an ordinary reader link only reads.
- Keep verified legacy owner proof even when its reader is a first-party subdomain and its update endpoint is unavailable. Resolve unproven or ambiguous history before writing. A custom reader address alone does not establish a first-party owner API endpoint.
- For a targeted edit, use the exact `kind`, `namespace` and `id` from a private receipt or authorized inventory, or the recorded owner API endpoint. Pass a full management URL privately, only to a tool that accepts it for this target. Never open it through a web reader, reconstruct it from a public link, or try alternate owners after a denied request. If proof is unavailable, request the original private receipt or equivalent owner authorization.

## Prepare for a new anonymous owner

A new key may be issued only once, so arrange its storage before the create, in the runner's protected store or a private delivery channel. This does not replace the owner-only tool-result check of the skill entry.

Use an existing authorized storage preference. Otherwise offer to save the key, in an owner-only interaction, naming the origin, this workspace, the actual vault or resolved private file, who can read it, and what the token can do: “Save the new brewpage.app owner key for this workspace in `<resolved protected destination>`? Only `<authorized reader>` can read it. It lets you manage this owner's publications and publish more under the same owner.”

The Claude plugin and generic POSIX stores use the workspace's `.claude/brewpage-history.md` and the fallback receipt `.claude/brewpage-recovery.json`. OpenClaw uses the working directory's `brewpage-history.md` and sibling `brewpage-recovery.json`. These are owner-only regular files with mode `0600`, ignored by Git before the write. Use the host's actual destination and access rules.

If workspace history is declined, agree on a protected receipt file before the create. The REST runner takes `--no-save --receipt-dir '{receipt_directory}'` and writes `brewpage-recovery.json` with mode `0600`. The directory must already exist, be owner-only with mode `0700`, and lie outside the workspace and any Git repository. Pick a new location if the file already exists.

Keep credential paths, raw token values, password values, and management URLs out of shared tool transcripts, content and logs. Pass supplied proof only through a host-supported protected field or private file.

For an MCP receipt, use the authorized host vault or import the new owner key into the runner's workspace store. Import only when the host can put the actual key in an owner-only `0600` file without exposing it to shared output or shell arguments. Use the installed `{runner}` and single-quoted slots from the [REST runner](rest-runner.md), with the exact reader link and the official owner endpoint from the verified receipt.

```bash
bash {runner} owner-store --target '{owner_api_url}' --reader '{reader_url}' --owner-token-file '{owner_token_file}'
```

It stores and reads back the local key without contacting BrewPage. A linked account or foreign deduplication winner supplies no new anonymous proof to import.

`--owner-token-file` also accepts an owner-only runner recovery JSON. Keep its exact proof, origin, target and reader identity together; `owner-store` verifies target and reader. Only the exact validated protected local fallback can implicitly reconcile its operation. An external proof import leaves a pending operation unchanged: close that with `owner-reconcile` below and an independently verified finding.

After a confirmed write whose history save failed, read the owner API target and reader link from the fixed protected workspace receipt, through a verified owner-only channel.

```bash
bash {runner} owner-recovery --private-output
```

An unresolved fallback blocks another saved write. Restore protected history storage, then run `owner-store` with that target, that reader link and the actual fallback path as `--owner-token-file`. The runner consumes the workspace fallback after verified history readback. Import a receipt outside the workspace the same way, or supply it as `--owner-token-file` on a future update.

## Reconcile an uncertain create

Use this path only for a pending local create whose result is unresolved, and keep the write blocked while its outcome or ownership is unknown. If the matching protected fallback is available, use `owner-recovery` and `owner-store` instead. These commands require a verified owner-only output channel.

```bash
bash {runner} owner-pending --private-output
```

The result is `{"pending":[{"operationId":...,"request":...,"recordedAt":...,"localBinding":...,"receiptAvailable":...}]}`. Copy the entire recorded `request` object without editing it. It holds the exact official endpoint, method, API kind, namespace, `payloadSha256`, `passwordProtected` and `deliveryMode`, plus `uploadName` for files and `stateSha256` for a site's separately sent Page data declaration. It holds no source content, credential or local file path. Treat its operation details as private.

`payloadSha256` fingerprints the submitted HTML/JSON envelope file, raw upload bytes or ZIP, not the rendered page or persisted server source. The local `operationId` is not sent to BrewPage and is not a server idempotency key. A reader link, raw owner key, current owner inventory or matching page appearance alone cannot identify the lost attempt.

Proceed only after an operator actually verifies a first-party finding matched to that attempt. The helper makes no external lookup and cannot authenticate the finding: it records an operator attestation, its reference and input digest. Never invent evidence, assert verification from this local record alone, or infer `no-write` because a publication was not found.

Through an already authorized private mechanism, place the resolution in an absolute, owned, non-symlink regular file named `brewpage-reconciliation.json`, mode `0600`. In a workspace repository it must be untracked and effectively ignored by Git. This reserved input cannot be uploaded. If protected input or actual external verification is unavailable, leave the operation pending.

| Resolution field | Required value |
|---|---|
| `schema` | `"brewpage-reconciliation-v1"` |
| `operationId` | Exact pending operation selected above |
| `outcome` | `"no-write"` for an actually verified absence of the write, or `"publication-owned"` for the verified completed write with recoverable owner proof |
| `request` | Entire exact request object for this operation; equality with its recorded local witness is mandatory |
| `evidence` | `{"source":"owner-verified-first-party","verifiedByOperator":true,"reference":"<actual bounded first-party finding reference>"}` only after that verification occurred |
| `receipt` | Required only for `publication-owned`: full actual receipt with `origin:"https://brewpage.app"`, official `ownerApi`, exact `readerUrl`, reusable `ownerToken`, typed `identity`, and `manageUrl` when present. If it includes `operationId`, it must match. Omit the receipt for `no-write`. |

Retain the request's original API kind and namespace. The only supported kind transition is a documented `POST /api/files` result published as an HTML page: for that independently verified `publication-owned` finding, add top-level `"routing":"files-to-html"`, keep the exact original files request, and supply the actual final HTML owner endpoint, identity and proof. Other routing values or kind mismatches are rejected.

```bash
bash {runner} owner-reconcile --operation '{operation_id}' --resolution-file '{resolution_file}' --private-output
```

An older opaque marker may have `request:null` and `localBinding:"unavailable"`. Only an independently verified operator match can resolve it: supply the actual externally established request, add top-level `"binding":"external-only"` to the same schema, and append `--external-only` to the command. This records an external attestation and does not recreate the missing local witness. Do not use that flag for a recorded request.

Reconciliation sends no HTTP request, retry or create, and its record is not a server receipt. After protected atomic journal/receipt readback, it clears only the selected marker and preserves other pending operations and owner history. Unknown outcomes, lost keys without recoverable proof, reader-only links, a raw key alone, and unverified or mismatched resolutions cannot clear the pending operation.

## Render the actual result

1. On a confirmed create or update, say what was done and give the exact reader `link`, the effective access, any applied Page data or domain result, and relevant notices, whatever happened to the credential storage. Read the actual listing and access information, including the runner's `VISIBILITY:` line, before calling it listed or password-protected. Say that anyone with the link can open an unlisted page without a password. An unrelated success does not resolve an unknown outcome.
2. In a private receipt, provide the actual `manageUrl` if authorized to display it, labelled private, and explain that it manages this publication. For signed ownership, say it is in the verified account's publications and give the returned private account management link when present; it requires no anonymous key save.
3. When newly issued anonymous proof was saved, name the protected destination in the private receipt. For verified reuse, say the existing owner key was used, keep its value private and skip a new save prompt. A missing `ownerToken` on an update or a deduplicated response does not erase existing proof.
4. If a create succeeded while history was declined or could not be saved, say both facts and keep the publication link. Confirm protected recovery when the runner reports `OWNER RECOVERY SAVED`: that JSON file retains the owner proof, private management link and exact publication identity, and serves recovery. The runner keeps them out of stdout even with `--private-output`. When a foreign deduplication winner lacks owner reach, provide the reader link and say management access was unavailable.

## Change who can find or open it

Listing an eligible hidden public publication, making a private publication public, and removing a password are separate owner decisions, each only on an explicit request.

To make a private publication public, use MCP `publication_settings` with `action: "make_public"` (Claude and Meta clients need a connected account) or REST `POST /api/{html|sites|files|json|kv}/{ns}/{id}/public` with owner proof. The same publication moves to a new public address, so return its new `link` and, privately, `manageUrl`. The old private link redirects there for 30 days. Visitor entries move with it, as does a custom domain while its profile still holds the publication.
