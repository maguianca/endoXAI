import { Preferences } from '@capacitor/preferences';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

async function getToken(): Promise<string | null> {
    const { value } = await Preferences.get({ key: 'token' });
    return value;
}

async function authHeaders(): Promise<Record<string, string>> {
    const token = await getToken();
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
        const res = await fetch(`${API_BASE_URL}/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Signup failed');
        return data;
    },

    signin: async (email: string, password: string) => {
        const res = await fetch(`${API_BASE_URL}/signin`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Sign in failed');
        return data;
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

    logDay: async (uid: string, date: string, dayData: { flow?: string | null }) => {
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
