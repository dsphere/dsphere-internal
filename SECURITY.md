# Security Policy

## Supported versions

Security fixes are applied on the **default branch** of this repository (typically where active development happens). Self-hosted deployments should track recent commits or tagged releases from maintainers when possible.

If this repository publishes **semver tags**, prefer upgrading to the latest patch/minor on your branch. Exact support windows depend on project releases—watch releases or changelog notes when available.

## Reporting a vulnerability

**Please do not** report security vulnerabilities through public GitHub issues, discussions, or pull requests.

### Preferred channels

1. **GitHub Security Advisories** (if this repo is hosted on GitHub): use **Security → Report a vulnerability** on the repository (private advisory).
2. **Email**: send details to **ds@dsphere.cn** (Digital Sphere (Hangzhou) Technology Co., Ltd.). If you fork or mirror this project, replace this address with your organization’s official security inbox.

Include:

- Description of the issue and impact (confidentiality, integrity, availability).
- Steps to reproduce or proof-of-concept (redacted if needed).
- Affected components (e.g. `server/`, `client/`, version/commit).
- Your contact for follow-up questions.

### What to expect

- **Acknowledgment**: we aim to acknowledge receipt within **5 business days** where staffing allows.
- **Triage**: severity assessment and fix planning.
- **Coordinated disclosure**: we prefer to release a fix before public technical details are shared widely.

If you believe you have found an active exploitation in production systems, say so explicitly in your report.

## Disclosure policy

- We credit reporters who wish to be named (optional) in release notes or advisories unless anonymity is requested.
- Please allow reasonable time for a fix before publishing exploit details.

## Security hardening for deployments

When self-hosting DSphere:

- Run behind HTTPS with modern TLS; do not expose database ports to the public internet.
- Use strong secrets for session keys, JWT/signing material, and database credentials; rotate periodically.
- Restrict admin interfaces and enable tenant isolation checks in custom code paths.
- Keep Node.js, OS packages, and Docker base images updated.

## License software vs. product licensing

This repository includes application features related to **customer/feature licensing** (product functionality). That is separate from the **open-source license** for the codebase ([LICENSE](LICENSE)).
