import { firebaseAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword } from './firebase';
const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL as string) ?? `https://endoxai.onrender.com/api`;

async function getIdToken(): Promise<string | null> {
    const user = firebaseAuth.currentUser;
    if (!user) return null;
    return user.getIdToken();
}

async function authHeaders(): Promise<Record<string, string>> {
    const token = await getIdToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
}

export const api = {
    signup: async (name: string, email: string, password: string) => {
        const userCredential = await createUserWithEmailAndPassword(firebaseAuth, email, password);
        const idToken = await userCredential.user.getIdToken();
        const res = await fetch(`${API_BASE_URL}/create-profile`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${idToken}`,
            },
            body: JSON.stringify({ name }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to create profile');

        return {
            uid: userCredential.user.uid,
            name,
            email,
        };
    },

    signin: async (email: string, password: string) => {
        // 1. Sign in via Firebase Auth (client-side)
        const userCredential = await signInWithEmailAndPassword(firebaseAuth, email, password);
        const idToken = await userCredential.user.getIdToken();

        // 2. Fetch profile from backend
        const res = await fetch(`${API_BASE_URL}/verify-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${idToken}`,
            },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Sign in failed');

        return {
            uid: userCredential.user.uid,
            name: data.name,
            email,
        };
    },

    resetPassword: async (email: string) => {
        try {
            const { sendPasswordResetEmail } = await import('./firebase');
            await sendPasswordResetEmail(firebaseAuth, email);
        } catch (error: unknown) {
            const err = error as Error;
            throw new Error(err.message || 'Failed to send password reset email');
        }
    },

    getUserProfile: async (uid: string) => {
        const res = await fetch(`${API_BASE_URL}/user/${uid}`, {
            headers: await authHeaders(),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to get profile');
        return data;
    },

    updateProfile: async (uid: string, profileData: Record<string, unknown>) => {
        const res = await fetch(`${API_BASE_URL}/user/${uid}`, {
            method: 'PUT',
            headers: await authHeaders(),
            body: JSON.stringify(profileData),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update profile');
        return data;
    },

    logDay: async (uid: string, date: string, dayData: Record<string, unknown>) => {
        const res = await fetch(`${API_BASE_URL}/log-day`, {
            method: 'POST',
            headers: await authHeaders(),
            body: JSON.stringify({ uid, date, ...dayData }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to log day');
        return data;
    },

    getCurrentCycle: async (uid: string) => {
        const res = await fetch(`${API_BASE_URL}/cycle/${uid}/current`, {
            headers: await authHeaders(),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to get current cycle');
        return data;
    },

    getCycleHistory: async (uid: string) => {
        const res = await fetch(`${API_BASE_URL}/cycle/${uid}/history`, {
            headers: await authHeaders(),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to get cycle history');
        return data;
    },

    logSymptoms: async (uid: string, date: string, symptoms: string[]) => {
        const res = await fetch(`${API_BASE_URL}/log-symptoms`, {
            method: 'POST',
            headers: await authHeaders(),
            body: JSON.stringify({ uid, date, symptoms }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to log symptoms');
        return data;
    },

    recalculateCycles: async (uid: string) => {
        const res = await fetch(`${API_BASE_URL}/cycle/${uid}/recalculate`, {
            method: 'POST',
            headers: await authHeaders(),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to recalculate cycles');
        return data;
    },
};

export default api;
