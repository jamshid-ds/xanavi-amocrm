import { createContext, useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const AuthContext = createContext(undefined);

export function useAuthContext() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuthContext must be used within an AuthProvider');
  }
  return context;
}

const authSessionKey = '_DARKONE_AUTH_KEY_';

export function AuthProvider({ children }) {
  const navigate = useNavigate();

  const getSession = () => {
    try {
      const stored = localStorage.getItem(authSessionKey);
      if (!stored) return null;
      return JSON.parse(stored);
    } catch (e) {
      console.error('Failed to parse session:', e);
      return null;
    }
  };

  const [user, setUser] = useState(getSession());

  const saveSession = (userData) => {
    console.log('💾 Saving session to localStorage:', userData);
    localStorage.setItem(authSessionKey, JSON.stringify(userData));
    setUser(userData);
  };

  const removeSession = () => {
    console.log('🗑️ Removing session from localStorage');
    localStorage.removeItem(authSessionKey);
    setUser(undefined);
    navigate('/auth/sign-in');
  };

  const isOperator = () => {
    return user?.role === 'operator';
  };

  const isAdmin = () => {
    return user?.role === 'user' || (!user?.role && !!user);  // fallback for old sessions
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated: !!user,
      isOperator,
      isAdmin,
      saveSession,
      removeSession
    }}>
      {children}
    </AuthContext.Provider>
  );
}
