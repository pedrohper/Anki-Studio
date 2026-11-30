# Security Policy

## Reporting a Vulnerability

Please report security vulnerabilities privately through [GitHub Security Advisories](https://github.com/pedrohper/Anki-Studio/security/advisories/new). Do **not** open a public issue for security reports.

Include in your report:

- The affected version or commit SHA
- Deployment mode (`public` or `private`) and relevant configuration
- Impact and concrete steps to reproduce the issue

**Redact sensitive data** before attaching logs, screenshots, or payloads — remove API keys, PINs, session cookies, and personal study material.

## Supported Versions

Security fixes are applied to the latest `main` branch and current `1.x` release. Self-hosted installations should pull the latest changes, rebuild the app or Docker image, and confirm the running service is on the patched version.

## Scope

Security issues in the following areas are explicitly in scope:

- **API key handling & privacy:** Leakage, unintended persistence, logging, or cross-provider transmission of `x-llm-key` / `x-tts-key` headers, browser key storage (`sessionStorage` vs opt-in `localStorage`), or bypassing `public` mode restrictions to access server-side keys.
- **SSRF & outbound request controls:** Bypassing IPv4/IPv6 private-range filtering, IP pinning, or redirect validation in `/api/extract`, abusing the closed LLM provider allowlist, or bypassing the Web Push endpoint allowlist and `publicOnlyLookup` in `/api/reminder`.
- **XSS & HTML injection via card content:** Bypassing server-side sanitization (`sanitize-html`), client-side sanitization (`DOMPurify`), or per-request CSP nonces (`src/proxy.ts`), including via prompt injection inside study material or `.apkg` exports.
- **Private mode authentication & authorization:** Bypassing PIN provisioning/verification, `pin-guard` brute-force protections, opaque session validation/revocation, same-origin CSRF checks on mutating API routes, private-route blocking (`404`) in `public` mode, `/api/anki` action/parameter restrictions, or `.apkg` media validation.

### Out of Scope

- Outages, billing, or rate limits at third-party AI, TTS, or tunnel providers
- Vulnerabilities requiring an already compromised host machine or browser profile
- Running `private` mode over plain HTTP on a public network or misconfigured reverse proxies that fail to overwrite forwarded IP headers when `ANKI_STUDIO_TRUSTED_IP_HEADER` is enabled
