import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { socket } from '../services/socket';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('seatsync_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);

  const loginWithSession = useCallback((token, userData) => {
    localStorage.setItem('seatsync_token', token);
    localStorage.setItem('seatsync_user', JSON.stringify(userData));
    setUser(userData);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    }
    localStorage.removeItem('seatsync_token');
    localStorage.removeItem('seatsync_user');
    setUser(null);
    socket.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    async function verifySession() {
      const token = localStorage.getItem('seatsync_token');
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await api.get('/auth/me');
        if (active) {
          setUser(res.data.user);
          localStorage.setItem('seatsync_user', JSON.stringify(res.data.user));
        }
      } catch {
        if (active) {
          localStorage.removeItem('seatsync_token');
          localStorage.removeItem('seatsync_user');
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      socket.disconnect();
      setSocketConnected(false);
      return;
    }

    const onConnect = () => {
      setSocketConnected(true);
      socket.emit('join_route', { routeId: 'pune-ahmedabad' });
    };
    const onDisconnect = () => setSocketConnected(false);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    if (!socket.connected) {
      socket.connect();
    } else {
      onConnect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, loading, socketConnected, loginWithSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
