# How do I publish an llms.txt file?

Publish `/llms.txt` at the site root as a markdown file. It starts with one heading and a short summary, then lists the
pages an agent reads first.

## Why it matters

An agent that cannot find the page it needs guesses at URLs. The file gives it the list, and how often it changes follows
how often your pages change. A CORS-simple request needs no preflight.

## Verify

Run `curl -s https://example.com/llms.txt` and read the first line.
