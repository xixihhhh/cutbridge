# Security Policy

## Local-First Architecture

CutBridge processes all timeline files, CapCut / Jianying drafts, XML/OTIO/EDL projects, and media paths **100% locally** on your machine. It makes zero outbound network calls and has zero runtime third-party dependencies or native binary addons.

- The local Web Studio (`cutbridge ui`) binds exclusively to `127.0.0.1` by default.
- The XML parser (`src/core/xml.ts`) does not resolve external DTD entities (XXE-safe by design).

## Supported Versions

| Version | Supported |
|---|---|
| `0.1.x` | ✅ |

## Reporting a Vulnerability

If you discover a security vulnerability (for example, path traversal in the local UI server, HTML/XSS escaping issues in generated diff reports, or parser denial-of-service on crafted timelines), please report it privately via [GitHub Security Advisories](https://github.com/xixihhhh/cutbridge/security/advisories/new) rather than opening a public issue.

We aim to acknowledge reports within 48 hours and ship a verified fix promptly.
