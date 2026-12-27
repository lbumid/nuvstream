// Nuvio-format test plugin. The test replaces __BASE_URL__ with a local server.
async function getStreams(tmdbId, mediaType, season, episode) {
  await new Promise((resolve) => setTimeout(resolve, 5));
  const response = await fetch(`__BASE_URL__/${mediaType}/${tmdbId}`, { headers: { "X-Test": "yes" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { files } = await response.json();
  return files.map(({ path, quality }) => ({
    name: "Fixture",
    title: season ? `S${season}E${episode}` : "Movie",
    url: `__BASE_URL__${path}`,
    quality,
    headers: { Referer: "https://example.test/" },
  }));
}
module.exports = { getStreams };
