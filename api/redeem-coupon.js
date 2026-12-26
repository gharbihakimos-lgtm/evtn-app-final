import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { mockCoupons } from '../src/data/mockCoupons.js';
import { getAdminFirestore, getFirebaseAdminApp } from '../lib/firebaseAdmin.js';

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

    const coupon = mockCoupons.find((item) => item.id === req.body?.couponId);
    if (!coupon) return res.status(404).json({ error: 'Offre introuvable' });

    const now = new Date();
    const passCode = `EVTN-PASS-${randomBytes(5).toString('hex').toUpperCase()}`;
    const redeemedCoupon = {
      ...coupon,
      passCode,
      redeemedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + (coupon.validityDays || 30) * 86400000).toISOString(),
      isUsed: false
    };

    const db = getAdminFirestore(app);
    const userRef = db.collection('users').doc(caller.uid);
    const result = await db.runTransaction(async (transaction) => {
      const userSnapshot = await transaction.get(userRef);
      if (!userSnapshot.exists) throw new Error('Profil utilisateur introuvable.');

      const points = Number(userSnapshot.data().points) || 0;
      if (points < coupon.pointsCost) {
        throw new Error(`Points insuffisants. Il vous manque ${coupon.pointsCost - points} points.`);
      }

      transaction.update(userRef, {
        points: FieldValue.increment(-coupon.pointsCost),
        coupons: FieldValue.arrayUnion(redeemedCoupon)
      });
      return { ...redeemedCoupon, remainingPoints: points - coupon.pointsCost };
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('[Coupon Redemption Error]:', error);
    return res.status(400).json({ error: error.message || 'Impossible de débloquer cette offre.' });
  }
}
