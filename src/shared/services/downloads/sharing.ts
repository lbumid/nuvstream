import type { DownloadRecord } from './types.ts';

/** Who is looking at the downloads. */
export type DownloadViewer = {
  profileId: string;
  /** Every profile, so that a deleted one's downloads are not hidden for good. */
  profileIds: string[];
  shared: boolean;
};

/** The existing profiles a download belongs to. */
export function downloadOwners(record: DownloadRecord, viewer: DownloadViewer): string[] {
  return (record.profileIds ?? []).filter((id) => viewer.profileIds.includes(id));
}

export function isVisible(record: DownloadRecord, viewer: DownloadViewer): boolean {
  const owners = downloadOwners(record, viewer);
  return viewer.shared || owners.length === 0 || owners.includes(viewer.profileId);
}
