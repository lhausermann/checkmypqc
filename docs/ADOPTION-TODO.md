# Adoption: what the maintainer does by hand

Phase E (adoption) needs a few actions that only the project owner can take: accounts, approvals and
publications. Tick them off here. Everything else is automated in the repository.

## E1: MCP server (`https://checkmypqc.com/mcp`)

- [ ] **Matomo:** confirm Matomo Cloud is version 5.7 or later and shows the "AI Assistants" reports
      (Acquisition > AI Assistants, AI Chatbots).
- [ ] **Matomo:** create goal "Advisory click" (event category `CTA`, action `advisory`) and goal "Get updates
      click" (category `CTA`, action `updates`).
- [ ] **Matomo:** create segment "Channel Type is AI".
- [ ] **Matomo:** MCP events go to site 5 by default (`MATOMO_SITE_ID`). To keep them in a separate site, create
      one and set its ID in `.env`.
- [ ] **Approve the MCP Registry publication.** The domain proof is served at
      `https://checkmypqc.com/.well-known/mcp-registry-auth` from `MCP_REGISTRY_AUTH` in `.env`. Then run, or let
      Claude run:
      ```bash
      mcp-publisher login http --domain checkmypqc.com --private-key "$(cat .keys/mcp-registry.hex)"
      mcp-publisher publish deploy/registry/server.json
      curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=com.checkmypqc"
      ```
- [ ] **Test as a user in claude.ai:** Customize → Connectors → Add custom connector, URL
      `https://checkmypqc.com/mcp`, "No sign-in". Ask "Is github.com post-quantum?".
- [ ] **Test as a user in ChatGPT:** chatgpt.com/plugins → + → Add custom MCP server, same URL, no auth. Ask the
      same question.
- [ ] **Smithery:** sign in with GitHub and publish by URL.
- [ ] **mcp.so:** submit the free form (type "Remote Server"). Decline the paid listing unless you want it.
- [ ] **PulseMCP:** nothing to do; it imports from the official registry when submissions reopen.
- [ ] **Directories run by assistant vendors:** check whether Anthropic's connector directory and OpenAI's plugin
      directory accept public servers without sign-in, and submit with the prepared texts.

## E2: "Get updates" and advisory

- [ ] **HubSpot:** create the "Get updates" form (email, optional company or role, consent text) and send its
      form ID. Optionally set up a welcome email and a list.
- [ ] Confirm the advisory wording, and whether "Get advisory" uses the existing contact form or a new one.

## E3: Answer pages, sitemap, robots

- [ ] Review a sample of generated pages (each type, each language) before the deploy.
- [ ] **Google Search Console:** add the domain property for `checkmypqc.com` (DNS TXT), submit
      `https://checkmypqc.com/sitemap.xml`, and request indexing for `/`, `/fix/`, `/faq/` and `/learn/ai/`.
- [ ] **Bing Webmaster Tools:** import from Search Console, submit the sitemap, and check that IndexNow pings
      arrive. Bing's index also feeds ChatGPT search.
- [ ] **AEO baseline:** run the 20 questions in `docs/aeo.md` in ChatGPT, Claude, Perplexity, Gemini and Copilot,
      and log who is cited. Repeat monthly.
- [ ] **Off-site presence:**
  - pull requests to awesome-mcp-servers and the awesome post-quantum lists;
  - a "Show HN";
  - posts on r/netsec and r/sysadmin (where allowed), and on the CyGO LinkedIn;
  - AlternativeTo and Product Hunt;
  - emails to authors of PQC tool roundups.
  Drafts are prepared on request.

## E4: Monthly PQC index

- [ ] Provide a corrections contact address (`contactEmail` is empty in `publisher.config.ts`).
- [ ] Confirm Tranco attribution and the size of the list (start: top 1,000).
- [ ] Review the first index pull request before it is published.

## Every step

- [ ] Approve each deploy (`make deploy-vm`). If SSH to the VM is refused after a reboot, add the key back in
      the Scaleway project's SSH keys.
