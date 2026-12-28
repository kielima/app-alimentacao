import { createContext, useContext, type ReactNode } from 'react';
import { useAuth, type UseAuth } from '../hooks/useAuth';

const AuthContext = createContext<UseAuth | null>(null);

/**
 * Único lugar que chama `useAuth`. O hook liga e desliga os dados do app inteiro
 * (uid global), então uma segunda instância, ao desmontar, deixava todas as
 * telas vazias e as gravações seguintes eram ignoradas.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  return <AuthContext.Provider value={useAuth()}>{children}</AuthContext.Provider>;
}

export function useAuthState(): UseAuth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuthState fora do AuthProvider.');
  return auth;
}
