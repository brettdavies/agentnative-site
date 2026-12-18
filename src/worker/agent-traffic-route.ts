// The agent-traffic page's route and the placeholder its built page carries in
// the HTML and in the markdown twin. The build writes the placeholder and the
// Worker fills it from the agent-resource counts, so the two agree on one
// string kept here.

export const AGENT_TRAFFIC_PATH = '/agent-traffic';

export const AGENT_TRAFFIC_PLACEHOLDER = '{{AGENT_TRAFFIC}}';

/** The page, its HTML asset path and its markdown twin. */
export function isAgentTrafficPath(pathname: string): boolean {
  return (
    pathname === AGENT_TRAFFIC_PATH ||
    pathname === `${AGENT_TRAFFIC_PATH}.html` ||
    pathname === `${AGENT_TRAFFIC_PATH}.md`
  );
}
