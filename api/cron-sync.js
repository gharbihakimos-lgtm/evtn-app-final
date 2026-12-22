import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from '../lib/firebaseAdmin.js';

function mapStation(ocm) {
  const address = ocm.AddressInfo || {};
  const connectors = new Set();
  let power = 0;

  for (const connection of ocm.Connections || []) {
    const title = connection.ConnectionType?.Title || '';
    if (title.includes('Type 2')) connectors.add('Type 2');
    else if (title.includes('CCS')) connectors.add('CCS');
    else if (title.includes('CHAdeMO')) connectors.add('CHAdeMO');
    else if (title) connectors.add('Prise domestique');
    power = Math.max(power, Number(connection.PowerKW) || 0);
  }

  return {
    name: address.Title || 'Station Recharge',
    address: address.AddressLine1 || address.Title || 'Tunisie',
    city: address.Town || 'Tunisie',
    lat: Number(address.Latitude),
    lng: Number(address.Longitude),
    power: power || 22,
    connectors: [...connectors].length ? [...connectors] : ['Type 2'],
    status: ocm.StatusType?.IsOperational === false ? 'offline' : 'available',
    price: ocm.UsageCost || 'Information sur place',
    operator: ocm.OperatorInfo?.Title || 'Réseau National TN',
    openHours: '24/7',
    lastUpdate: new Date().toISOString(),
    updatedBy: 'Auto-Sync (OpenChargeMap)',
    reference: `OCM-${ocm.ID}`,
    isSmart: true
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const apiKey = process.env.OCM_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ success: false, error: 'OCM_API_KEY is not configured' });
  }

  try {
    const db = getFirestore(getFirebaseAdminApp());
    const response = await fetch(
      `https://api.openchargemap.io/v3/poi/?output=json&countrycode=TN&maxresults=200&key=${encodeURIComponent(apiKey)}`
    );
    if (!response.ok) throw new Error(`OpenChargeMap returned HTTP ${response.status}`);

    const stations = await response.json();
    let syncedCount = 0;

    for (const station of stations) {
      const address = station.AddressInfo || {};
      if (!Number.isFinite(Number(address.Latitude)) || !Number.isFinite(Number(address.Longitude))) continue;

      const stationId = `tn-real-${station.ID}`;
      const stationRef = db.collection('stations').doc(stationId);
      const current = await stationRef.get();
      const currentData = current.data();
      const lastUpdate = currentData?.lastUpdate ? new Date(currentData.lastUpdate) : null;
      const updatedBy = currentData?.updatedBy || '';
      const recentlyUpdatedByUser = updatedBy &&
        !updatedBy.startsWith('Auto-Sync') &&
        !updatedBy.startsWith('OpenChargeMap') &&
        updatedBy !== 'Système (Auto)' &&
        lastUpdate &&
        (Date.now() - lastUpdate.getTime()) < 24 * 60 * 60 * 1000;

      if (recentlyUpdatedByUser) continue;

      await stationRef.set(mapStation(station), { merge: true });
      syncedCount++;
    }

    return res.status(200).json({
      success: true,
      syncedCount,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('[Cron Sync Error]:', error);
    return res.status(500).json({ success: false, error: 'Station sync failed' });
  }
}
