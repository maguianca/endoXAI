import React, { createContext, useState, useEffect } from 'react';
import { Preferences } from '@capacitor/preferences';

interface AuthContextType {
    isLoggedIn: boolean;
    uid: string | null;
    name: string | null;
    email: string | null;
    token: string | null;
    login: (uid: string, name: string, email: string, token: string) => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
    isLoggedIn: false,
    uid: null,
    name: null,
    email: null,
    token: null,
    login: async () => { },
    logout: async () => { },
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [uid, setUid] = useState<string | null>(null);
    const [name, setName] = useState<string | null>(null);
    const [email, setEmail] = useState<string | null>(null);
    const [token, setToken] = useState<string | null>(null);

    useEffect(() => {
        const loadSession = async () => {
            const { value: savedUid } = await Preferences.get({ key: 'uid' });
            const { value: savedName } = await Preferences.get({ key: 'name' });
            const { value: savedEmail } = await Preferences.get({ key: 'email' });
            const { value: savedToken } = await Preferences.get({ key: 'token' });

            if (savedUid && savedToken) {
                setUid(savedUid);
                setName(savedName);
                setEmail(savedEmail);
                setToken(savedToken);
            }
        };
        loadSession();
    }, []);

    const login = async (newUid: string, newName: string, newEmail: string, newToken: string) => {
        await Preferences.set({ key: 'uid', value: newUid });
        await Preferences.set({ key: 'name', value: newName });
        await Preferences.set({ key: 'email', value: newEmail });
        await Preferences.set({ key: 'token', value: newToken });
        setUid(newUid);
        setName(newName);
        setEmail(newEmail);
        setToken(newToken);
    };

    const logout = async () => {
        await Preferences.remove({ key: 'uid' });
        await Preferences.remove({ key: 'name' });
        await Preferences.remove({ key: 'email' });
        await Preferences.remove({ key: 'token' });
        setUid(null);
        setName(null);
        setEmail(null);
        setToken(null);
    };

    const isLoggedIn = !!token;

    return (
        <AuthContext.Provider value={{ isLoggedIn, uid, name, email, token, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
};

export default AuthContext;

