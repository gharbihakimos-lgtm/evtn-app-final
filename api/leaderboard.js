import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from '../lib/firebaseAdmin.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const app = getFirebaseAdminApp();
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    await getAuth(app).verifyIdToken(token);

    const snapshot = await getFirestore(app).collection('users')
      .orderBy('points', 'desc')
      .limit(10)
      .get();

    const leaderboard = snapshot.docs.map((userDoc) => {
      const { name, points } = userDoc.data();
      return { id: userDoc.id, name: name || 'Utilisateur', points: Number(points) || 0 };
    });

    return res.status(200).json(leaderboard);
  } catch (error) {
    console.error('[Leaderboard Error]:', error);
    return res.status(500).json({ error: 'Unable to load leaderboard' });
  }
}
