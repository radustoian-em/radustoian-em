# radustoian.com auth.md

Authentication and authorization discovery metadata for autonomous AI agents, MCP clients, and API clients interacting with radustoian.com.

---

## 1. Overview & Access Model

All public interfaces hosted on radustoian.com—including the Model Context Protocol endpoint (`/mcp`), the NLWeb conversational endpoint (`/ask`), the Public REST API (`/api/v1/*`), and discovery catalogs—are **public and read-only by default**. No account, password, or API key is required for anonymous read access.

For MCP clients and agents that prefer or require an OAuth 2.1 handshake (such as Gemini MCP connectors), radustoian.com also operates a **Public Read-Only OAuth 2.1 Authorization Server** supporting RFC 7591 Dynamic Client Registration, Authorization Code + PKCE (`S256`) with explicit user click-to-consent, ES256-signed JWT access tokens verifiable via JWKS, rotating refresh tokens, and RFC 7009 revocation.

- Primary Resource Identifier: `https://radustoian.com`
- MCP Resource Identifier: `https://radustoian.com/mcp`
- Primary Authorization Server (Issuer): `https://radustoian.com`
- Default Access Model: Anonymous public read-only access (no credentials required).
- Optional Bearer Verification: When an `Authorization: Bearer <jwt>` header is supplied, it is cryptographically verified (ES256 signature, `iss`, `aud`, `exp`, and `scope`). Invalid or expired Bearer tokens return `401 Unauthorized` with a `WWW-Authenticate` challenge pointing to RFC 9728 Protected Resource Metadata.

---

## 2. Discovery Endpoints

- Root Protected Resource Metadata (RFC 9728): `https://radustoian.com/.well-known/oauth-protected-resource`
- MCP Protected Resource Metadata (RFC 9728): `https://radustoian.com/.well-known/oauth-protected-resource/mcp`
- OAuth 2.1 Authorization Server Metadata (RFC 8414): `https://radustoian.com/.well-known/oauth-authorization-server`
- Discovery Configuration Mirror: `https://radustoian.com/.well-known/openid-configuration`
- JSON Web Key Set (ES256 Public Keys, RFC 7517): `https://radustoian.com/.well-known/jwks.json`
- Personal Agent Protocol (Poppy 1.0, `auth.disabled: true`): `https://radustoian.com/.well-known/poppy.json`

---

## 3. Supported Flows

### Option A: Anonymous Public Access (Default — No Key Required)
Agents may query `/mcp`, `/ask`, and `/api/v1/*` directly without sending an `Authorization` header.

### Option B: Public Read-Only OAuth 2.1 (Authorization Code + PKCE `S256`)
1. **Dynamic Client Registration (`POST /oauth/register`):** Public clients (`token_endpoint_auth_method: "none"`) register valid HTTPS or loopback (`localhost` / `127.0.0.1` / `[::1]`) `redirect_uris` and receive a `client_id` (no `client_secret` issued).
2. **Authorization (`GET /oauth/authorize` + `POST /oauth/authorize`):** Requires a registered `client_id`, exact-matched `redirect_uri`, `response_type=code`, and PKCE `code_challenge_method=S256`. Presents an explicit click-to-consent screen (no login or API key needed; no auto-approval) and redirects back to `redirect_uri` with a short-lived, single-use authorization code.
3. **Token Exchange & Refresh (`POST /oauth/token`):** Supports `grant_type=authorization_code` (with PKCE `code_verifier` validation) and `grant_type=refresh_token` (with single-use refresh token rotation). Returns ES256-signed JWT access tokens (`expires_in: 3600`).
4. **Revocation (`POST /oauth/revoke`):** Invalidates refresh tokens per RFC 7009.

### Option C: Anonymous Agent Claim (`POST /oauth/claim`, `agent_auth`)
Agents using `auth.md` discovery that simply want a short-lived read-only Bearer JWT without an interactive consent screen can `POST /oauth/claim` with `{"type": "anonymous"}` (or `grant_type=anonymous` form-encoded) and optional read-only `scope` (`read:profile`, `read:ai`). Returns a stateless ES256 JWT (`expires_in: 900`, no `refresh_token`).

---

## 4. Scopes

- `read:profile`: Read public biographical facts, client case studies, credentials, and career history.
- `read:ai`: Execute dynamic question answering, section retrieval, and read-only MCP/NLWeb tools.

---

## 5. Endpoints Reference

- Issuer: `https://radustoian.com`
- Registration Endpoint: `https://radustoian.com/oauth/register`
- Authorization Endpoint: `https://radustoian.com/oauth/authorize`
- Token Endpoint: `https://radustoian.com/oauth/token`
- Anonymous Claim Endpoint: `https://radustoian.com/oauth/claim`
- Revocation Endpoint: `https://radustoian.com/oauth/revoke`
- JWKS URI: `https://radustoian.com/.well-known/jwks.json`
- Documentation: `https://radustoian.com/auth.md`
