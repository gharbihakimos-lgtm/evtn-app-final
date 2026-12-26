import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore, getFirebaseAdminApp } from '../lib/firebaseAdmin.js';

const REWARD_POINTS = { station: 10, review: 5, checkin: 2, plug: 5 };

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const app = getFirebaseAdminApp();
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    const caller = await getAuth(app).verifyIdToken(token);

    const { type, sourceId } = req.body || {};
    const points = REWARD_POINTS[type];
    if (!points || typeof sourceId !== 'string' || sourceId.length > 200) {
      return res.status(400).json({ error: 'Invalid reward request' });
    }

    const db = getAdminFirestore(app);
    const userRef = db.collection('users').doc(caller.uid);
    const now = new Date();
    let rewardId;
    let sourceRef;

    if (type === 'station') {
      sourceRef = db.collection('stations').doc(sourceId);
      rewardId = `station_${caller.uid}_${now.toISOString().slice(0, 10)}`;
    } else if (type === 'review') {
      sourceRef = db.collection('reviews').doc(sourceId);
      const reviewSnapshot = await sourceRef.get();
      if (!reviewSnapshot.exists || reviewSnapshot.data().userId !== caller.uid) {
        return res.status(403).json({ error: 'Review ownership check failed' });
      }
      rewardId = `review_${caller.uid}_${reviewSnapshot.data().stationId}`;
    } else {
      sourceRef = db.collection('stations').doc(sourceId);
      const dateKey = now.toISOString().slice(0, 10);
      rewardId = `${type}_${caller.uid}_${dateKey}`;
    }

    const rewardRef = db.collection('rewardEvents').doc(rewardId);
    const result = await db.runTransaction(async (transaction) => {
      const [userSnapshot, rewardSnapshot, sourceSnapshot] = await Promise.all([
        transaction.get(userRef),
        transaction.get(rewardRef),
        transaction.get(sourceRef)
      ]);

      if (!userSnapshot.exists) throw new Error('User profile not found');
      if (!sourceSnapshot.exists) throw new Error('Reward source not found');
      if (rewardSnapshot.exists) return { points: Number(userSnapshot.data().points) || 0, awarded: false };

      const source = sourceSnapshot.data();
      if (type === 'station' && source.createdBy !== caller.uid) throw new Error('Station ownership check failed');
      if (type === 'review' && source.userId !== caller.uid) throw new Error('Review ownership check failed');

      const nextPoints = (Number(userSnapshot.data().points) || 0) + points;
      transaction.update(userRef, { points: FieldValue.increment(points) });
      transaction.create(rewardRef, {
        userId: caller.uid,
        type,
        sourceId,
        points,
        createdAt: now.toISOString()
      });
      return { points: nextPoints, awarded: true };
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('[Reward Error]:', error);
    return res.status(400).json({ error: error.message || 'Unable to award points' });
  }
}
