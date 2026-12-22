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
    const { userId, isAdmin } = req.body || {};
    if (typeof userId !== 'string' || typeof isAdmin !== 'boolean') {
      return res.status(400).json({ error: 'Invalid request' });
    }
    if (caller.uid === userId) return res.status(400).json({ error: 'You cannot change your own role' });

    const db = getFirestore();
    const callerSnapshot = await db.collection('users').doc(caller.uid).get();
    if (callerSnapshot.data()?.isAdmin !== true) {
      return res.status(403).json({ error: 'Administrator access required' });
    }

    const target = db.collection('users').doc(userId);
    if (!(await target.get()).exists) return res.status(404).json({ error: 'User not found' });
    await target.update({ isAdmin });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[Role Update Error]:', error);
    return res.status(401).json({ error: 'Unable to update user role' });
  }
}
