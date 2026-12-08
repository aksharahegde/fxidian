const basename = (path: string): string => (path.split('/').pop() ?? path).replace(/\.md$/, '');

export function composerPlaceholder(blocked: boolean, reason: string | null, notePath: string | null, include: boolean): string {
  if (blocked) return reason ?? 'No model selected';
  return include && notePath !== null ? `Ask about ${basename(notePath)}…` : 'Message fxidian…';
}
