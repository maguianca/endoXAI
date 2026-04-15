import React, { createContext, useState, useEffect } from 'react';
import { firebaseAuth, onAuthStateChanged, signOut, type User } from './firebase';
import { api } from './firebaseConfig';
import { Preferences } from '@capacitor/preferences';

interface AuthContextType {
    isLoggedIn: boolean;
    uid: string | null;
    name: string | null;
    email: string | null;
    firebaseUser: User | null;
    setName: (name: string) => void;
    login: (uid: string, name: string, email: string) => void;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
    isLoggedIn: false,
    uid: null,
    name: null,
    email: null,
    firebaseUser: null,
    setName: () => { },
    login: () => { },
    logout: async () => { },
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [uid, setUid] = useState<string | null>(null);
    const [name, setName] = useState<string | null>(null);
    const [email, setEmail] = useState<string | null>(null);
    const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);

    // Listen to Firebase Auth state changes
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(firebaseAuth, async (user) => {
            if (user) {
                setUid(user.uid);
                setEmail(user.email);
                setFirebaseUser(user);
                
                // Immediately set cached name natively to prevent UI flicker
                const { value: cachedName } = await Preferences.get({ key: `userName_${user.uid}` });
                if (cachedName) {
                    setName(cachedName);
                }
                
                // Unblock React render immediately
                setLoading(false);
                
                // Background fetch real profile name from our backend/Firestore 
                try {
                    const profile = await api.getUserProfile(user.uid);
                    if (profile.name) {
                        setName(profile.name);
                        await Preferences.set({ key: `userName_${user.uid}`, value: profile.name });
                    }
                } catch (err) {
                    console.error('Failed to auto-fetch profile name:', err);
                }
            } else {
                setUid(null);
                setName(null);
                setEmail(null);
                setFirebaseUser(null);
                setLoading(false);
            }
        });
        return () => unsubscribe();
    }, []);

    const login = async (newUid: string, newName: string, newEmail: string) => {
        setUid(newUid);
        setName(newName);
        setEmail(newEmail);
        await Preferences.set({ key: `userName_${newUid}`, value: newName });
    };

    const logout = async () => {
        await signOut(firebaseAuth);
        if (uid) {
            await Preferences.remove({ key: `userName_${uid}` });
        }
        setUid(null);
        setName(null);
        setEmail(null);
        setFirebaseUser(null);
    };

    const isLoggedIn = !!uid;

    if (loading) {
        return null; // or a loading spinner
    }

    return (
        <AuthContext.Provider value={{ isLoggedIn, uid, name, email, firebaseUser, setName, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
};

export default AuthContext;
