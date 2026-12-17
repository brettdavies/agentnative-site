# Make your website work for AI agents

Audit your website for the files and endpoints agents read, then follow the fix for each check. A second track scores
CLI tools against eight principles.

Agents reach a website over HTTP. They fetch pages, read `llms.txt`, and call APIs and MCP servers. A site either
exposes a machine-readable, discoverable surface or forces the agent to scrape blind. The audit checks that surface and
gives the fix for each check that fails.

CLI tools face the same split. An agent asked to ship code, rotate a credential, or deploy a branch shells out to a
binary, reads the output, and picks the next move, with no human between the request and the process. The CLI standard
states what a tool does to keep that loop working: eight principles, whose requirements are each marked MUST, SHOULD, or
MAY.