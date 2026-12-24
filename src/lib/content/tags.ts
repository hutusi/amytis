/** Whether a content item has a tag. Tags are matched regardless of case, as their URLs are lowercase. */
export function hasTag(item: { tags: string[] }, tag: string): boolean {
  const wanted = tag.toLowerCase();
  return item.tags.some(t => t.toLowerCase() === wanted);
}
