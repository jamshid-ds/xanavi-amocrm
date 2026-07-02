import { createContext, useContext, useState, useEffect } from 'react';
import { login as apiLogin } from '../api/auth';

const AUTH_KEY = '_LEARN_PORTAL_AUTH_';
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem(AUTH_KEY);
    if (stored) {
      try {
        const data = JSON.parse(stored);
        setUser(data.operator);
      } catch {}
    }
    setLoading(false);
  }, []);

  const login = async (loginStr, password) => {
    const data = await apiLogin(loginStr, password);
    const authData = { token: data.token, operator: data.operator };
    localStorage.setItem(AUTH_KEY, JSON.stringify(authData));
    setUser(data.operator);
    return data.operator;
  };

  const logout = () => {
    localStorage.removeItem(AUTH_KEY);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
