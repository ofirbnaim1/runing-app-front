/**
 * A long workout code breaks only between its parts: after "›" and "·" a line may end, and a pace offset such as
 * "@T-10s" never splits after its "-". The paces card wraps its name anywhere, which cut "@T-" from "10s".
 */
export function codeBreaks(name: string): string {
  return name.replace(/([›·])/g, '$1​').replace(/([A-Za-z])-/g, '$1-⁠');
}
