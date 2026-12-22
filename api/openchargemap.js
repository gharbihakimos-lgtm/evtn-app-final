export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.OCM_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Station data is temporarily unavailable' });

  try {
    const response = await fetch(
      `https://api.openchargemap.io/v3/poi/?output=json&countrycode=TN&maxresults=200&key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!response.ok) throw new Error(`OpenChargeMap returned HTTP ${response.status}`);

    const stations = await response.json();
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json(stations);
  } catch (error) {
    console.error('[OpenChargeMap Error]:', error);
    return res.status(502).json({ error: 'Station data is temporarily unavailable' });
  }
}
