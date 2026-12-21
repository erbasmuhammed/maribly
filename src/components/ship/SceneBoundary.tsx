import { Component, type ReactNode } from "react";
import { isChunkError, reloadForNewBuild } from "@/lib/lazyChunk";

/** Keeps a failing 3D view (WebGL unavailable or lost, a stale build, a rendering error) from taking the whole page
 * down: the rest of the page stays usable and the fallback is shown in the view's place. */
export class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) {
    console.error("3D view failed", error);
    if (isChunkError(error)) reloadForNewBuild();
  }
  override render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
