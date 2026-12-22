import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from '../lib/firebaseAdmin.js';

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

    const { stationId, rating, comment, photoUrl } = req.body || {};
    if (typeof stationId !== 'string' || stationId.length > 200 ||
        !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        typeof comment !== 'string' || !comment.trim() || comment.length > 2000) {
      return res.status(400).json({ error: 'Invalid review' });
    }

    let safePhotoUrl;
    if (photoUrl !== undefined && photoUrl !== null && photoUrl !== '') {
      let parsedUrl;
      try {
        parsedUrl = new URL(photoUrl);
      } catch {
        return res.status(400).json({ error: 'Invalid review photo' });
      }
      if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'firebasestorage.googleapis.com' ||
          !parsedUrl.pathname.includes('/o/reviews%2F')) {
        return res.status(400).json({ error: 'Invalid review photo' });
      }
      safePhotoUrl = parsedUrl.toString();
    }

    const db = getFirestore(app);
    const stationRef = db.collection('stations').doc(stationId);
    const userRef = db.collection('users').doc(caller.uid);
    const reviewRef = db.collection('reviews').doc();
    const createdAt = new Date().toISOString();

    const review = await db.runTransaction(async (transaction) => {
      const [stationSnapshot, userSnapshot] = await Promise.all([
        transaction.get(stationRef),
        transaction.get(userRef)
      ]);
      if (!stationSnapshot.exists) throw new Error('Station not found');
      if (!userSnapshot.exists) throw new Error('User profile not found');

      const station = stationSnapshot.data();
      const reviewCount = Number(station.reviewCount) || 0;
      const average = Number(station.rating) || 0;
      const nextReviewCount = reviewCount + 1;
      const nextRating = ((average * reviewCount) + rating) / nextReviewCount;
      const reviewData = {
        stationId,
        rating,
        comment: comment.trim(),
        userName: userSnapshot.data().name || 'Utilisateur',
        userId: caller.uid,
        createdAt,
        ...(safePhotoUrl && { photoUrl: safePhotoUrl })
      };

      transaction.create(reviewRef, reviewData);
      transaction.update(stationRef, {
        rating: nextRating,
        reviewCount: nextReviewCount
      });
      return reviewData;
    });

    return res.status(201).json({ id: reviewRef.id, ...review });
  } catch (error) {
    console.error('[Review Creation Error]:', error);
    return res.status(400).json({ error: error.message || 'Unable to publish review' });
  }
}
