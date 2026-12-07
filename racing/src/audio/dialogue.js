import dialogueTable from './dialogue.tsv?raw';

const lines = dialogueTable.trimEnd().split(/\r?\n/).slice(1);
export const dialogueLines = new Map(lines.map(line => {
  const [id, speaker, text] = line.split('\t');
  return [id, { speaker, text }];
}));
