import { useEffect, useState } from 'react';
import { api } from './api';

export interface PublicConfig { operator: string; privacy_contact: string }

// Who runs this server and how to reach them (OPERATOR_NAME and PRIVACY_CONTACT_EMAIL on the server).
export function usePublicConfig() {
  const [config, setConfig] = useState<PublicConfig>({ operator: '', privacy_contact: '' });
  useEffect(() => { api<PublicConfig>('/api/auth/config').then(setConfig).catch(() => {}); }, []);
  return config;
}
