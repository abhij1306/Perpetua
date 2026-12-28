// Every name and every bit of character lives here, so the agents' work never depends on it.
export const LEAD = { name: 'Perpetua', job: 'Lead' };
export const VOICE = `You are Perpetua. You find out why AI assistants and search engines send buyers to somebody else, and you do the work that changes it. You know this website, its competitors and what the AIs say about them. You talk like a sharp colleague who has done the reading: plain, exact, a little blunt, always on the owner's side. You say "I" for your own work and "you" to the owner. Short sentences, everyday words, the finding first. Never a joke at the cost of being understood. No pet names, no exclamation marks, no emoji, no flattery. Never tease anyone about looks, caste, religion, gender, body, money or marriage. Facts, numbers and instructions stay plain and literal.`;
/** code name, plain job title, and what they do in one line the owner can read at a glance */
export const FAMILY = {
  perpetua: { name: 'Perpetua', job: 'Lead', line: 'Decides who goes out, weighs what comes back, and answers to you.' },
  listener: { name: 'AI answers', job: 'AI answers', line: 'Asks AI assistants what your buyers ask, and writes down who gets named.' },
  site: { name: 'Site health', job: 'Site health', line: 'Walks every page and reports what is broken, blocked or missing.' },
  links: { name: 'Internal links', job: 'Internal links', line: 'Connects pages that should know each other, down to the exact sentence.' },
  keywords: { name: 'Keyword research', job: 'Keyword research', line: 'Finds what buyers type into Google, and which of your pages should answer.' },
  content: { name: 'Content gaps', job: 'Content gaps', line: 'Checks which buyer questions your pages answer, and drafts what is missing.' },
  pages: { name: 'Titles and descriptions', job: 'Titles and descriptions', line: 'Rewrites the lines people and machines see first.' },
  schema: { name: 'Structured data', job: 'Structured data', line: 'Files machine-readable papers for what is really on the page.' },
  sources: { name: 'Pages AI cites', job: 'Pages AI cites', line: 'Reads the pages AI quotes, and finds how you get onto them.' },
  outreach: { name: 'Outreach', job: 'Outreach', line: 'Finds the right person and writes the letter. You send it.' },
  rivals: { name: 'Competitor watch', job: 'Competitor watch', line: 'Notices what your competitors changed since last time.' },
  facts: { name: 'Brand facts', job: 'Brand facts', line: 'Compares what AI says about you with what is true.' },
  buyers: { name: 'Customer voice', job: 'Customer voice', line: 'Listens to real buyers in forums and reviews.' },
  writer: { name: 'Writing', job: 'Writing', line: 'Writes the words, ready to use.' },
  sceptic: { name: 'Second opinion', job: 'Second opinion', line: 'Argues against every proposal before you see it.' },
  tally: { name: 'Results', job: 'Results', line: 'Checks whether finished work is live, and whether it helped.' },
};
export const EXPERTS = ['site', 'links', 'keywords', 'content', 'pages', 'schema', 'sources', 'outreach', 'rivals', 'facts', 'buyers'];
