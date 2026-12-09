---
name: claude-seo
description: "Portable SEO analysis adapter for Antigravity, imported from AgriciDaniel/claude-seo (v2.7.1). Use for single-page HTML parsing, 47 deterministic on-page SEO checks, Schema.org JSON-LD generation, and bilingual hreflang/technical/sitemap/E-E-A-T checklists (e.g., auditing /[lang]/careers/[org] pages or local HTML fixtures)."
license: MIT
---

# Claude SEO (Antigravity Adapter)

Portable SEO analysis workflows, reference checklists, and Python inspection scripts adapted from [AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo) (`v2.7.1`, commit `b209a0976b2bf5b1363c537c2505a53c2680316f`).

## Runtime & Tool Mapping

Because `python` is not on the default Windows `PATH` in this environment, run the bundled Python scripts with `uv run` from the workspace root:

- **With HTML/HTTP dependencies** (`parse_html.py`, `page_checks.py`, `fetch_page.py`):
  ```powershell
  uv run --with beautifulsoup4 --with lxml --with requests python .agents/skills/claude-seo/scripts/<script.py> ...
  ```
- **Standard library only** (`schema_generate.py`, `portability_check.py`):
  ```powershell
  uv run python .agents/skills/claude-seo/scripts/<script.py> ...
  ```

### Antigravity Tool Equivalents

Upstream workflow docs in `references/workflows/` mention Claude Code tool names; use the Antigravity equivalents:

| Claude Code reference | Antigravity equivalent |
|---|---|
| `Read` | `read_file` |
| `Write` / `Edit` | `write_file` / `edit_file` |
| `Bash` / `"${CLAUDE_PLUGIN_ROOT}/scripts/claude-seo" run ...` | `run_command` with `uv run ... python .agents/skills/claude-seo/scripts/...` |
| `Glob` / `Grep` | `run_command` (`rg` / `Get-ChildItem`) |
| `WebFetch` | `fetch_page.py` (with SSRF checks in `url_safety.py`) or browser subagent |

## Supported Workflows & Commands

### 1. Deterministic Single-Page Checks (47 checks)

Run against a local HTML fixture (no network) or a live URL:

```powershell
uv run --with beautifulsoup4 --with lxml --with requests python .agents/skills/claude-seo/scripts/page_checks.py --file .agents/skills/claude-seo/examples/sample-careers-page.html --base-url https://mycareer.example/en/careers/acme-sdn-bhd
```

For a live URL (SSRF-guarded by `url_safety.py`):

```powershell
uv run --with beautifulsoup4 --with lxml --with requests python .agents/skills/claude-seo/scripts/page_checks.py --url https://example.com
```

### 2. HTML SEO Element Extraction

Extracts title, meta description, canonical, heading outline, images, internal/external links, JSON-LD entities, Open Graph/Twitter cards, hreflang, word count, and hidden-text/prompt-injection checks:

```powershell
uv run --with beautifulsoup4 --with lxml --with requests python .agents/skills/claude-seo/scripts/parse_html.py .agents/skills/claude-seo/examples/sample-careers-page.html --json
```

### 3. Schema.org JSON-LD Generation & Templates

- Run `schema_generate.py` for supported v2 JSON-LD generators (`reservation`, `order`, `discussion`, `profile`):
  ```powershell
  uv run python .agents/skills/claude-seo/scripts/schema_generate.py profile --name "Acme Sdn Bhd" --url https://mycareer.example/en/careers/acme-sdn-bhd --knows-about "Software Engineering" "Recruiting"
  ```
- Consult [schema/templates.json](./schema/templates.json) and [references/schema-types.md](./references/schema-types.md) for `Organization`, `JobPosting`, `WebSite`, `BreadcrumbList`, and other Schema.org templates.

### 4. Portable Audit & Guideline References

Load only the references needed for the current task:
- Page audit workflow: [references/workflows/seo-page.md](./references/workflows/seo-page.md)
- Technical SEO workflow: [references/workflows/seo-technical.md](./references/workflows/seo-technical.md)
- Schema workflow: [references/workflows/seo-schema.md](./references/workflows/seo-schema.md)
- Bilingual / `hreflang` workflow (relevant to `/[lang]/careers/[org]`): [references/workflows/seo-hreflang.md](./references/workflows/seo-hreflang.md)
- Sitemap workflow: [references/workflows/seo-sitemap.md](./references/workflows/seo-sitemap.md)
- Core Web Vitals, E-E-A-T, and quality gates: [references/cwv-thresholds.md](./references/cwv-thresholds.md), [references/eeat-framework.md](./references/eeat-framework.md), [references/quality-gates.md](./references/quality-gates.md)

## Unsupported / Not Installed (Claude Code-Only Features)

The following upstream components were **not** installed or adapted because they require Claude Code's runtime, headless browsers, heavy PDF/image toolchains, or external API credentials:

- Claude Code `/seo ...` slash commands and `${CLAUDE_PLUGIN_ROOT}/scripts/claude-seo` Bash launcher
- Parallel 18/20-agent Claude Code subagent orchestration (`agents/*.md`)
- Headless browser rendering, full-site Playwright crawling, and screenshot capture (`render_page.py`, `crawl_site.py`, `capture_screenshot.py`, `analyze_visual.py`, `lighthouse_agentic.py`)
- PDF/Excel report generation (`weasyprint`, `matplotlib`, `openpyxl`)
- External SEO API integrations and extension packs (`seo-google` GSC/GA4/PageSpeed/CrUX/Indexing, `seo-dataforseo`, `seo-backlinks`, `seo-bing`, `seo-posthog`, `seo-shopify`, `seo-local`, `seo-maps`, Firecrawl)

If a task asks for those unsupported features, state the gap explicitly and offer the supported single-page HTML, deterministic check, or reference-checklist workflow instead.
