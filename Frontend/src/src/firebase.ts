import { initializeApp } from 'firebase/app';
import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    sendPasswordResetEmail,
    type User,
} from 'firebase/auth';

const firebaseConfig = {
    apiKey: "AIzaSyDBd7WAtfzrKKKU6N8YaQbSAH9ZHn5hmec",
    authDomain: "endoxai.firebaseapp.com",
    projectId: "endoxai",
    storageBucket: "endoxai.firebasestorage.app",
    messagingSenderId: "177171002335",
    appId: "1:177171002335:web:219f4b7999f50a84a98a6a",
    measurementId: "G-779SNKH1DG"
};

const app = initializeApp(firebaseConfig);
const firebaseAuth = getAuth(app);

export {
    firebaseAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    sendPasswordResetEmail,
};

export type { User };
