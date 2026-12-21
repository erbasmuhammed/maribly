// A review is scoped to this tab, independent of any signed-in workspace.
const key = "maribly:live-review-v2";
export function reviewerKey() {
  try {
    const token = sessionStorage.getItem(key);
    return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}
export function enterReview(token: string) {
  sessionStorage.setItem(key, token);
  window.location.replace("/");
}
export function leaveReview() {
  sessionStorage.removeItem(key);
  window.location.replace("/review");
}
