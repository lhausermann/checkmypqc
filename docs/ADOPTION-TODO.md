# Adoption: step-by-step for the maintainer

Phase E (adoption) needs actions only the project owner can take: accounts, approvals, publications.
Do them in this order. Each step says how long it takes and what Claude prepares for you.

**Live since 5 December 2026:** the MCP server at `https://checkmypqc.com/mcp` (server 0.6.1, site 0.3.0)
and the domain proof at `https://checkmypqc.com/.well-known/mcp-registry-auth`. Claude Code connects,
calls `check_pqc` and `get_fix_guide`, and answers correctly.

---

## Week 1: get listed where assistants look (MCP server)

### Step 1. Try it yourself (10 min)
- [ ] **claude.ai:** go to Customize → Connectors → Add custom connector. Paste `https://checkmypqc.com/mcp`,
      choose "No sign-in", then ask: *"Is github.com post-quantum?"*
- [ ] **ChatGPT:** go to chatgpt.com/plugins → + → Add custom MCP server. Use the same URL, no authentication,
      and ask the same question.
- [ ] **Claude Code:**
      ```bash
      claude mcp add --transport http checkmypqc https://checkmypqc.com/mcp
      ```
- [ ] Tell Claude about anything that reads badly; the answers can be tuned.

### Step 2. Matomo (15 min)
- [ ] Check that your Matomo Cloud shows **Acquisition > AI Assistants** and **AI Chatbots**. That needs
      Matomo 5.7 or later; on Matomo Cloud it should already be there.
- [ ] Open **Behaviour > Events**. After step 1 you should see category `MCP` (one action per tool, the
      assistant as the name) and category `MCP result` (verdicts).
- [ ] Create a segment **"Channel Type is AI"** and save it for the dashboard.
- [ ] (After E2) Create the goals "Advisory click" (event category `CTA`, action `advisory`) and "Get updates
      click" (category `CTA`, action `updates`).

### Step 3. Official MCP Registry (15 min, the most important listing)
The registry feeds Glama, PulseMCP and mcp.directory automatically, and probably GitHub's registry and the
VS Code gallery.
- [ ] Install the publisher tool:
      ```bash
      brew install mcp-publisher
      ```
- [ ] Log in. This proves you own checkmypqc.com, using the key Claude generated; it stays on your Mac:
      ```bash
      mcp-publisher login http --domain checkmypqc.com --private-key "$(cat .keys/mcp-registry.hex)"
      ```
- [ ] Publish:
      ```bash
      mcp-publisher publish deploy/registry/server.json
      ```
- [ ] Check:
      ```bash
      curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=com.checkmypqc"
      ```
- [ ] Or ask Claude to run these three commands for you.

### Step 4. Claude Connectors Directory (30 min, plus review)
Highest-value listing for Claude users. Servers without sign-in are accepted for public data.
- [ ] Open https://claude.ai/directory/manage → Submit new → MCP connector. You need a paid Claude plan; on
      Team or Enterprise, an Owner submits.
- [ ] What you'll need; Claude can prepare all the text:
  - URL `https://checkmypqc.com/mcp`, no authentication;
  - documentation: `https://checkmypqc.com/#/learn/ai`;
  - privacy policy: `https://checkmypqc.com/#/privacy`;
  - a support contact. **We need an address:** `contactEmail` is empty in `publisher.config.ts`;
  - an icon (the site icon);
  - use cases and the seven compliance acknowledgements.
- [ ] Every tool already has a title and `readOnlyHint`, as the review requires.
- [ ] Review criteria: https://claude.com/docs/connectors/building/review-criteria. Escalations:
      mcp-review@anthropic.com.

### Step 5. ChatGPT plugin directory (1–2 h, plus review)
- [ ] Verify your organisation (individual or business) on https://platform.openai.com/plugins.
- [ ] Prepare:
  - privacy policy, website, support and terms URLs. **We have no terms page yet**; Claude can add one;
  - the domain-verification token, which Claude serves at the URL the portal gives you;
  - 5 positive and 3 negative test prompts, which Claude writes;
  - a short video walkthrough, which you record;
  - release notes.
- [ ] One review at a time; results come by email.

### Step 6. Free community directories (1 h total)
- [ ] **Smithery:** https://smithery.ai/new, sign in with GitHub, publish by URL. If its scan fails, Claude
      adds `/.well-known/mcp/server-card.json`.
- [ ] **mcp.so:** https://mcp.so/submit, type "Remote Server", the free option. Decline the $39 listing unless
      you want it.
- [ ] **mcpservers.org:** https://mcpservers.org/submit, free (about 2 weeks). Tick "supports remote
      connections" and give the registry name `com.checkmypqc/checkmypqc`.
- [ ] **mcp.directory:** claim the listing after step 3 (hello@mcp.directory).
- [ ] **Glama:** it appears automatically after step 3. Claim it, for free, by linking GitHub.
- [ ] **PulseMCP:** nothing to do; manual submissions are paused and it reads the official registry.
- [ ] **GitHub MCP Registry / VS Code:** check https://github.com/mcp a few days after step 3. If checkmypqc
      is missing, email partnerships@github.com.

### Step 7. Pull requests to lists (Claude can open them with your OK)
- [ ] **awesome-remote-mcp-servers** (jaw9c): a pull request for the hosted URL.
- [ ] **awesome-mcp-servers** (punkpeye): needs the Glama link from step 6; the repository can be self-hosted.
- [ ] **Docker MCP Catalog** (docker/mcp-registry): a pull request generated with its remote wizard.
- [ ] **Cline MCP Marketplace:** an issue with a 400×400 logo.
- Not yet: MCP Market (paid only, $29), LobeHub and cursor.directory (unclear processes). Revisit later.

---

## Week 2: the funnel (E2)

### Step 8. HubSpot (20 min)
- [ ] Create the **"Get updates"** form: email, optionally company or role, and consent text. Send Claude the
      **form ID**.
- [ ] Optional: a welcome email and a list.
- [ ] Confirm the advisory wording ("Need help facing AI-driven changes in cybersecurity? PQC is one of them…")
      and whether "Get advisory" uses the existing contact form.

Note: until E2 ships, the "Get updates" link in MCP answers (`/#/updates`) opens the home page.

---

## Weeks 2–3: answer engines and search (E3)

### Step 9. Review the generated pages (30 min)
- [ ] Claude generates the static pages (`/fix/<stack>/`, `/findings/<ID>/`, `/glossary/…`, `/faq/`, six
      languages). Read a sample before they go live.

### Step 10. Google Search Console (20 min)
- [ ] Add a **domain** property for `checkmypqc.com` and verify it with the DNS TXT record Google gives you.
- [ ] Submit `https://checkmypqc.com/sitemap.xml`.
- [ ] Request indexing for `/`, `/fix/`, `/faq/` and `/learn/ai/`.

### Step 11. Bing Webmaster Tools (10 min)
- [ ] Import the site from Search Console and submit the sitemap. Bing's index also feeds ChatGPT search.
- [ ] Check that IndexNow pings arrive after each deploy (Claude automates the ping).

### Step 12. AEO baseline (1 h now, then 30 min a month)
- [ ] Ask the 20 questions in `docs/aeo.md` in ChatGPT, Claude, Perplexity, Gemini and Copilot, and record
      who is cited.
- [ ] Repeat on the first Monday of each month, and compare with Matomo's "Channel Type is AI".

### Step 13. Off-site presence (spread over a month)
Claude drafts each of these texts; you post them:
- [ ] Show HN: "checkmypqc: check post-quantum TLS/SSH, now as an MCP server".
- [ ] r/netsec and r/sysadmin, where self-promotion rules allow.
- [ ] CyGO LinkedIn post, with the P-256 deadline (15 March 2027) as the hook.
- [ ] AlternativeTo and Product Hunt listings.
- [ ] Emails to authors of PQC tool roundups.

---

## Month 2: monthly PQC index (E4)

### Step 14. Before the first publication
- [ ] Provide a **corrections contact** address. It is the same gap as the support contact in step 4.
- [ ] Confirm Tranco attribution and the list size (start: top 1,000).
- [ ] Review the first index pull request before it is published.

---

## Every step
- [ ] Approve each deploy (`make deploy-vm`). If SSH to the VM is refused after a reboot, add the key back in
      the Scaleway project's SSH keys.
