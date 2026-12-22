import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth, db, isFirebaseConfigured } from '../config/firebase';
import { doc, getDoc, setDoc, updateDoc, collection, query, orderBy, getDocs } from 'firebase/firestore';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut, 
  deleteUser,
  onAuthStateChanged,
  updateProfile,
  signInWithPopup,
  GoogleAuthProvider,
  getRedirectResult
} from 'firebase/auth';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      const storedUser = localStorage.getItem('evtn_user');
      if (storedUser) {
        try {
          setUser(JSON.parse(storedUser));
          setIsAuthenticated(true);
        } catch (e) {
          setUser(null);
        }
      }
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      try {
        if (currentUser) {
          let points = 0;
          let favorites = [];
          let vehicle = null;
          let isAdmin = false;
          let coupons = [];

          if (isFirebaseConfigured) {
            const userRef = doc(db, 'users', currentUser.uid);
            const userSnap = await getDoc(userRef);
            if (userSnap.exists()) {
              const data = userSnap.data();
              points = data.points || 0;
              favorites = data.favorites || [];
              vehicle = data.vehicle || null;
              isAdmin = data.isAdmin || false;
              coupons = data.coupons || [];
            } else {
              await setDoc(userRef, { 
                points: 0, 
                name: currentUser.displayName || currentUser.email?.split('@')[0] || 'Utilisateur', 
                email: currentUser.email,
                favorites: [],
                vehicle: null,
                isAdmin: false,
                coupons: []
              });
            }
          }
          setUser({
            id: currentUser.uid,
            name: currentUser.displayName || currentUser.email?.split('@')[0] || 'Utilisateur',
            email: currentUser.email,
            points,
            favorites,
            vehicle,
            isAdmin,
            coupons: coupons || []
          });
          setIsAuthenticated(true);
        } else {
          setUser(null);
          setIsAuthenticated(false);
        }
      } catch (err) {
        console.error(err);
      }
      setLoading(false);
    });

    if (isFirebaseConfigured) {
      getRedirectResult(auth).catch((error) => {
        console.error('Google redirect error:', error);
      });
    }

    return () => unsubscribe();
  }, []);

  const login = async (email, password) => {
    if (!isFirebaseConfigured) throw new Error('Connexion indisponible : Firebase n’est pas configuré.');
    await signInWithEmailAndPassword(auth, email, password);
  };

  const signup = async (name, email, password) => {
    if (!isFirebaseConfigured) throw new Error('Inscription indisponible : Firebase n’est pas configuré.');
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(userCredential.user, { displayName: name });
    setUser(prev => ({ ...prev, name }));
  };

  const loginWithGoogle = async () => {
    if (!isFirebaseConfigured) throw new Error('Connexion Google indisponible : Firebase n’est pas configuré.');
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  };

  const logout = async () => {
    if (!isFirebaseConfigured) throw new Error('Déconnexion indisponible : Firebase n’est pas configuré.');
    await signOut(auth);
  };

  const deleteAccount = async () => {
    if (!user) throw new Error('Aucun compte connecté.');
    if (!isFirebaseConfigured) {
      localStorage.removeItem('evtn_user');
      setUser(null);
      setIsAuthenticated(false);
      return;
    }
    if (!auth.currentUser) throw new Error('Veuillez vous reconnecter puis réessayer.');

    const token = await auth.currentUser.getIdToken();
    const response = await fetch('/api/delete-account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Impossible de supprimer le compte.');
    setUser(null);
    setIsAuthenticated(false);
    await signOut(auth);
  };

  const addPoints = async (type, sourceId) => {
    if (!user) return false;
    const localAwards = { station: 10, review: 5, checkin: 2, plug: 5 };
    if (!isFirebaseConfigured) return false;
    if (!auth.currentUser || !sourceId) return false;

    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/award-points', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ type, sourceId })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Impossible d’ajouter les points.');
      setUser(prev => ({ ...prev, points: result.points }));
      return result.awarded;
    } catch (error) {
      console.error('Reward request failed:', error);
      return false;
    }
  };

  const toggleFavorite = async (stationId) => {
    if (!isAuthenticated || !user) return;
    try {
      const isFav = user.favorites?.includes(stationId);
      const newFavorites = isFav 
        ? user.favorites.filter(id => id !== stationId)
        : [...(user.favorites || []), stationId];
      
      await updateUserProfile({ favorites: newFavorites });
    } catch (err) {
      console.error(err);
    }
  };

  const updateUserProfile = async (data) => {
    if (!user) return;
    if (['id', 'email', 'isAdmin'].some((field) => Object.hasOwn(data, field))) {
      throw new Error('Ces informations ne peuvent pas être modifiées depuis le profil.');
    }
    if (!isFirebaseConfigured) throw new Error('Profil indisponible : Firebase n’est pas configuré.');
    const userRef = doc(db, 'users', user.id);
    await updateDoc(userRef, data);
    setUser(prev => ({ ...prev, ...data }));
  };

  const getAllUsers = async () => {
    if (!isFirebaseConfigured) return [];
    try {
      const q = query(collection(db, 'users'), orderBy('name', 'asc'));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (e) {
      console.error("Error fetching all users:", e);
      return [];
    }
  };

  const updateUserRole = async (userId, isAdmin) => {
    if (!isFirebaseConfigured || !user?.isAdmin || !auth.currentUser) {
      throw new Error('Action réservée à un administrateur connecté.');
    }

    const token = await auth.currentUser.getIdToken();
    const response = await fetch('/api/update-user-role', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ userId, isAdmin })
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || 'Impossible de modifier le rôle.');
    }
  };

  const getLeaderboard = async () => {
    if (!isFirebaseConfigured || !auth.currentUser) return [];
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/leaderboard', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) throw new Error('Unable to load leaderboard');
      return await response.json();
    } catch (e) {
      console.error("Error fetching leaderboard:", e);
      return [];
    }
  };

  const redeemCoupon = async (coupon) => {
    if (!user) throw new Error("Veuillez vous connecter pour débloquer cette offre");
    if (isFirebaseConfigured) {
      if (!auth.currentUser) throw new Error('Veuillez vous reconnecter pour débloquer cette offre.');
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/redeem-coupon', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ couponId: coupon.id })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Impossible de débloquer cette offre.');

      const { remainingPoints, ...redeemedCoupon } = result;
      setUser(prev => ({
        ...prev,
        points: remainingPoints,
        coupons: [redeemedCoupon, ...(prev.coupons || [])]
      }));
      return redeemedCoupon;
    }

    throw new Error('Les offres sont indisponibles : Firebase n’est pas configuré.');
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      login, 
      signup, 
      logout, 
      deleteAccount,
      addPoints, 
      loginWithGoogle,
      toggleFavorite,
      updateUserProfile,
      getLeaderboard,
      getAllUsers,
      updateUserRole,
      redeemCoupon
    }}>
      {!loading && children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
