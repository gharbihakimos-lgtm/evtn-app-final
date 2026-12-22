import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from '../lib/firebaseAdmin.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ error: 'Authentication required' });

    const app = getFirebaseAdminApp();
    const firebaseAuth = getAuth(app);
    const caller = await firebaseAuth.verifyIdToken(token);
    const db = getFirestore(app);

    // Remove reviews and uploaded photos before removing the user identity.
    const reviews = await db.collection('reviews').where('userId', '==', caller.uid).get();
    const bucket = app.options.storageBucket;
    const photoPaths = new Set();
    for (const review of reviews.docs) {
      const photoUrl = review.data().photoUrl;
      if (!photoUrl || !bucket) continue;
      try {
        const url = new URL(photoUrl);
        if (url.hostname === 'firebasestorage.googleapis.com') {
          const match = url.pathname.match(/\/o\/(.+)$/);
          if (match) photoPaths.add(decodeURIComponent(match[1]));
        } else if (url.hostname === 'storage.googleapis.com') {
          const prefix = `/${bucket}/`;
          if (url.pathname.startsWith(prefix)) photoPaths.add(decodeURIComponent(url.pathname.slice(prefix.length)));
        }
      } catch { /* Ignore malformed or external photo URLs. */ }
    }
    if (bucket && photoPaths.size) {
      const { getStorage } = await import('firebase-admin/storage');
      const storageBucket = getStorage(app).bucket(bucket);
      await Promise.all([...photoPaths].map((path) => storageBucket.file(path).delete({ ignoreNotFound: true })));
    }

    for (let offset = 0; offset < reviews.docs.length; offset += 400) {
      const batch = db.batch();
      reviews.docs.slice(offset, offset + 400).forEach((review) => batch.delete(review.ref));
      await batch.commit();
    }

    await db.collection('users').doc(caller.uid).delete();
    await firebaseAuth.deleteUser(caller.uid);
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[Account Deletion Error]:', error);
    return res.status(400).json({ error: 'La suppression a échoué. Réessayez ou contactez le support.' });
  }
}
