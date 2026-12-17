State a rule per crawler in `robots.txt`, say how your content may be used, and let user-fetch agents through your
firewall.

## Separate the three jobs

AI companies send different agents for different jobs, and one rule for all of them blocks more than you meant.

| Job                                | Example agents                   | Blocking it means                      |
| ---------------------------------- | -------------------------------- | -------------------------------------- |
| Collecting text to train models    | `GPTBot`, `CCBot`                | Your pages stay out of that training   |
| Indexing pages to cite in answers  | `OAI-SearchBot`, `PerplexityBot` | Those crawlers cannot index your pages |
| Fetching a page a person asked for | `ChatGPT-User`, `Claude-User`    | The assistant cannot read you for them |

To opt out of training and stay open to answer engines, disallow the training agents and leave the other two allowed.

```txt
User-agent: GPTBot
User-agent: CCBot
Disallow: /

User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Allow: /
```

## Check what your firewall does

`robots.txt` states a policy. A firewall or a bot rule decides what gets through, whatever the file says, and a
challenge page stops an assistant the same way a block does.

## Check your policy

[Audit your site](/audit?lane=web) to see what the audit read and what a user-fetch request received. A passing
`robots.txt` check means a policy is stated, not that it is the one you want. Scorecards that showed every check that
applied to them passing on 2026-12-17: [telnyx.com](/score/telnyx.com), [supabase.com](/score/supabase.com), and
[modelcontextprotocol.io](/score/modelcontextprotocol.io).

## The checks

{{GUIDE_CHECKS}}
