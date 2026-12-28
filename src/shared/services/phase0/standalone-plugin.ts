import { ARCHIVE_SEARCH_URL } from '@/shared/constants/phase0';

/** A Nuvio-format plugin used when the test runner's server is not available. */
export const STANDALONE_PLUGIN = `
async function getStreams() {
  const response = await fetch("${ARCHIVE_SEARCH_URL}");
  const data = await response.json();
  return data.response.docs.map((doc) => ({ name: "Archive", url: "https://archive.org/details/" + doc.identifier }));
}
module.exports = { getStreams };
`;
