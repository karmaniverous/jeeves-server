# @karmaniverous/jeeves-server-core

Shared workspace package consumed by the jeeves-server packages (the service, the SDK, the MCP package and the OpenClaw plugin); it names no client (Decision 81): the endpoint catalog with its schemas and error codes, the OpenAPI document, the config schema and the key utilities.

## Entry points

| Import | Contents |
| --- | --- |
| `@karmaniverous/jeeves-server-core` | Everything below, including the Node-only key functions |
| `@karmaniverous/jeeves-server-core/catalog` | Browser-safe: `SERVER_CATALOG`, its schemas and types, `shareQuerySchema`, `entryNameProblem` and the error codes. Imports only `zod` and `@karmaniverous/jeeves/catalog`, so the SDK and the web client can bundle it |
| `@karmaniverous/jeeves-server-core/openapi.json` | The OpenAPI 3.1 document generated from the catalog |

## Exports

### Endpoint Catalog

`SERVER_CATALOG` is built with `defineCatalog` from `@karmaniverous/jeeves/catalog`: jeeves' standard `status`, `config` and `configApply` entries, then one entry per machine-API route, grouped in `src/catalog/*Entries.ts`. Each entry names its method, path, description, request schemas (`params`, `query`, `body`), response schema, `auth` and `kind`; binary entries (`raw`, `export`, `exportMermaid`, `exportPlantUml`, `diagram`) declare a `contentType`. The entry name is the SDK method, the OpenAPI `operationId` and the plugin tool's base name (`server_` + snake_case: `browse` is `server_browse`, `linkInfo` is `server_link_info`). Browser routes (the SPA, sign-in, `/oauth/callback`, `/go/:slug`) are not in the catalog.

| Export | Description |
| --- | --- |
| `SERVER_CATALOG` | The catalog |
| `ServerEntryName`, `ServerEntry<N>`, `ServerInput<N>`, `ServerResponse<N>` | Entry names, an entry, its request input and its success response |
| `ServerHealth` / `serverHealthSchema` | The `health` block of `GET /status` (`cmd` and `chrome.path` optional: callers that aren't admin don't get them) |
| `shareQuerySchema` | The share-link parameters (`exp`, `d`, `dirs`, `s`, legacy `key`), in the query of every content and navigation entry |
| `browseListingQuerySchema`, `BROWSE_LIMIT_MAX`, `BROWSE_SORTS`, `BROWSE_ORDERS` | `browse`'s listing parameters (`sort` one of `BROWSE_SORTS`, `order` one of `BROWSE_ORDERS`, `name`, `type`, `limit` up to `BROWSE_LIMIT_MAX` = 500, `cursor`; Decision 40); with any of them a listing answers one batch with `nextCursor`, `total` and `extensions`. The SDK re-exports the three values. `normalBrowseType(raw)` reads a `type` filter as the server does (`md`, `MD` and `.md` are `.md`; `files`, `folders`; blank is none), for the server and the web client alike |
| `*Schema` | Every request and response schema, e.g. `fileContentResponseSchema`, `fileMutateBodySchema`, `shareResponseSchema` |
| `PERMISSIONS`, `permissionSchema`, `permissionIncludes(level, needed)` | The permission levels in order (`read`, `write`, `destructive`; 3.19 Decision 141): a grant holds one, and `write` includes `read`, `destructive` both. They are the `kind` every entry declares |
| `PERMISSION_WORDS` | Each level in plain words (`see files`; `create and change files, including overwriting them`; `delete and move files`; Decision 128), as the consent page, Connected apps and the OpenAPI scopes name them |
| `RESOURCES`, `resourceIdSchema` | The resources tokens are issued for, by id: `{ mcp: '/mcp' }` (Decision 127) |
| `grantSchema`, `grantIdSchema`, `grantSummarySchema` | A stored grant (one file per grant in the service's `grantDir`), its id (22 base64url characters), and one row of `grants` |
| `ACCESS_CHECK_MAX`, `accessCheckSchema`, `accessAnswerSchema` | The 3.24 `check` of `authStatus` (at most 50 paths) and one of its answers, `{ path, level }`, `level` being `null` where nothing is allowed. `browse`, `drives` and `fileContent` have the same `level` for a caller whose scopes use levels |
| `identityKindSchema` | The kinds of credential `authStatus` reports as `via`: `session`, `machineKey`, `loginSeedKey`, `mcpKey`, `grant` |
| `entryNameProblem(name, windows?)` | Why a file or folder operation would refuse a new entry's name (a path separator, `.` or `..`, a Windows device name such as `CON` or `CONIN$`, a control character, a trailing dot or space, and with `windows` a `:`), or `null`. The service refuses such a name with `400 SERVER_INVALID_PATH`; the web client checks a new name by the same rule before sending it |

`auth` is descriptive; the service enforces access itself. Content and navigation entries list the `k` query parameter and the `jeeves_session` cookie; insider and admin entries add `insiderOnly`; public entries are `'none'`; `pathKey` and `insiderKey` take the raw machine seed in `X-API-Key`; `receiveEvent` takes an event key as `k`.

### Error Codes

| Export | Description |
| --- | --- |
| `SERVER_ERROR_CODES` | Every `SERVER_*` code an error body (`{ statusCode, code?, error, message }`) can carry |
| `SERVER_ERROR_STATUS` | The HTTP status each code is sent with |

### OpenAPI Document

`openapi.json` is generated from `SERVER_CATALOG` with `buildOpenApiDocument` from `@karmaniverous/jeeves/openapi` and committed. The build writes it first (`npm run openapi` in `packages/core` does it alone), so what ships always follows the catalog: commit it with the change. The document is also exported as `SERVER_OPENAPI_DOCUMENT`. It carries an `oauth2` authorization-code scheme for the authorization server (3.19 Decision 148, through the generator's `oauth2` option, set in `scripts/openapiInfo.ts`): relative `/oauth2/authorize` and `/oauth2/token`, the three permission levels as scopes, and each entry that accepts a bearer credential offered the level its `kind` needs. It works only where the instance's authorization server is enabled.

### Crypto Functions

| Function | Description |
| --- | --- |
| `computePathKey(seed, path)` | HMAC-SHA256 outsider key for a normalized path (32 hex chars) |
| `computeInsiderKey(seed)` | HMAC-SHA256 insider key derived from a seed (32 hex chars) |
| `computeOutsiderKeyWithExpiry(seed, path, expiry)` | HMAC-SHA256 outsider key with embedded expiration |
| `computeDeepShareKey(seed, path, params)` | HMAC-SHA256 key for deep directory shares with depth/dirs/stack/expiry |
| `computeMcpKey(mcpSeed)` / `MCP_KEY_LABEL` | An insider's MCP key (64 hex chars), sent as `Authorization: Bearer <key>`: HMAC-SHA256 of its own derivation label keyed with the MCP seed, so it can never be an insider key (Decision 38) |
| `timingSafeEqual(a, b)` | Constant-time string comparison to prevent timing attacks |

`computePathKey`, `computeInsiderKey` and `computeOutsiderKeyWithExpiry` are re-exported from `@karmaniverous/jeeves`, which holds the one implementation; known-vector tests (`src/crypto.test.ts`) pin their output to what this package computed before. `computeDeepShareKey` and `timingSafeEqual` are this package's own.

### URL Key Parameter

| Export | Description |
| --- | --- |
| `URL_KEY_PARAM` | `'k'`: the query parameter every generated URL carries its auth key in |
| `LEGACY_URL_KEY_PARAM` | `'key'`: the old name, still accepted everywhere |
| `getUrlKey(query)` | Read the auth key from a parsed query object or `URLSearchParams`: `k` wins when both names are present; empty values count as absent; the first of repeated values is used |

### Config Schema

| Export | Description |
| --- | --- |
| `scopeEntrySchema`, `ScopeEntry` | An entry of an `allow` or `deny` list: a path pattern, or `{ path, level }` (3.24). A `scopes` list that mixes names and paths fails `jeevesConfigSchema` |
| `loggingConfigSchema` | Zod schema for `logging` config block (`level`, `file`, `rotation`, all optional) |
| `LoggingConfig` | Inferred TypeScript type from `loggingConfigSchema` |
| `jeevesConfigSchema` | Full server config Zod schema (includes `logging`, `oauth`, `publicUrl`, `trustProxyHeaders`, the 3.17 `mcp`, `files`, `diagrams` and `browse` blocks, the 3.20 `raw` and `claude` blocks, `consumers` and all other fields; requires `publicUrl` or `trustProxyHeaders: true` when email, Google or OAuth login is configured) |
| `prepareConfigFile` | A config file as written, made ready to validate: deprecated properties stripped, nested ones such as `mcp.scopes` included (each reported to an optional callback) and `${VAR}` references substituted; the raw object is not changed |
| `mcpConfigSchema`, `filesConfigSchema`, `diagramsConfigSchema`, `browseConfigSchema` | The 3.17 blocks: MCP limits and browser origins, file operation limits, `diagrams.render` limits, `browse.sortCacheSeconds`; every key optional with its default, and a limit with a ceiling refuses a higher value (Decision 53) |
| `rawConfigSchema`, `RawConfig` | The 3.20 `raw` block (optional): `trustedPaths`, globs on browse paths (default none) whose HTML, XHTML, SVG and XML raw replies the service serves without `Content-Security-Policy: sandbox` (Decision 187) |
| `claudeConfigSchema`, `ClaudeConfig`, `CLAUDE_DESCRIPTION_MAX` | The 3.20 `claude` block (optional, every key optional): `description` (at most 600 characters), `orientationFile`, `privacyPolicyUrl`, `jeevesDir`, `pluginDir`, `toolsDir` (3.22; absolute paths) and `transcriptRoot` (a browse path) |
| `mcpConfigSchema`'s `allowedOrigins` | The browser origins `/mcp` accepts (3.19 Decision 149): `'*'` (the default, any) or a list of hostnames as browsers send them (lower case, punycode; no scheme, port or path; IPv6 in brackets), extension ids exactly as their origins spell them, and `<scheme>://*` for an extension scheme such as `moz-extension://*`. An entry that could never match an `Origin` (`https://app.example`, `app.example:8443`, `App.Example`, `*.example`, `null`, `file://*`) fails validation |
| `authorizationServerSchema`, `clientAllowEntrySchema`, `staticClientSchema` | The 3.19 `authorizationServer` block (incoming OAuth; off unless `enabled`): `grantDir`, `accessTokenTtlSeconds`, `grantIdleDays`, `clients.known` (default `true`: admit `KNOWN_CLIENTS`), `clients.allow` (added to `KNOWN_CLIENTS`; each entry an `https` URL with a path and no query, fragment or user info; one ending in `/` is a prefix; a bare origin is refused, since it would admit every client on the host) and `clients.static`. Enabling it without `grantDir`, `auth.sessionSecret`, or a `publicUrl` that is an origin with no path fails `jeevesConfigSchema` (Decision 135) |
| `KNOWN_CLIENTS`, `knownClientSchema`, `KnownClient` | Every legitimate CIMD `client_id` found for 3.19 (Decisions 158, 160, 164): each an exact URL that passes the `clients.allow` entry rule, with the client's name, the evidence that the document is the client's, and the date it was checked. The service admits them with no client config unless `clients.known` is `false` |
| `parsePlainHttpsUrl(value)` | The one parser of a `client_id` and a `clients.allow` entry: a `URL` for an `https` URL with no query, fragment or user info, else `undefined`. The config schema validates entries with it and the service's allow-list matches with it |
| `CONFIG_LIMIT_CEILINGS`, `CONFIG_LIMIT_DEFAULTS` | Each limit's fixed ceiling and default (also on `./catalog`, so catalog entries set their `bodyLimit` from a ceiling) |
| `jeevesConfigFileSchema` | `jeevesConfigSchema` for a config file as written (validates `prepareConfigFile`'s result), so `config validate` and config apply accept exactly what startup accepts |
| `consumersSchema`, `consumerKeys`, `isKeySeed` | Consumer config (jeeves 0.13; Decisions 83, 85): the `consumers` area, one slice per consumer plugin, and the machine keys the slices declare (a slice's `key` that `isKeySeed` accepts, a string that isn't blank, named by its consumer id). A slice `key` that is blank or not a string, or a consumer id with a `key` that is also a `keys` name or `_internal`/`_plugin`, fails `jeevesConfigSchema` |

### API Types

| Type | Description |
| --- | --- |
| `ShareRequest` / `ShareResponse` | `POST /api/share` payloads (`ShareResponse.isDirectory`, optional: whether the shared path is an existing directory; sent by servers from 3.15.0) |
| `ShareForRequest` / `ShareForResponse` | `POST /api/util/share-for` payloads (audience-based sharing) |
| `AuthStatusResponse` | `GET /api/auth/status` response (from its schema; `via`, and for a grant `client` and `permission`, from 3.19; `access`, the answers to `check`, from 3.24) |
| `RotateKeyResponse` | `POST /api/rotate-key` response |
| `OAuthStartRequest` / `OAuthStartResponse` | `POST /api/oauth/start` payloads |
| `ExportCacheClearResponse` | `DELETE /api/export-cache` response |
| `FileMutationAction` | Union type for structured file mutation actions |
| `LinkInfoResponse` | `GET /api/link-info` response |
| `ExportLink` | Export link descriptor |
| `DriveEntry` | Drive/root listing entry |
| `DeepShareParams` | Parameters for deep share key derivation |

## Usage

```typescript
import {
  computeInsiderKey,
  computePathKey,
  type LoggingConfig,
  type ShareRequest,
} from '@karmaniverous/jeeves-server-core';

// Browser bundles: the catalog only.
import {
  SERVER_CATALOG,
  type ServerResponse,
} from '@karmaniverous/jeeves-server-core/catalog';
```

## How Packages Consume It

- **Service** (`packages/service`) — registers its routes from `SERVER_CATALOG`, validates config with `jeevesConfigSchema` (config files through `prepareConfigFile` and `jeevesConfigFileSchema`), throws the `SERVER_*` errors and serves `openapi.json`; its [API Reference](../service/guides/api-reference.md) is generated from the catalog.
- **SDK** (`packages/sdk`) — builds its typed client from the browser-safe `./catalog` entry.
- **Plugin** (`packages/openclaw`) — derives its key with `computeInsiderKey` and builds its catalog tools from `SERVER_CATALOG`.

## Upgrading from 0.4

0.5.0 replaces the `serverEndpoints` table with `SERVER_CATALOG` (built with `defineCatalog` from `@karmaniverous/jeeves`) and adds the error codes, the OpenAPI document and the `./catalog` entry. Code that read `serverEndpoints` uses `SERVER_CATALOG`, or calls the server through `@karmaniverous/jeeves-server-sdk`. See [Migrating to 3.16](../service/guides/migrating-to-3.16.md).
